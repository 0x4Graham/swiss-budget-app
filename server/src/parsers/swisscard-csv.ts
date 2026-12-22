import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseDotDate } from '../utils/date.js';
import { isSelfTransfer } from '../utils/self-transfer.js';
import { parseAmount } from '../utils/currency.js';

/**
 * Map Swisscard Merchant Category (MCC description) to internal category.
 * Returns undefined if no mapping found so the AI categorizer can handle it.
 */
function mapMerchantCategory(
  mcc: string,
): { category: string; confidence: number } | undefined {
  const lower = mcc.toLowerCase();
  // Groceries
  if (lower.includes('grocery') || lower.includes('supermarket') || lower.includes('food store')
    || lower.includes('department store') || lower.includes('miscellaneous food')) {
    return { category: 'Groceries', confidence: 0.9 };
  }
  // Dining Out
  if (lower.includes('restaurant') || lower.includes('eating place') || lower.includes('dining')
    || lower.includes('fast food') || lower.includes('cafe') || lower.includes('candy')
    || lower.includes('confection') || lower.includes('bakery')) {
    return { category: 'Dining Out', confidence: 0.9 };
  }
  // Transport
  if (lower.includes('taxi') || lower.includes('limousine') || lower.includes('parking')
    || lower.includes('automobile rental') || lower.includes('car rental')
    || lower.includes('fuel') || lower.includes('gas station') || lower.includes('transit')) {
    return { category: 'Transport', confidence: 0.85 };
  }
  // Travel
  if (lower.includes('air carrier') || lower.includes('airline') || lower.includes('hotel')
    || lower.includes('lodging') || lower.includes('travel') || lower.includes('duty free')) {
    return { category: 'Travel', confidence: 0.85 };
  }
  // Health & Beauty
  if (lower.includes('pharmacy') || lower.includes('health') || lower.includes('medical')
    || lower.includes('beauty') || lower.includes('drug store')) {
    return { category: 'Health & Beauty', confidence: 0.85 };
  }
  // Insurance
  if (lower.includes('insurance')) {
    return { category: 'Insurance', confidence: 0.9 };
  }
  // Entertainment
  if (lower.includes('entertainment') || lower.includes('cinema') || lower.includes('theatre')
    || lower.includes('band') || lower.includes('orchestra') || lower.includes('amusement')
    || lower.includes('recreation') || lower.includes('sport')) {
    return { category: 'Entertainment', confidence: 0.85 };
  }
  // Shopping
  if (lower.includes('clothing') || lower.includes('apparel') || lower.includes('shoe')
    || lower.includes('electronics') || lower.includes('computer') || lower.includes('book')
    || lower.includes('stationery') || lower.includes('gift') || lower.includes('jewelry')) {
    return { category: 'Shopping', confidence: 0.85 };
  }
  // Education
  if (lower.includes('education') || lower.includes('school') || lower.includes('university')) {
    return { category: 'Education', confidence: 0.85 };
  }
  return undefined;
}

/**
 * Determine transaction type from Swisscard debit/credit column and raw type.
 */
function mapSwisscardType(
  debitCreditColumn: string,
  rawType: string,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' {
  const lower = rawType.toLowerCase();
  // Whole words only: many exports have no type column, so this can be a merchant name
  // ("COFFEE", "KAFFEEHAUS").
  if (/\bfees?\b|gebühr|\b(service|finance|late|interest) charges?\b/.test(lower)) {
    return 'fee';
  }
  // Merchant refunds are genuine money back — income, so they offset the
  // original purchase in totals (unlike bill payments, which are transfers)
  if (lower.includes('refund')) {
    if (debitCreditColumn.toUpperCase() === 'CREDIT' || debitCreditColumn.toUpperCase() === 'C') {
      return 'income';
    }
    return 'spending';
  }
  if (lower.includes('payment') || lower.includes('zahlung') || lower.includes('thank you')) {
    // Payment TO the card = transfer (paying off card balance)
    if (debitCreditColumn.toUpperCase() === 'CREDIT' || debitCreditColumn.toUpperCase() === 'C') {
      return 'transfer';
    }
    return 'spending';
  }
  if (lower.includes('transfer') || lower.includes('übertrag')) {
    return 'transfer';
  }
  // Default: check Debit/Credit column
  if (debitCreditColumn.toUpperCase() === 'CREDIT' || debitCreditColumn.toUpperCase() === 'C') {
    return 'income';
  }
  return 'spending';
}

