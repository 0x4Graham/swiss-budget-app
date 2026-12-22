import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseISODateTime } from '../utils/date.js';
import { isSelfTransfer } from '../utils/self-transfer.js';

/**
 * Plasma One card/account export.
 *
 * Header (UTF-8 BOM, comma-delimited):
 *   date,type,description,transaction_hash,amount_usd,amount_usd_currency,
 *   amount_local,amount_local_currency,fx_rate,fee,fee_currency
 *
 * The account is USD-denominated. `amount_usd` is already signed the way this
 * codebase wants it — negative for money out, positive for money in — so it is
 * passed through rather than re-signed from a debit/credit column.
 *
 * On a foreign-currency purchase the row also carries the original amount and
 * the rate: `fx_rate` is |amount_local| / |amount_usd|, which holds exactly on
 * every sampled row. That matters because it proves `amount_usd` EXCLUDES the
 * `fee` column — the fee (~0.5%) is charged on top, not netted into the
 * converted amount. Folding it in silently would understate spending, so each
 * fee is emitted as its own `fee` transaction. See emitFeeRow below.
 */

/** Row types seen in Plasma One exports. */
const TYPE_CARD_PURCHASE = 'card purchase';
const TYPE_CARD_CASHBACK = 'card cashback';
const TYPE_RECEIVE = 'receive';

export interface PlasmaOneParseResult extends ParseResult {
  /** Total FX fees split out into their own rows, in USD. */
  fxFeeUsd: number;
  /** Total card cashback received over the file's period, in USD. */
  cashbackUsd: number;
}

/**
 * Parse a decimal that may carry thousands separators. Plasma uses `.` as the
 * decimal mark throughout (including fx_rate), so `,` and `'` are separators.
 */
function toNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  const cleaned = value.replace(/[,']/g, '').trim();
  if (!cleaned) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 0x1111111111111111111111111111111111aBcDeF → 0x111111…aBcDeF */
function shortenAddress(address: string): string {
  return address.length > 20 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address;
}

/**
 * Map a Plasma row type to an internal transaction type.
 *
 * `Receive` is an inbound on-chain deposit — in practice a self-funding top-up
 * from the holder's own wallet, so it is a transfer rather than income.
 * Classifying it as income would inflate reported income and double-count
 * against the wallet already tracked on the crypto side.
 */
function mapType(
  rawType: string,
  description: string,
  amount: number,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' {
  const lower = rawType.trim().toLowerCase();

  if (lower === TYPE_CARD_CASHBACK) return 'income';
  if (lower === TYPE_RECEIVE) return 'transfer';
  if (lower === TYPE_CARD_PURCHASE) {
    return isSelfTransfer(description) ? 'transfer' : 'spending';
  }

  // Unknown/new row type: fall back on the sign rather than assuming spending,
  // so a future Plasma type does not land an inbound amount in the wrong bucket.
  return amount < 0 ? 'spending' : 'income';
}

export function parsePlasmaOneCsv(content: string): PlasmaOneParseResult {
  const transactions: ParsedTransaction[] = [];
  const errors: ParseResult['errors'] = [];
  let fxFeeUsd = 0;
  let cashbackUsd = 0;

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    delimiter: ',',
    skipEmptyLines: true,
    // Strip the UTF-8 BOM, or the first column arrives as "\uFEFFdate".
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim().toLowerCase(),
    transform: (value) => value.trim(),
  });

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      errors.push({
        line: (err.row ?? 0) + 2,
        message: err.message,
      });
    }
  }

  result.data.forEach((row, index) => {
    // +2: one for the header row, one for 1-based line numbers.
    const lineNumber = index + 2;
    const raw = JSON.stringify(row);

    try {
      const rawDate = row['date'] ?? '';
      const rawType = row['type'] ?? '';
      const rawDescription = row['description'] ?? '';

      if (!rawDate) {
        errors.push({ line: lineNumber, message: 'Missing date', value: raw });
        return;
      }

      const date = parseISODateTime(rawDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        errors.push({ line: lineNumber, message: `Unrecognised date "${rawDate}"`, value: raw });
        return;
      }

      const amount = toNumber(row['amount_usd']);
      if (amount === null) {
        errors.push({ line: lineNumber, message: 'Missing or invalid amount_usd', value: raw });
        return;
      }

      const currency = row['amount_usd_currency'] || 'USD';
      const isReceive = rawType.trim().toLowerCase() === TYPE_RECEIVE;

      // On a Receive the description column holds the counterparty address.
      // Keep it readable in the ledger but preserve the full address as the
      // merchant, since ParsedTransaction has nowhere else to put it.
      const description = isReceive && rawDescription
        ? `Receive from ${shortenAddress(rawDescription)}`
        : rawDescription || rawType;

      const transactionType = mapType(rawType, rawDescription, amount);

      const tx: ParsedTransaction = {
        date,
        description,
        amount,
        currency,
        transactionType,
        rawType: rawType || 'Unknown',
      };

      if (isReceive && rawDescription) {
        tx.merchant = rawDescription;
      } else if (rawDescription) {
        tx.merchant = rawDescription;
      }

      if (transactionType === 'transfer') {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      }

      // Foreign-currency leg, when the purchase was not USD-native.
      const localCurrency = row['amount_local_currency'] ?? '';
      const localAmount = toNumber(row['amount_local']);
      if (localCurrency && localCurrency !== currency && localAmount !== null) {
        tx.foreignCurrency = localCurrency;
        // Mirror the sign of the USD leg so both sides agree on direction.
        tx.foreignAmount = amount < 0 ? -Math.abs(localAmount) : Math.abs(localAmount);
      }

      if (rawType.trim().toLowerCase() === TYPE_CARD_CASHBACK) {
        cashbackUsd += amount;
      }

      transactions.push(tx);

      // FX fee, charged on top of amount_usd — emit as its own row so total
      // spend is right and fees stay visible instead of being buried in the
      // purchase amount.
      const fee = toNumber(row['fee']);
      if (fee !== null && fee !== 0) {
        const feeAmount = -Math.abs(fee);
        fxFeeUsd += Math.abs(fee);
        transactions.push({
          date,
          description: `FX fee — ${description}`,
          amount: feeAmount,
          currency: row['fee_currency'] || currency,
          transactionType: 'fee',
          rawType: `${rawType || 'Unknown'} (fee)`,
          category: 'Fees',
          categorySource: 'rule',
          categoryConfidence: 0.99,
        });
      }
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Failed to parse row',
        value: raw,
      });
    }
  });

  return { transactions, errors, fxFeeUsd, cashbackUsd };
}
