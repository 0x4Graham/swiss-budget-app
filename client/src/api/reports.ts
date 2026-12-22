import { api } from './client';

export interface ReportSummary {
  income: number;
  spending: number;
  invested: number;
  saved: number;
  savingsRate: number;
  transactionCount: number;
  txCounts: { income: number; spending: number; investment: number; transfer: number };
}

export interface ReportComparison {
  income: number;
  spending: number;
  invested: number;
  incomeChange: number | null;
  spendingChange: number | null;
}

export interface CategoryBreakdown {
  category: string;
  total: number;
  count: number;
  percentage: number;
}

export interface TopMerchant {
  merchant: string;
  total: number;
  count: number;
  category: string;
}

export interface DailySpending {
  date: string;
  total: number;
}

export interface MonthlyReport {
  year: number;
  month: number;
  summary: ReportSummary;
  comparison: ReportComparison;
  byCategory: CategoryBreakdown[];
  topMerchants: TopMerchant[];
  dailySpending: DailySpending[];
  commentary: string[];
}

export async function fetchReport(year: number, month: number): Promise<MonthlyReport> {
  const { data } = await api.get(`/reports/${year}/${month}`);
  return data.data;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export async function chatWithReport(
  year: number,
  month: number,
  question: string,
  history: ChatMessage[],
): Promise<string> {
  const { data } = await api.post(`/reports/${year}/${month}/chat`, { question, history }, { timeout: 90000 });
  return data.data.answer;
}
