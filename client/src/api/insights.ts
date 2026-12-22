import { api } from './client';

export interface BriefLink {
  path: string;
  label: string;
}

export interface BriefMover {
  category: string;
  spent: number;
  typical: number;
  /** spent − typical: positive = more than usual. */
  delta: number;
  /** Largest payments behind an increase; empty for decreases. */
  drivers: string;
  link: BriefLink;
}

export interface MonthBrief {
  year: number;
  month: number;
  phase: 'past' | 'current' | 'future';
  headline: string;
  context: string | null;
  tone: 'positive' | 'neutral' | 'warning';
  movers: BriefMover[];
  attention: Array<{ text: string; link?: BriefLink }>;
}

export async function getMonthBrief(year: number, month: number): Promise<MonthBrief> {
  const res = await api.get<{ success: boolean; data: MonthBrief }>('/insights', { params: { year, month } });
  return res.data.data;
}
