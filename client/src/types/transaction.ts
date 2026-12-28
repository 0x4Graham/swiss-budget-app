export interface Transaction {
  id: number;
  accountId: number | null;
  source: string;
  date: string;
  description: string;
  merchant: string | null;
  amount: number;
  currency: string;
  amountChf: number | null;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  category: string | null;
  categoryConfidence: number | null;
  categorySource: string | null;
  transactionType: string | null;
  rawType: string | null;
  cardNumber: string | null;
  location: string | null;
  isDuplicate: boolean | null;
  isWorkRelated: boolean | null;
  importBatchId: string | null;
  createdAt: string | null;
}

export interface TransactionFilters {
  dateFrom?: string;
  dateTo?: string;
  source?: string;
  currency?: string;
  category?: string;
  transactionType?: string;
  search?: string;
  amountMin?: number;
  amountMax?: number;
  page?: number;
  pageSize?: number;
  sortBy?: 'date' | 'amount' | 'source' | 'category' | 'currency';
  sortDir?: 'asc' | 'desc';
}

export interface PaginatedTransactions {
  data: Transaction[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImportResult {
  batchId: string;
  source: string;
  fileName: string;
  total: number;
  imported: number;
  duplicates: number;
  errors?: ParseError[];
  /** What auto-categorisation did with the new rows (absent for a re-upload of the same file). */
  categorization?: {
    total: number;
    categorized: number;
    retyped: number;
    treatmentsApplied: number;
    remaining: number;
  };
}

export interface ParseError {
  line: number;
  column?: string;
  message: string;
  value?: string;
}

export interface Account {
  id: number;
  name: string;
  source: string;
  currency: string;
  currentBalance: number | null;
  lastUpdated: string | null;
}

export type TransactionType = 'spending' | 'income' | 'transfer' | 'investment' | 'fee';
export type Source = 'yuh' | 'revolut' | 'swisscard' | 'zkb' | 'ikb' | 'ubs' | 'postfinance';
