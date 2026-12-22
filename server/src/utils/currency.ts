/** Parse Swiss number format (strip apostrophes): "12'345.67" → 12345.67 */
export function parseSwissNumber(value: string): number {
  return parseFloat(value.replace(/'/g, '').replace(/,/g, ''));
}

/**
 * Parse a money amount from a bank export, whichever way it is punctuated:
 * 1'234.50, 1,234.50, 1.234,50, 1234,50 and 1234.5 all work. NaN when it is not a number.
 */
export function parseAmount(value: string): number {
  let s = value.replace(/['’\s\u00a0\u202f]/g, '').replace(/^\u2212/, '-');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    // Both present: the last one is the decimal mark
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (/^[+-]?\d{1,3}(,\d{3})+$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, '');
  } else {
    s = s.replace(',', '.');
  }
  return parseFloat(s);
}

/** Round to 2 decimal places */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
