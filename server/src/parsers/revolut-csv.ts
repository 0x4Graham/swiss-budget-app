import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseISODateTime } from '../utils/date.js';
import { isSelfTransfer } from '../utils/self-transfer.js';
import { parseAmount } from '../utils/currency.js';
import { isRevolutStatementV2, parseRevolutStatementV2 } from './revolut-statement.js';

/**
 * Map Revolut transaction type to internal type.
 */
function mapRevolutType(
  rawType: string,
  description: string,
  amount: number,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' {
  switch (rawType) {
    case 'CARD_PAYMENT':
    case 'Card Payment':
      return 'spending';
    case 'Card Refund':
    case 'CARD_CREDIT':
      return 'income';
    case 'ATM':
      return 'spending';
    case 'TRANSFER':
    case 'Transfer':
      return 'transfer';
    case 'EXCHANGE':
    case 'Exchange':
      // Crypto round-up detection: Exchange + "Transfer to/from Revolut Digital Assets"
      if (description.toLowerCase().includes('digital assets')) {
        return 'investment';
      }
      return 'transfer';
    case 'TOPUP':
    case 'Topup':
    case 'Top-Up':
    case 'Deposit':
      // Top-ups fund the account from the user's own card/bank — never income
      return 'transfer';
    case 'REWARD':
    case 'Reward':
    case 'CASHBACK':
    case 'Cashback':
      return 'income';
    case 'FEE':
    case 'Fee':
    case 'Charge':
      return 'fee';
    case 'Rev Payment':
      // Rev Payment can be spending (purchases via Revolut Pay) or refunds
      return amount >= 0 ? 'income' : 'spending';
    case 'Rev Payment Refund':
      return 'income';
    default: {
      const lower = rawType.toLowerCase();
      if (lower.includes('refund') || lower.includes('credit')) return 'income';
      if (lower.includes('deposit')) return 'transfer';
      if (lower.includes('payment')) return 'spending';
      if (lower.includes('transfer')) return 'transfer';
      if (lower.includes('top') && lower.includes('up')) return 'transfer';
      return 'spending';
    }
  }
}

/** The State column follows the app language. Anything not listed here is reported, not dropped silently. */
const COMPLETED_STATES = new Set(['completed', 'abgeschlossen', 'terminé', 'effectué', 'completato', 'completado', 'completada', 'voltooid']);
const UNBOOKED_STATES = new Set([
  'pending', 'reverted', 'declined', 'failed', 'cancelled', 'canceled',
  'ausstehend', 'rückgängig gemacht', 'zurückgesetzt', 'abgelehnt', 'fehlgeschlagen', 'storniert',
  'en attente', 'annulé', 'refusé', 'échoué',
  'in sospeso', 'in attesa', 'annullato', 'stornato', 'rifiutato',
]);

export function parseRevolutCsv(content: string): ParseResult {
  // Revolut's "consolidated statement v2" export is a multi-section document
  // with a different shape than the flat per-transaction CSV. Detect and route.
  if (isRevolutStatementV2(content)) {
    return parseRevolutStatementV2(content);
  }

  const transactions: ParsedTransaction[] = [];
  const errors: Array<{ line: number; column?: string; message: string; value?: string }> = [];

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    delimiter: ',',
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
    transform: (value) => value.trim(),
  });

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      errors.push({
        line: err.row ?? 0,
        message: err.message,
      });
    }
  }

  result.data.forEach((row, index) => {
    const lineNumber = index + 2;

    try {
      // Revolut column names vary slightly by export version
      const state =
        row['State'] ?? row['state'] ?? row['Status'] ?? row['status'] ?? '';
      const rawType =
        row['Type'] ?? row['type'] ?? row['Transaction Type'] ?? '';
      const completedDate =
        row['Completed Date'] ??
        row['completed_date'] ??
        row['Date completed'] ??
        row['Date'] ??
        row['Started Date'] ??
        '';
      const description =
        row['Description'] ??
        row['description'] ??
        row['Reference'] ??
        row['Merchant'] ??
        '';
      const amountRaw =
        row['Amount'] ?? row['amount'] ?? '';
      const currency =
        row['Currency'] ?? row['currency'] ?? 'CHF';
      const fxCurrency =
        row['Local currency'] ?? row['local_currency'] ?? row['Foreign Currency'] ?? '';
      const fxAmountRaw =
        row['Local amount'] ?? row['local_amount'] ?? row['Foreign Amount'] ?? '';

      // ONLY import completed transactions
      if (!COMPLETED_STATES.has(state.toLowerCase())) {
        if (!UNBOOKED_STATES.has(state.toLowerCase())) {
          errors.push({ line: lineNumber, message: `Unknown state "${state}", row not imported`, column: 'State', value: state });
        }
        return;
      }

      if (!completedDate) {
        errors.push({
          line: lineNumber,
          message: 'Missing date',
          column: 'Completed Date',
        });
        return;
      }

      if (!amountRaw) {
        errors.push({
          line: lineNumber,
          message: 'Missing amount',
          column: 'Amount',
        });
        return;
      }

      let date: string;
      try {
        // Revolut dates are "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DD"
        date = parseISODateTime(completedDate);
      } catch {
        errors.push({
          line: lineNumber,
          message: `Invalid date: ${completedDate}`,
          column: 'Completed Date',
          value: completedDate,
        });
        return;
      }

      // Amount excludes the fee, which Revolut deducts on top. A plan fee has amount 0 and only a fee.
      const feeRaw = parseAmount(row['Fee'] ?? row['fee'] ?? '');
      const fee = Number.isFinite(feeRaw) ? Math.abs(feeRaw) : 0;
      const booked = parseAmount(amountRaw);
      const feeOnly = booked === 0 && fee > 0;
      const amount = feeOnly ? -fee : booked;
      if (isNaN(amount)) {
        errors.push({
          line: lineNumber,
          message: `Invalid amount: ${amountRaw}`,
          column: 'Amount',
          value: amountRaw,
        });
        return;
      }

      let transactionType = feeOnly ? 'fee' : mapRevolutType(rawType, description, amount);

      // Override to transfer if this is a self-transfer (between own accounts)
      if (
        (transactionType === 'spending' || transactionType === 'income') &&
        isSelfTransfer(description)
      ) {
        transactionType = 'transfer';
      }

      const tx: ParsedTransaction = {
        date,
        description: description || rawType,
        amount,
        currency: currency || 'CHF',
        transactionType,
        rawType,
      };

      // Foreign currency
      if (fxCurrency && fxCurrency !== currency) {
        tx.foreignCurrency = fxCurrency;
        if (fxAmountRaw) {
          const fxAmount = parseAmount(fxAmountRaw);
          if (!isNaN(fxAmount)) {
            tx.foreignAmount = fxAmount;
          }
        }
      }

      // Category hints
      if (transactionType === 'transfer') {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (transactionType === 'income') {
        tx.category = 'Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.85;
      } else if (transactionType === 'investment') {
        tx.category = 'Investments';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.9;
      }

      transactions.push(tx);

      if (fee > 0 && !feeOnly) {
        transactions.push({
          date,
          description: `Fee: ${tx.description}`,
          amount: -fee,
          currency: tx.currency,
          transactionType: 'fee',
          rawType: 'FEE',
          category: 'Fees & Charges',
          categorySource: 'rule',
          categoryConfidence: 0.95,
        });
      }
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return { transactions, errors };
}
