export const SOURCES = ['yuh', 'revolut', 'swisscard', 'zkb', 'ikb', 'etherfi', 'zkb-joint', 'yuh-joint', 'plasma-one', 'ubs', 'postfinance'] as const;

export const CURRENCIES = ['CHF', 'EUR', 'USD', 'GBP', 'ZAR'] as const;

export const SOURCE_LABELS: Record<string, string> = {
  yuh: 'Yuh',
  revolut: 'Revolut',
  swisscard: 'Swisscard',
  zkb: 'ZKB',
  ikb: 'IKB',
  etherfi: 'ether.fi',
  'zkb-joint': 'ZKB Joint',
  'yuh-joint': 'Yuh Joint',
  'plasma-one': 'Plasma One',
  ubs: 'UBS',
  postfinance: 'PostFinance',
};

export const SOURCE_COLORS: Record<string, string> = {
  yuh: '#6b21a8',
  revolut: '#0075eb',
  swisscard: '#e11d48',
  zkb: '#0a3d6b',
  ikb: '#059669',
  etherfi: '#2563eb',
  'zkb-joint': '#7c3aed',
  'yuh-joint': '#a855f7',
  'plasma-one': '#00d68f',
  ubs: '#b91c1c',
  postfinance: '#ca8a04',
};
