import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as llm from './llm.service.js';
import { answerQuestion, reportCommentary } from './report-insights.js';
import type { MonthlyReport } from './report.service.js';

const report: MonthlyReport = {
  year: 2026, month: 12,
  summary: {
    income: 5000, spending: 3500, saved: 1500, invested: 0, savingsRate: 30, spendingRate: 70,
    costCount: 2, transactionCount: 3, txCounts: { spending: 2, income: 1, investment: 0, transfer: 0 },
  },
  comparison: { income: 5000, spending: 2500, invested: 0, incomeChange: 0, spendingChange: 40 },
  byCategory: [
    { category: 'Housing', total: 1780, count: 1, percentage: 50.9, incomePercentage: 35.6 },
    { category: 'Groceries', total: 1720, count: 1, percentage: 49.1, incomePercentage: 34.4 },
  ],
  topMerchants: [{ merchant: 'Rent', category: 'Housing', total: 1780, count: 1, percentage: 50.9, incomePercentage: 35.6 }],
  dailySpending: [],
};
const settings = (aiProvider: 'ollama' | 'openai-compatible' | 'chatgpt', aiEnabled = true) =>
  vi.spyOn(llm, 'modelSettings').mockReturnValue({ ...llm.modelSettings(), aiProvider, aiEnabled });

beforeEach(() => {
  vi.spyOn(llm, 'isEnabled').mockReturnValue(true);
  vi.spyOn(llm, 'generate').mockResolvedValue(null);
  vi.spyOn(llm, 'chat').mockResolvedValue('An answer');
});
afterEach(() => { vi.restoreAllMocks(); });

describe('commentary', () => {
  it('gives the model labelled figures and keeps what it writes', async () => {
    const lines = ['Housing took 35.6% of your income.', 'You saved 30.0% of your income.', '3 purchases stood out this month.'];
    vi.mocked(llm.generate).mockResolvedValue(`${lines[0]}\n- ${lines[1]}\n2) ${lines[2]}`);
    expect(await reportCommentary(report)).toEqual(lines);
    const prompt = vi.mocked(llm.generate).mock.calls[0]![0];
    expect(prompt).toContain('50.9% of spending, 35.6% of income');
    expect(prompt).toContain('+40.0% compared with the previous month');
  });

  it.each([null, 'Too short.'])('uses the built-in rules when the model gives no usable answer (%s)', async (reply) => {
    vi.mocked(llm.generate).mockResolvedValue(reply);
    const text = (await reportCommentary(report)).join('\n');
    expect(text).toContain('You saved 30.0% of income in December');
    expect(text).toContain('Spending jumped 40% vs last month');
    expect(text).toContain('50.9% of spending, 35.6% of income');
    expect(text).toContain('higher end for Switzerland');
    expect(text).toContain('Biggest single merchant: Rent');
  });

  it('does not invent a savings rate for a month without income or spending', async () => {
    vi.mocked(llm.isEnabled).mockReturnValue(false);
    const summary = { ...report.summary, income: 0, spending: 0, saved: 0, savingsRate: null, spendingRate: null };
    const comparison = { ...report.comparison, spendingChange: null };
    expect(await reportCommentary({ ...report, summary, comparison, byCategory: [], topMerchants: [] }))
      .toEqual(['No income was recorded in December, so there is no savings rate.']);
    expect(llm.generate).not.toHaveBeenCalled();
  });
});

describe('chat', () => {
  const chat = { question: 'Did housing use 50.9% of my income?', history: [{ role: 'user' as const, content: 'Hi' }] };

  it('sends the history and question with the labelled figures', async () => {
    settings('openai-compatible');
    expect(await answerQuestion(report, chat)).toBe('An answer');
    expect(vi.mocked(llm.chat).mock.calls[0]![0]).toEqual([
      { role: 'system', content: expect.stringContaining('50.9% of spending, 35.6% of income') },
      chat.history[0],
      { role: 'user', content: chat.question },
    ]);
  });

  it('says so when the model is off, unavailable or silent', async () => {
    settings('ollama', false);
    expect(await answerQuestion(report, chat)).toContain('unavailable');
    settings('chatgpt');
    const available = vi.spyOn(llm, 'isAvailable').mockResolvedValue(false);
    expect(await answerQuestion(report, chat)).toContain('unavailable');
    expect(llm.chat).not.toHaveBeenCalled();
    available.mockResolvedValue(true);
    vi.mocked(llm.chat).mockResolvedValue(null);
    expect(await answerQuestion(report, chat)).toContain('Try again');
  });
});
