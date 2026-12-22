/** Parse DD/MM/YYYY or DD-MM-YYYY to YYYY-MM-DD */
export function parseDDMMYYYY(dateStr: string): string {
  const sep = dateStr.includes('/') ? '/' : '-';
  const [day, month, year] = dateStr.split(sep);
  return `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`;
}

/** Parse DD.MM.YYYY to YYYY-MM-DD */
export function parseDotDate(dateStr: string): string {
  const [day, month, year] = dateStr.split('.');
  return `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`;
}

/** Parse YYYY-MM-DD HH:MM:SS to YYYY-MM-DD */
export function parseISODateTime(dateStr: string): string {
  return dateStr.split(' ')[0]!;
}

/** Get current date as YYYY-MM-DD */
export function today(): string {
  return new Date().toISOString().split('T')[0]!;
}
