export const CATEGORY_COLORS: Record<string, string> = {
  'Groceries': '#4a7c59',
  'Dining Out': '#c4923a',
  'Transport': '#5b7fa5',
  'Housing': '#8b6e8e',
  'Insurance': '#6b7280',
  'Health & Beauty': '#b5534a',
  'Shopping': '#c4923a',
  'Travel': '#5ba5a5',
  'Entertainment': '#8b6e8e',
  'Education': '#5ba58e',
  'Investments': '#4a7c59',
  'Income': '#3d8b6e',
  'Transfers': '#9a8f7f',
  'Internal Transfer': '#a8a29e',
  'Credit Card Payment': '#7a8b9a',
  'Subscriptions': '#7c6ca5',
  'Fees & Charges': '#b5534a',
  'Other': '#6b7280',
};

export const CATEGORIES = Object.keys(CATEGORY_COLORS);

export function getCategoryColor(category: string): string {
  return CATEGORY_COLORS[category] || CATEGORY_COLORS['Other']!;
}
