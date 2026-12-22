import { api } from './client';

export interface MortgageTranche {
  id: number;
  propertyName: string | null;
  propertyValue: number | null;
  purchasePrice: number | null;
  tranche: number | null;
  principal: number;
  interestRate: number;
  rateType: string | null;
  fixedRateEndDate: string | null;
  startDate: string;
  monthlyInterest: number | null;
  ownershipShare: number | null;
}

export interface AmortizationEntry {
  id: number;
  mortgageId: number | null;
  date: string;
  amount: number;
  type: string;
  notes: string | null;
}

export interface ProjectionRow {
  year: number;
  outstanding: number;
  contribution: number;
  ltv: number;
}

export interface CreateMortgagePayload {
  propertyName?: string;
  propertyValue?: number;
  purchasePrice?: number;
  tranche?: number;
  principal: number;
  interestRate: number;
  rateType?: string;
  fixedRateEndDate?: string;
  startDate: string;
  ownershipShare?: number;
}

export interface AddAmortizationPayload {
  mortgageId: number;
  date: string;
  amount: number;
  type: 'direct' | 'indirect' | 'amortization' | 'interest' | 'other';
  notes?: string;
}

export async function fetchMortgage(): Promise<MortgageTranche[]> {
  const res = await api.get<{ success: boolean; data: MortgageTranche[] }>('/mortgage');
  return res.data.data;
}

export async function createMortgage(payload: CreateMortgagePayload): Promise<MortgageTranche> {
  const res = await api.post<{ success: boolean; data: MortgageTranche }>('/mortgage', payload);
  return res.data.data;
}

export async function updateMortgage(
  id: number,
  payload: Partial<CreateMortgagePayload>,
): Promise<MortgageTranche> {
  const res = await api.patch<{ success: boolean; data: MortgageTranche }>(
    `/mortgage/${id}`,
    payload,
  );
  return res.data.data;
}

export async function fetchAmortizationLog(mortgageId: number): Promise<AmortizationEntry[]> {
  const res = await api.get<{ success: boolean; data: AmortizationEntry[] }>(
    `/mortgage/amortization/${mortgageId}`,
  );
  return res.data.data;
}

export async function addAmortization(payload: AddAmortizationPayload): Promise<AmortizationEntry> {
  const res = await api.post<{ success: boolean; data: AmortizationEntry }>(
    '/mortgage/amortization',
    payload,
  );
  return res.data.data;
}

export async function fetchProjection(): Promise<ProjectionRow[]> {
  const res = await api.get<{ success: boolean; data: ProjectionRow[] }>('/mortgage/projection');
  return res.data.data;
}
