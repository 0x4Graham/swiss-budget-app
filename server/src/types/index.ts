export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
  meta?: PaginationMeta;
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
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

export interface ParsedTransaction {
  date: string;
  description: string;
  merchant?: string;
  amount: number;
  currency: string;
  foreignCurrency?: string;
  foreignAmount?: number;
  transactionType: string;
  rawType: string;
  cardNumber?: string;
  location?: string;
  category?: string;
  categorySource?: string;
  categoryConfidence?: number;
  /** ZKB mortgage contract number, set on interest-payment rows. */
  mortgageAccount?: string;
}

export interface ImportResult {
  batchId: string;
  source: string;
  fileName: string;
  total: number;
  imported: number;
  duplicates: number;
  errors: ParseError[];
}

export interface ParseError {
  line: number;
  column?: string;
  message: string;
  value?: string;
}

export interface CategoryResult {
  category: string;
  confidence: number;
  source: 'rule' | 'history' | 'ai' | 'manual' | 'swisscard';
}

export type TransactionType = 'spending' | 'income' | 'transfer' | 'investment' | 'fee';
export type Source = 'yuh' | 'revolut' | 'swisscard' | 'ikb' | 'zkb' | 'plasma-one' | 'ubs' | 'postfinance';
