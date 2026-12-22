import { createContext, useContext, useState, useMemo, useCallback, type ReactNode } from 'react';
import { toLocalIsoDate } from '@/utils/formatDate';

export type Period = '1M' | '3M' | '6M' | '9M' | '1Y' | 'YTD';

export const PERIODS: { key: Period; label: string }[] = [
  { key: '1M', label: '1M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: '9M', label: '9M' },
  { key: '1Y', label: '1Y' },
  { key: 'YTD', label: 'YTD' },
];

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface DateContextValue {
  year: number;
  month: number;
  period: Period;
  setYear: (y: number) => void;
  setMonth: (m: number) => void;
  setPeriod: (p: Period) => void;
  goBack: () => void;
  goForward: () => void;
  isCurrentMonth: boolean;
  dateFrom: string;
  dateTo: string;
  label: string;
}

const DateContext = createContext<DateContextValue | null>(null);

export function useDateContext(): DateContextValue {
  const ctx = useContext(DateContext);
  if (!ctx) throw new Error('useDateContext must be used within DateProvider');
  return ctx;
}

function getDateRange(period: Period, year: number, month: number): { dateFrom: string; dateTo: string; label: string } {
  const now = new Date();
  const today = toLocalIsoDate(now);

  if (period === '1M') {
    const dateFrom = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const dateTo = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { dateFrom, dateTo, label: `${MONTH_NAMES[month - 1]} ${year}` };
  }

  if (period === 'YTD') {
    const dateFrom = `${now.getFullYear()}-01-01`;
    return { dateFrom, dateTo: today, label: `YTD ${now.getFullYear()}` };
  }

  const months = period === '3M' ? 3 : period === '6M' ? 6 : period === '9M' ? 9 : 12;
  const from = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);
  const dateFrom = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-01`;
  const fromLabel = `${MONTH_NAMES[from.getMonth()]?.slice(0, 3)} ${from.getFullYear()}`;
  const toLabel = `${MONTH_NAMES[now.getMonth()]?.slice(0, 3)} ${now.getFullYear()}`;
  return { dateFrom, dateTo: today, label: `${fromLabel} – ${toLabel}` };
}

export function DateProvider({ children }: { children: ReactNode }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [period, setPeriod] = useState<Period>('1M');

  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;

  const goBack = useCallback(() => {
    if (month === 1) {
      setYear(year - 1);
      setMonth(12);
    } else {
      setMonth(month - 1);
    }
  }, [year, month, setYear, setMonth]);

  const goForward = useCallback(() => {
    const current = new Date();
    const curYear = current.getFullYear();
    const curMonth = current.getMonth() + 1;
    // Never navigate past the current month
    if (year > curYear || (year === curYear && month >= curMonth)) return;
    if (month === 12) {
      setYear(year + 1);
      setMonth(1);
    } else {
      setMonth(month + 1);
    }
  }, [year, month, setYear, setMonth]);

  const { dateFrom, dateTo, label } = useMemo(
    () => getDateRange(period, year, month),
    [period, year, month],
  );

  const value = useMemo<DateContextValue>(() => ({
    year, month, period,
    setYear, setMonth, setPeriod,
    goBack, goForward,
    isCurrentMonth,
    dateFrom, dateTo, label,
  }), [year, month, period, isCurrentMonth, dateFrom, dateTo, label, goBack, goForward, setYear, setMonth, setPeriod]);

  return <DateContext.Provider value={value}>{children}</DateContext.Provider>;
}
