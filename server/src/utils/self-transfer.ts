/**
 * Detect self-transfers: transactions that move money between
 * the user's own accounts (Yuh → Revolut, Yuh → ZKB, etc.)
 *
 * These should be typed as 'transfer' and categorised as
 * 'Internal Transfer' so they are excluded from spending totals.
 */

/**
 * Account-holder name patterns, supplied via the SELF_NAME_PATTERNS env var as
 * a comma-separated list of case-insensitive regex sources. Real names are
 * personal data, so they live in .env rather than in the repo — see
 * .env.example for the format.
 *
 * Compiled lazily and memoised so tests can set the env var before first use.
 */
let namePatterns: RegExp[] | null = null;

function selfNamePatterns(): RegExp[] {
  if (namePatterns) return namePatterns;
  namePatterns = (process.env.SELF_NAME_PATTERNS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((source) => new RegExp(source, 'i'));
  return namePatterns;
}

/** Test helper — drops the memoised patterns so a new env value takes effect. */
export function resetSelfNamePatterns(): void {
  namePatterns = null;
}

// Known bank/account keywords that signal an inter-account move
const BANK_TRANSFER_PATTERNS = [
  /transfer\s+to\s+(revolut|zkb|yuh|swisscard|ubs|cs|postfinance|raiffeisen|bcv|bcge|migros\s*bank)/i,
  /transfer\s+from\s+(revolut|zkb|yuh|swisscard|ubs|cs|postfinance|raiffeisen|bcv|bcge|migros\s*bank)/i,
  /virement\s+(vers|de)\s+/i,
  // Funding (or withdrawing from) the own Saxo brokerage account, e.g.
  // "Transfer to <holder name> (saxo Bank)". The cash only changes accounts — the
  // investment is recorded when Saxo executes a trade, so typing the funding leg as
  // an investment would count the same money twice.
  /transfer\s+(to|from)\b.*\bsaxo\b/i,
];

/**
 * Paying the Swisscard bill (eBill, standing order, any channel). The purchases are imported
 * from the card's own statement, so counting the bill as spending would count them twice.
 */
export function isCardBillPayment(text: string): boolean {
  return /\bswisscard\b/i.test(text);
}

/**
 * Returns true if the description looks like an internal transfer
 * between the user's own accounts.
 */
export function isSelfTransfer(description: string): boolean {
  // Check if the user's own name appears
  for (const pattern of selfNamePatterns()) {
    if (pattern.test(description)) return true;
  }
  // Check for known bank-to-bank transfer phrases
  for (const pattern of BANK_TRANSFER_PATTERNS) {
    if (pattern.test(description)) return true;
  }
  return false;
}
