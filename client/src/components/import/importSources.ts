export interface ImportSource {
  id: string;
  label: string;
  description: string;
  format: string;
  color: string;
  icon: string;
}

export const IMPORT_SOURCES: ImportSource[] = [
  {
    id: 'yuh',
    label: 'Yuh CSV',
    description: 'Export from Yuh app — account activity',
    format: '.csv',
    color: '#6b21a8',
    icon: 'Y',
  },
  {
    id: 'yuh-joint',
    label: 'Yuh Joint CSV',
    description: 'Shared Yuh account — groceries and day-to-day household spend, counted at 50%',
    format: '.csv',
    color: '#a855f7',
    icon: 'J',
  },
  {
    id: 'revolut',
    label: 'Revolut CSV',
    description: 'Statement export from Revolut app',
    format: '.csv',
    color: '#0075eb',
    icon: 'R',
  },
  {
    id: 'swisscard',
    label: 'Swisscard CSV',
    description: 'Credit card statement from Swisscard',
    format: '.csv',
    color: '#e11d48',
    icon: 'S',
  },
  {
    id: 'zkb',
    label: 'ZKB CSV',
    description: 'Account statement from Zürcher Kantonalbank',
    format: '.csv',
    color: '#0a3d6b',
    icon: 'Z',
  },
  {
    id: 'zkb-joint',
    label: 'ZKB Joint CSV',
    description: 'Shared household account — mortgage, taxes, building fees',
    format: '.csv',
    color: '#7c3aed',
    icon: 'J',
  },
  {
    id: 'ubs',
    label: 'UBS CSV',
    description: 'Account statement from UBS e-banking — not credit card statements',
    format: '.csv',
    color: '#b91c1c',
    icon: 'U',
  },
  {
    id: 'postfinance',
    label: 'PostFinance CSV',
    description: 'Account statement from e-finance, 2024 or later — not credit card statements',
    format: '.csv',
    color: '#ca8a04',
    icon: 'P',
  },
  {
    id: 'plasma-one',
    label: 'Plasma One CSV',
    description: 'Export from Plasma One — card spend, cashback and on-chain top-ups',
    format: '.csv',
    color: '#00d68f',
    icon: 'P',
  },
  {
    id: 'etherfi',
    label: 'ether.fi CSV',
    description: 'Transaction history from the ether.fi Cash card (older .xlsx exports also work)',
    format: '.csv,.xlsx',
    color: '#2563eb',
    icon: 'E',
  },
  {
    id: 'yuh-pdf',
    label: 'Yuh PDF',
    description: 'Investment portfolio PDF from Yuh',
    format: '.pdf',
    color: '#059669',
    icon: 'Y',
  },
];
