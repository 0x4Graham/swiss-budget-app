import { toLocalIsoDate } from './formatDate';

export type Period = 'ytd' | '1m' | '3m' | '6m' | '1y';

export const PERIODS: { value: Period; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: 'ytd', label: 'YTD' },
];

const formatDate = toLocalIsoDate;

export function getDateRange(period: Period): { dateFrom: string; dateTo: string } {
  const now = new Date();
  const dateTo = formatDate(now);
  const from = new Date(now);

  switch (period) {
    case '1m':
      from.setMonth(from.getMonth() - 1);
      break;
    case '3m':
      from.setMonth(from.getMonth() - 3);
      break;
    case '6m':
      from.setMonth(from.getMonth() - 6);
      break;
    case '1y':
      from.setFullYear(from.getFullYear() - 1);
      break;
    case 'ytd':
      from.setMonth(0, 1);
      break;
  }

  return { dateFrom: formatDate(from), dateTo };
}

export function getPriorDateRange(period: Period): { dateFrom: string; dateTo: string } {
  const current = getDateRange(period);
  // Parse as local calendar dates (new Date("YYYY-MM-DD") would be UTC midnight).
  const parseLocal = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y!, m! - 1, d!);
  };
  const currentFrom = parseLocal(current.dateFrom);
  const currentTo = parseLocal(current.dateTo);
  const durationDays = Math.round((currentTo.getTime() - currentFrom.getTime()) / 86_400_000);

  const priorTo = new Date(currentFrom);
  priorTo.setDate(priorTo.getDate() - 1); // day before current start
  const priorFrom = new Date(priorTo);
  priorFrom.setDate(priorFrom.getDate() - durationDays);

  return { dateFrom: formatDate(priorFrom), dateTo: formatDate(priorTo) };
}
