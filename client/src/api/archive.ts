import { api } from './client';

export interface ReportSnapshot {
  id: number;
  year: number;
  month: number;
  title: string;
  summaryJson: string;
  reportJson: string;
  notes: string | null;
  createdAt: string | null;
}

export async function listReportSnapshots(): Promise<ReportSnapshot[]> {
  const { data } = await api.get('/archive/reports');
  return data.data;
}

export async function saveReportSnapshot(payload: {
  year: number;
  month: number;
  title: string;
  summary: unknown;
  report: unknown;
  notes?: string | null;
}): Promise<ReportSnapshot> {
  const { data } = await api.post('/archive/reports', payload);
  return data.data;
}
