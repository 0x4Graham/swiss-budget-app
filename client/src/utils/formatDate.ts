import { format, parseISO, isValid } from 'date-fns';

/** Format date as "15 Jan 2025" */
export function formatDate(dateStr: string): string {
  const date = parseISO(dateStr);
  if (!isValid(date)) return dateStr;
  return format(date, 'd MMM yyyy');
}

/** Format date as "Jan 2025" */
export function formatMonthYear(dateStr: string): string {
  const date = parseISO(dateStr);
  if (!isValid(date)) return dateStr;
  return format(date, 'MMM yyyy');
}

/** Format date as "15.01.2025" (Swiss style) */
export function formatDateSwiss(dateStr: string): string {
  const date = parseISO(dateStr);
  if (!isValid(date)) return dateStr;
  return format(date, 'dd.MM.yyyy');
}

/** Format time as "14:32" */
export function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  if (!isValid(date)) return '';
  return format(date, 'HH:mm');
}

/**
 * Local calendar date as YYYY-MM-DD. Use this instead of `toISOString().slice(0, 10)`,
 * which is UTC and returns yesterday between local midnight and 01:00/02:00 in Zurich.
 */
export function toLocalIsoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
