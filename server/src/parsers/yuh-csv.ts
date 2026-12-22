import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseDDMMYYYY } from '../utils/date.js';
import { parseSwissNumber } from '../utils/currency.js';
import { isCardBillPayment, isSelfTransfer } from '../utils/self-transfer.js';
import { isSavingsPotMove } from '../utils/savings-pot.js';

/**
 * Strip triple-quotes from Yuh CSV cell values: """value""" → value
 */
function stripTripleQuotes(value: string): string {
  return value.replace(/^"""|"""$/g, '').replace(/^"|"$/g, '').trim();
}

/**
 * Detect which Yuh CSV format we're dealing with.
 * V1 (old): Date, Activity Type, Description, Credit, Debit, Currency, ...
 * V2 (new): Date, Order #, Transaction, Symbol, Name, ISIN, Quantity, Unit price, Costs, Accrued Interest, Net Amount, Balance, Currency
 */
function isV2Format(headers: string[]): boolean {
  const normalized = headers.map((h) => h.trim().toLowerCase());
  return normalized.includes('transaction') && normalized.includes('net amount');
}

/** "Exchange Swiss francs" (ordered by hand) or "Autoexchange Swiss francs" (to cover a card payment). */
function isCurrencyExchange(rawType: string, description: string): boolean {
  return (
    (rawType === 'BANK_ORDER_EXECUTED' && /^exchange\b/i.test(description)) ||
    (rawType === 'BANK_AUTO_ORDER_EXECUTED' && /^autoexchange\b/i.test(description))
  );
}

/**
 * The other side of a currency exchange. Automatic exchanges fill in both Debit and Credit;
 * manual ones give one side plus the other currency and its quantity as Asset/Quantity.
 */
function otherExchangeLeg(
  booked: { amount: number; currency: string },
  row: { debit: string; debitCurrency: string; asset: string; quantity: string },
): { amount: number; currency: string } | null {
  if (booked.amount > 0 && row.debit && row.debitCurrency && row.debitCurrency !== booked.currency) {
    const debit = Math.abs(parseSwissNumber(row.debit));
    if (debit > 0) return { amount: -debit, currency: row.debitCurrency };
  }
  if (/^[A-Z]{3}$/.test(row.asset) && row.asset !== booked.currency && row.quantity) {
    const quantity = Math.abs(parseSwissNumber(row.quantity));
    if (quantity > 0) return { amount: booked.amount > 0 ? -quantity : quantity, currency: row.asset };
  }
  return null;
}

/**
 * Map V1 Yuh activity type to internal transaction type.
 */
function mapActivityTypeV1(
  rawType: string,
  description: string,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' {
  switch (rawType) {
    case 'CARD_TRANSACTION_OUT':
      return 'spending';
    case 'PAYMENT_TRANSACTION_OUT': {
      const lower = description.toLowerCase();
      if (
        lower.includes('saving') ||
        lower.includes('goal') ||
        isCardBillPayment(description) ||
        isSelfTransfer(description)
      ) {
        return 'transfer';
      }
      return 'spending';
    }
    case 'PAYMENT_TRANSACTION_IN': {
      if (isSelfTransfer(description)) return 'transfer';
      return 'income';
    }
    case 'REWARD_RECEIVED':
    case 'INTEREST_RECEIVED':
    case 'CASH_TRANSACTION_RELATED_OTHER':
      return 'income';
    case 'TRADING_BUY':
    case 'TRADING_SELL':
    case 'INVEST_ORDER_EXECUTED': // recurring investment plan debit
      return 'investment';
    case 'BANK_AUTO_ORDER_EXECUTED':
      // "Autoexchange Swiss francs" is Yuh converting currency to cover a card payment —
      // the card payment is the spending. Other automatic orders (standing orders) are spending.
      return /^autoexchange/i.test(description) || isCardBillPayment(description) ? 'transfer' : 'spending';
    case 'BANK_ORDER_EXECUTED':
      return isCurrencyExchange(rawType, description) || isCardBillPayment(description) ? 'transfer' : 'spending';
    case 'FX_CONVERSION':
    case 'GOAL_WITHDRAWAL':
    case 'GOAL_DEPOSIT':
      return 'transfer';
    case 'CARD_FEE':
    case 'FEE':
      return 'fee';
    default: {
      // Terzo/3a pension transfers are investments, not spending
      if (description.toLowerCase().includes('terzo') || description.toLowerCase().includes('3a')) {
        return 'investment';
      }
      return 'spending';
    }
  }
}

