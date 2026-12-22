import { useQuery } from '@tanstack/react-query';
import { fetchReport } from '@/api/reports';

export function useReport(year: number, month: number) {
  return useQuery({
    queryKey: ['report', year, month],
    queryFn: () => fetchReport(year, month),
  });
}
