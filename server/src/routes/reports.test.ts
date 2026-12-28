import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const dir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('report-test');
});

import app from '../app.js';
import { db, sqlite } from '../db/connection.js';
import { transactions } from '../db/schema.js';
import * as llm from '../services/llm.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

const path = '/api/reports/2026/1';
const report = () => request(app).get(path).expect(200);
/** Ask a question and return the figures the model was given for it. */
const factsFor = async (question: string) => {
  await request(app).post(`${path}/chat`).send({ question }).expect(200);
  return vi.mocked(llm.chat).mock.calls.at(-1)![0][0]!.content;
};
const row = { source: 'zkb', currency: 'CHF', date: '2026-01-02', transactionType: 'spending' };
const salary = { ...row, description: 'Salary', amount: 5000, transactionType: 'income' };
const rent = { ...row, description: 'Rent', amount: -1780, category: 'Housing' };
const other = { ...row, description: 'Food', amount: -1720, category: 'Groceries' };

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.stubEnv('AUTH_USERNAME', undefined);
  vi.stubEnv('AUTH_PASSWORD', undefined);
  vi.spyOn(llm, 'isEnabled').mockReturnValue(false);
  vi.spyOn(llm, 'modelSettings').mockReturnValue({ ...llm.modelSettings(), aiProvider: 'openai-compatible', aiEnabled: true });
  vi.spyOn(llm, 'chat').mockResolvedValue('An answer');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => closeAndRemove(sqlite, dir));

describe('monthly financial facts', () => {
  it('gives chat both labelled shares of the figures shown in the report', async () => {
    db.insert(transactions).values([salary, rent, other, { ...rent, isDuplicate: true }]).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ income: 5000, spending: 3500, saved: 1500, spendingRate: 70, savingsRate: 30 });
    expect(data.byCategory[0]).toMatchObject({ total: 1780, percentage: 50.9, incomePercentage: 35.6 });
    const facts = await factsFor('Did Housing really use 50.9% of my income?');
    expect(facts).toMatch(/- Housing: CHF.1.780 \(50\.9% of spending, 35\.6% of income, 1 items\)/);
    expect(facts).toContain('70.0% of income');
    expect(facts).toContain('Savings rate: 30.0% of income');
  });

  it('shows undefined shares for missing income and keeps a negative balance', async () => {
    db.insert(transactions).values(rent).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ saved: -1780, savingsRate: null, spendingRate: null });
    expect(data.byCategory[0]).toMatchObject({ percentage: 100, incomePercentage: null });
    expect(data.commentary[0]).toContain('spending exceeded income');
    const facts = await factsFor('What share of income went to housing?');
    expect(facts).toContain('100.0% of spending, share of income unavailable');
    expect(facts).not.toContain('0% of income');
  });

  it('distinguishes a zero share from a zero denominator when refunds cancel spending', async () => {
    db.insert(transactions).values([salary, rent, { ...rent, amount: 1780, transactionType: 'refund' }]).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ spending: 0, spendingRate: 0, savingsRate: 100 });
    expect(data.byCategory[0]).toMatchObject({ percentage: null, incomePercentage: 0 });
    expect(await factsFor('Housing?')).toContain('share of spending unavailable, 0.0% of income');
  });

  it('retains negative savings and shares above 100% without clamping', async () => {
    db.insert(transactions).values([{ ...salary, amount: 1000 }, rent]).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ saved: -780, savingsRate: -78, spendingRate: 178 });
    expect(data.byCategory[0].incomePercentage).toBe(178);
    expect(await factsFor('Savings?')).toContain('-78.0% of income');
  });

  it('uses the same personal share and spread bill across the year boundary in both views', async () => {
    const december = '2025-12-01';
    db.insert(transactions).values([
      { ...salary, date: december, amount: 4000 },
      { ...rent, date: december, amount: -1200, spreadMonths: 12, personalShare: 0.5 },
      salary,
    ]).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ spending: 50, savingsRate: 99 });
    expect(data.comparison).toMatchObject({ spending: 50, spendingChange: 0, incomeChange: 25 });
    expect(data.dailySpending).toEqual([{ date: '2026-01-01', total: 50 }]);
    expect(await factsFor('Tell me about housing')).toContain('100.0% of spending, 1.0% of income');
  });

  it('keeps an allocated charge in the breakdown when no new payment was made this month', async () => {
    db.insert(transactions).values({ ...rent, date: '2025-12-01', amount: -120, spreadMonths: 2 }).run();
    const { data } = (await report()).body;
    expect(data.summary).toMatchObject({ transactionCount: 0, costCount: 1, spending: 60 });
    expect(data.topMerchants[0]).toMatchObject({ total: 60, percentage: 100, incomePercentage: null });
  });

  it('bounds history before asking the model', async () => {
    const history = Array.from({ length: 6 }, () => ({ role: 'user', content: 'Savings?' }));
    const send = () => request(app).post(`${path}/chat`).send({ question: 'Housing?', history });
    await send().expect(200);
    history.push(history[0]!);
    await send().expect(400);
    expect(llm.chat).toHaveBeenCalledTimes(1);
  });

  it('validates the month before dispatching chat', async () => {
    await request(app).post('/api/reports/2026/13/chat').send({ question: 'Housing?' }).expect(400);
    expect(llm.chat).not.toHaveBeenCalled();
  });
});
