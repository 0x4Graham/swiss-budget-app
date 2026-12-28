import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiKeys } from '@/hooks/useApiKeys';
import { fetchSaxoStatus, syncSaxo } from '@/api/settings';
import { isSaxoConnected, saxoStatusPollInterval } from '@/utils/saxoConnect';

/** Both Settings and Investments can start a sign-in, which syncs in a separate tab. */
export function useSaxo(refreshPrices: () => void) {
  const client = useQueryClient();
  const waitingSince = useRef<number | null>(null);
  const query = useQuery({
    queryKey: ['saxo'],
    queryFn: async () => {
      const status = await fetchSaxoStatus();
      if (status.syncing) waitingSince.current ??= Date.now();
      return status;
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (q) => saxoStatusPollInterval(q.state.data, waitingSince.current, Date.now()),
    refetchIntervalInBackground: true,
  });
  const status = query.isError ? undefined : query.data;
  const keysLocked = useApiKeys().data?.protection === 'locked' && !status?.configured;
  const connected = isSaxoConnected(status);
  const live = status?.environment === 'live';
  const sync = useMutation({
    mutationFn: syncSaxo,
    onSuccess: () => {
      // A status check may also have seen this manual sync in progress.
      waitingSince.current = null;
      refreshPrices();
    },
    // Both holdings and balances can change. A rejected token also changes the available action.
    onSettled: () => client.invalidateQueries(),
  });

  useEffect(() => {
    // The callback stores tokens before writing the portfolio. Wait for both.
    if (waitingSince.current === null || !connected || status?.syncing) return;
    waitingSince.current = null;
    if (live && !sync.isPending) {
      void client.invalidateQueries();
      refreshPrices();
    }
  }, [client, connected, live, status?.syncing, sync.isPending, refreshPrices]);

  function startSignIn() {
    sync.reset();
    waitingSince.current = Date.now();
    void query.refetch();
  }

  return { status, connected, keysLocked, live, sync, startSignIn, statusError: query.isError };
}