export function parseSwisscardCsv(content: string): ParseResult {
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
      // Swisscard column names vary across export versions; handle all known variants
      const dateRaw =
        row['Transaction date'] ?? row['Transaction Date'] ??
        row['Date'] ?? row['date'] ??
        row['Booking Date'] ?? row['Buchungsdatum'] ?? '';
      const description =
        row['Description'] ?? row['description'] ??
        row['Text'] ?? '';
      const merchant =
        row['Merchant'] ?? row['Händler'] ?? '';
      const amountRaw =
        row['Amount'] ?? row['amount'] ??
        row['Betrag'] ?? '';
      const currency =
        row['Currency'] ?? row['currency'] ??
        row['Währung'] ?? 'CHF';
      const debitCreditCol =
        row['Debit/Credit'] ?? row['D/C'] ?? row['Type'] ??
        row['Buchungsart'] ?? 'Debit';
      const rawType =
        (row['Transaction Type'] ?? row['type'] ??
        row['Art']) || description || '';
      const merchantCategory =
        row['Merchant Category'] ?? row['MCC'] ?? row['Kategorie'] ?? '';
      const registeredCategory =
        row['Registered Category'] ?? '';
      const fxCurrency =
        row['Foreign Currency'] ?? row['Fremdwährung'] ?? '';
      const fxAmountRaw =
        row['Amount in foreign currency'] ?? row['Foreign Amount'] ??
        row['Fremdwährungsbetrag'] ?? '';
      const cardNumber =
        row['Card number'] ?? row['Card Number'] ??
        row['Card'] ?? row['Karte'] ?? '';

      if (!dateRaw) {
        errors.push({ line: lineNumber, message: 'Missing date', column: 'Date' });
        return;
      }

      if (!amountRaw) {
        errors.push({ line: lineNumber, message: 'Missing amount', column: 'Amount' });
        return;
      }

      let date: string;
      try {
        date = parseDotDate(dateRaw);
      } catch {
        errors.push({
          line: lineNumber,
          message: `Invalid date format: ${dateRaw}`,
          column: 'Date',
          value: dateRaw,
        });
        return;
      }

      // Parse amount — Swisscard has INVERTED sign convention:
      // positive value = debit (money spent), negative = credit (refund/payment)
      // We normalise so that spending is negative, credits are positive.
      const rawAmount = parseAmount(amountRaw);
      if (isNaN(rawAmount)) {
        errors.push({
          line: lineNumber,
          message: `Invalid amount: ${amountRaw}`,
          column: 'Amount',
          value: amountRaw,
        });
        return;
      }

      // Use Debit/Credit column as authoritative for sign:
      // DEBIT  (D) → spending  → negative amount
      // CREDIT (C) → income    → positive amount
      const isCredit =
        debitCreditCol.toUpperCase() === 'CREDIT' ||
        debitCreditCol.toUpperCase() === 'C';

      // Invert raw amount: Swisscard positives are debits
      const amount = isCredit ? Math.abs(rawAmount) : -Math.abs(rawAmount);

      let transactionType = mapSwisscardType(debitCreditCol, rawType);

      // Override to transfer if this is a self-transfer (between own accounts)
      if (isSelfTransfer(description)) {
        transactionType = 'transfer';
      }

      const tx: ParsedTransaction = {
        date,
        description: description || merchant || rawType,
        merchant: merchant || description || undefined,
        amount,
        currency: currency || 'CHF',
        transactionType,
        rawType: rawType || debitCreditCol,
      };

      if (cardNumber) {
        tx.cardNumber = cardNumber;
      }

      // Foreign currency
      if (fxCurrency && fxCurrency !== currency) {
        tx.foreignCurrency = fxCurrency;
        if (fxAmountRaw) {
          const fxAmount = parseAmount(fxAmountRaw);
          if (!isNaN(fxAmount)) {
            tx.foreignAmount = isCredit ? Math.abs(fxAmount) : -Math.abs(fxAmount);
          }
        }
      }

      // Self-transfer category
      if (isSelfTransfer(description)) {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      }

      // Category from Merchant Category or Registered Category (MCC description)
      const categorySource = merchantCategory || registeredCategory;
      if (!tx.category && categorySource) {
        const mapped = mapMerchantCategory(categorySource);
        if (mapped) {
          tx.category = mapped.category;
          tx.categorySource = 'swisscard';
          tx.categoryConfidence = mapped.confidence;
        }
      }

      transactions.push(tx);
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return { transactions, errors };
}