/**
 * Map V2 Transaction type to internal transaction type.
 */
function mapTransactionTypeV2(
  txType: string,
  description: string,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' {
  const lower = txType.toLowerCase();

  if (lower === 'buy' || lower === 'sell') return 'investment';
  if (lower === 'dividend' || lower === 'capital gain') return 'income';
  // Credit rows include top-ups from own accounts — those are transfers, not income
  if (lower === 'credit') return isSelfTransfer(description) ? 'transfer' : 'income';
  if (lower === 'fees tax statement') return 'fee';
  if (lower === 'crypto deposit') return 'investment';
  if (lower.startsWith('forex') || lower.startsWith('fx')) return 'transfer';

  // Debit, Twint, Transaction card, Payment = spending (unless self-transfer)
  if (lower === 'debit' || lower === 'twint' || lower === 'transaction card' || lower === 'payment') {
    // Not card purchases: only a payment to Swisscard is the bill
    if (lower !== 'transaction card' && isCardBillPayment(description)) return 'transfer';
    if (isSelfTransfer(description)) return 'transfer';
    return 'spending';
  }

  return 'spending';
}

/**
 * Parse V2 format (new Yuh export).
 */
function parseV2(data: Record<string, string>[], errors: ParseResult['errors']): ParsedTransaction[] {
  const transactions: ParsedTransaction[] = [];

  data.forEach((row, index) => {
    const lineNumber = index + 2;

    try {
      const dateRaw = stripTripleQuotes(row['Date'] ?? '');
      const txType = stripTripleQuotes(row['Transaction'] ?? '');
      const symbol = stripTripleQuotes(row['Symbol'] ?? '');
      const name = stripTripleQuotes(row['Name'] ?? '');
      const quantityRaw = stripTripleQuotes(row['Quantity'] ?? '');
      const unitPriceRaw = stripTripleQuotes(row['Unit price'] ?? '');
      const costsRaw = stripTripleQuotes(row['Costs'] ?? '');
      const netAmountRaw = stripTripleQuotes(row['Net Amount'] ?? '');
      const currency = stripTripleQuotes(row['Currency'] ?? 'CHF');

      if (!dateRaw) {
        errors.push({ line: lineNumber, message: 'Missing date', column: 'Date' });
        return;
      }

      if (!txType) {
        errors.push({ line: lineNumber, message: 'Missing transaction type', column: 'Transaction' });
        return;
      }

      // Parse date — V2 format includes time: "31-12-2025 05:21:49"
      const datePart = dateRaw.split(' ')[0];
      let date: string;
      try {
        date = parseDDMMYYYY(datePart);
      } catch {
        errors.push({ line: lineNumber, message: `Invalid date: ${dateRaw}`, column: 'Date', value: dateRaw });
        return;
      }

      // Parse net amount
      if (!netAmountRaw || netAmountRaw === '-' || netAmountRaw === '') {
        // Some rows like Crypto Deposit have no net amount — skip silently
        return;
      }

      const amount = parseSwissNumber(netAmountRaw);
      if (amount === 0) return; // skip zero-amount rows

      // Build description
      const description = name || symbol || txType;
      const transactionType = mapTransactionTypeV2(txType, description);

      const tx: ParsedTransaction = {
        date,
        description,
        amount,
        currency,
        transactionType,
        rawType: txType,
      };

      // Merchant for card/twint/payment transactions
      const lowerTxType = txType.toLowerCase();
      if (lowerTxType === 'transaction card' && name) {
        tx.merchant = name;
      } else if (lowerTxType === 'twint') {
        tx.merchant = 'Twint';
        tx.description = 'Twint Payment';
      } else if (lowerTxType === 'debit' || lowerTxType === 'payment') {
        tx.merchant = name || undefined;
      }

      // Investment enrichment
      if (transactionType === 'investment' && symbol) {
        const parts: string[] = [description];
        if (quantityRaw && quantityRaw !== '0') parts.push(`Qty: ${quantityRaw}`);
        if (unitPriceRaw && unitPriceRaw !== '0') parts.push(`@ ${unitPriceRaw}`);
        if (costsRaw && costsRaw !== '0' && costsRaw !== '0.00') parts.push(`Fees: ${costsRaw}`);
        tx.description = parts.join(' | ');
        tx.merchant = symbol;
        tx.category = 'Investments';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      }

      // Category hints
      if (isSelfTransfer(description)) {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      } else if (txType === 'Dividend' || txType === 'Capital Gain') {
        tx.category = 'Investment Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (txType === 'Credit') {
        tx.category = 'Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.8;
      }

      transactions.push(tx);
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return transactions;
}

/**
 * Parse V1 format (old Yuh export).
 */
function parseV1(data: Record<string, string>[], errors: ParseResult['errors']): ParsedTransaction[] {
  const transactions: ParsedTransaction[] = [];

  data.forEach((row, index) => {
    const lineNumber = index + 2;

    try {
      const dateRaw = stripTripleQuotes(row['Date'] ?? row['date'] ?? '');
      const activityType = stripTripleQuotes(
        row['Activity Type'] ?? row['activity_type'] ?? row['ActivityType'] ?? '',
      );
      const description = stripTripleQuotes(
        row['Description'] ?? row['description'] ?? row['Reference'] ?? '',
      );
      const creditRaw = stripTripleQuotes(row['Credit'] ?? row['credit'] ?? row['CREDIT'] ?? '');
      const debitRaw = stripTripleQuotes(row['Debit'] ?? row['debit'] ?? row['DEBIT'] ?? '');
      // Support both single Currency column (old V1) and split Debit/Credit Currency columns (new format)
      const debitCurrency = stripTripleQuotes(row['Debit Currency'] ?? '');
      const creditCurrency = stripTripleQuotes(row['Credit Currency'] ?? '');
      const currencyRaw = stripTripleQuotes(row['Currency'] ?? row['currency'] ?? '');
      const fxCurrencyRaw = stripTripleQuotes(row['Foreign Currency'] ?? row['foreign_currency'] ?? '');
      const fxAmountRaw = stripTripleQuotes(row['Foreign Amount'] ?? row['foreign_amount'] ?? '');
      const assetRaw = stripTripleQuotes(row['Asset'] ?? row['asset'] ?? '');
      const quantityRaw = stripTripleQuotes(row['Quantity'] ?? row['quantity'] ?? '');
      const priceRaw = stripTripleQuotes(row['Price'] ?? row['price'] ?? '');
      const recipientRaw = stripTripleQuotes(row['Recipient'] ?? '');
      const senderRaw = stripTripleQuotes(row['Sender'] ?? '');
      const localityRaw = stripTripleQuotes(row['Locality'] ?? '');

      if (!dateRaw) {
        errors.push({ line: lineNumber, message: 'Missing date', column: 'Date' });
        return;
      }

      if (!activityType) {
        errors.push({ line: lineNumber, message: 'Missing activity type', column: 'Activity Type' });
        return;
      }

      let date: string;
      try {
        date = parseDDMMYYYY(dateRaw);
      } catch {
        errors.push({ line: lineNumber, message: `Invalid date format: ${dateRaw}`, column: 'Date', value: dateRaw });
        return;
      }

      let amount: number;
      let currency: string;
      if (creditRaw && creditRaw !== '' && creditRaw !== '0' && creditRaw !== '0.00') {
        amount = parseSwissNumber(creditRaw);
        currency = creditCurrency || currencyRaw || 'CHF';
      } else if (debitRaw && debitRaw !== '' && debitRaw !== '0' && debitRaw !== '0.00') {
        amount = -Math.abs(parseSwissNumber(debitRaw));
        currency = debitCurrency || currencyRaw || 'CHF';
      } else {
        const creditVal = creditRaw ? parseSwissNumber(creditRaw) : 0;
        const debitVal = debitRaw ? parseSwissNumber(debitRaw) : 0;
        if (creditVal !== 0) {
          amount = creditVal;
          currency = creditCurrency || currencyRaw || 'CHF';
        } else if (debitVal !== 0) {
          amount = -Math.abs(debitVal);
          currency = debitCurrency || currencyRaw || 'CHF';
        } else {
          // Skip rows with no monetary amount (e.g. REWARD_RECEIVED with only asset quantity)
          return;
        }
      }
      // Signed from the spendable balance's side, like every other row. Yuh's export books these
      // from the pot's side: a withdrawal comes as a debit although the money arrives.
      if (isSavingsPotMove(activityType)) {
        amount = activityType === 'GOAL_WITHDRAWAL' ? Math.abs(amount) : -Math.abs(amount);
      }
      const transactionType = mapActivityTypeV1(activityType, description);
      const isExchange = isCurrencyExchange(activityType, description);

      const tx: ParsedTransaction = {
        date,
        description: description || activityType,
        amount,
        currency,
        transactionType,
        rawType: activityType,
      };

      if (fxCurrencyRaw && fxCurrencyRaw !== currency) {
        tx.foreignCurrency = fxCurrencyRaw;
        if (fxAmountRaw) {
          tx.foreignAmount = parseSwissNumber(fxAmountRaw);
        }
      }

      // Extract merchant from Recipient (outgoing) or Sender (incoming) columns
      if (recipientRaw && amount < 0) {
        tx.merchant = recipientRaw;
      } else if (senderRaw && amount > 0) {
        tx.merchant = senderRaw;
      }

      if (localityRaw) {
        tx.description = `${description || activityType} (${localityRaw})`;
      }

      if (assetRaw) {
        const parts: string[] = [description || activityType];
        parts.push(`Asset: ${assetRaw}`);
        if (quantityRaw) parts.push(`Qty: ${quantityRaw}`);
        if (priceRaw) parts.push(`@ ${priceRaw}`);
        tx.description = parts.join(' | ');
        tx.merchant = assetRaw;
      }

      if (isSelfTransfer(description) || isExchange) {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      } else if (description.toLowerCase().includes('swisscard')) {
        tx.category = 'Credit Card Payment';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      } else if (activityType === 'REWARD_RECEIVED') {
        tx.category = 'Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.9;
      } else if (activityType === 'INTEREST_RECEIVED') {
        tx.category = 'Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.9;
      } else if (activityType === 'TRADING_BUY' || activityType === 'TRADING_SELL') {
        tx.category = 'Investments';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (activityType === 'CASH_TRANSACTION_RELATED_OTHER') {
        tx.category = 'Investment Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.9;
      } else if (description.toLowerCase().includes('terzo') || description.toLowerCase().includes('3a')) {
        tx.category = 'Pillar 3a';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      }

      transactions.push(tx);

      if (isExchange) {
        const other = otherExchangeLeg(tx, {
          debit: debitRaw,
          debitCurrency,
          asset: assetRaw,
          quantity: quantityRaw,
        });
        if (other) transactions.push({ ...tx, ...other });
      }
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return transactions;
}

/**
 * Normalise header names so every Yuh CSV variant maps to the same keys.
 * The latest export uses UPPERCASE headers and split currency columns.
 */
const HEADER_MAP: Record<string, string> = {
  'DATE': 'Date',
  'ACTIVITY TYPE': 'Activity Type',
  'ACTIVITY NAME': 'Description',
  'DEBIT': 'Debit',
  'DEBIT CURRENCY': 'Debit Currency',
  'CREDIT': 'Credit',
  'CREDIT CURRENCY': 'Credit Currency',
  'CARD NUMBER': 'Card Number',
  'LOCALITY': 'Locality',
  'RECIPIENT': 'Recipient',
  'SENDER': 'Sender',
  'FEES/COMMISSION': 'Fees',
  'BUY/SELL': 'Buy/Sell',
  'QUANTITY': 'Quantity',
  'ASSET': 'Asset',
  'PRICE PER UNIT': 'Price',
};

export function parseYuhCsv(content: string): ParseResult {
  const errors: ParseResult['errors'] = [];

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    delimiter: ';',
    skipEmptyLines: true,
    transformHeader: (header) => {
      // Strip UTF-8 BOM and trim whitespace
      const trimmed = header.replace(/^\uFEFF/, '').trim();
      return HEADER_MAP[trimmed] ?? trimmed;
    },
    transform: (value) => value.trim(),
  });

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      errors.push({ line: err.row ?? 0, message: err.message });
    }
  }

  const headers = result.meta.fields ?? [];
  const transactions = isV2Format(headers)
    ? parseV2(result.data, errors)
    : parseV1(result.data, errors);

  return { transactions, errors };
}
