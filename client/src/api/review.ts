import { api } from './client';

export type ReviewSeverity = 'action' | 'warning' | 'info';

export interface ReviewIssueTransaction {
  id: number;
  accountId: number | null;
  source: string;
  date: string;
  description: string;
  merchant: string | null;
  amount: number;
  currency: string;
  amountChf: number | null;
  category: string | null;
  transactionType: string | null;
  isWorkRelated: boolean | null;
}

export interface ReviewIssueGroup {
  id: string;
  title: string;
  severity: ReviewSeverity;
  count: number;
  summary: string;
  actionLabel: string;
  actionUrl: string;
  transactions: ReviewIssueTransaction[];
}

export interface ReviewInbox {
  dateFrom: string | null;
  dateTo: string | null;
  totalIssues: number;
  groups: ReviewIssueGroup[];
}

export async function getReviewInbox(filters: { dateFrom?: string; dateTo?: string } = {}): Promise<ReviewInbox> {
  const { data } = await api.get('/review/issues', { params: filters });
  return data.data;
}
