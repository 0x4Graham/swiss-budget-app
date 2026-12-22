/**
 * Salary detection. Employer names are personal data, so they come from the
 * SALARY_PATTERNS env var: comma-separated, case-insensitive regex sources.
 */
export function isSalaryText(text: string): boolean {
  return (process.env.SALARY_PATTERNS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .some((source) => new RegExp(source, 'i').test(text));
}
