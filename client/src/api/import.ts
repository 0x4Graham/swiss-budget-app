import { api } from './client';
import type { ImportResult } from '../types/transaction';

export async function importFile(source: string, file: File): Promise<ImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post(`/import/${source}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data as ImportResult;
}
