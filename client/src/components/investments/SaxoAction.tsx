import { ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { useSaxo } from '@/hooks/useSaxo';

type Saxo = ReturnType<typeof useSaxo>;

export function SaxoAction({ saxo }: { saxo: Saxo }) {
  const { status, connected, live, sync, startSignIn } = saxo;
  if (!status?.configured) return null;
  if (!connected && status.connectUrl) {
    return (
      <Button variant="outline" asChild>
        <a href={status.connectUrl} target="_blank" rel="noopener noreferrer" onClick={startSignIn}>
          <ExternalLink size={14} />
          {status.refreshTokenExpired ? 'Reconnect to Saxo' : 'Connect to Saxo'}
        </a>
      </Button>
    );
  }
  if (!connected || !live) return null;
  const busy = sync.isPending || status.syncing;
  return (
    <Button variant="outline" onClick={() => sync.mutate()} disabled={busy}>
      <RefreshCw size={14} className={busy ? 'animate-spin' : ''} />
      {busy ? 'Syncing Saxo…' : 'Sync Saxo'}
    </Button>
  );
}

export function SaxoFeedback({ saxo }: { saxo: Saxo }) {
  const { status, statusError, connected, sync } = saxo;
  if (statusError) return <p role="alert" className="text-sm text-red-600">Could not check the Saxo connection.</p>;
  if (saxo.keysLocked) {
    return <p className="text-sm text-amber-700">Unlock API keys to check Saxo and resume session renewal.</p>;
  }
  if (!status?.configured) return null;
  if (status.environment === 'sim') {
    return <p className="text-sm text-stone-600">Saxo is in simulation mode. Holdings will not sync.</p>;
  }
  if (!connected && !status.connectUrl) {
    return <p role="alert" className="text-sm text-red-600">Check the Saxo redirect URI to enable sign-in.</p>;
  }
  if (sync.isError) {
    return <p role="alert" className="text-sm text-red-600">Saxo sync failed. {connected ? 'Please try again.' : 'Sign in again to sync.'}</p>;
  }
  if (!connected && status.refreshTokenExpired) {
    return <p className="text-sm text-amber-700">Your Saxo session expired. Reconnect to update the saved holdings.</p>;
  }
  if (!connected) {
    return <p className="text-sm text-stone-600">Sign in to grant read access and sync positions and cash.</p>;
  }
  if (!sync.data || status.syncing) return null;
  return (
    <p role="status" className="text-sm text-stone-600">
      Synced {sync.data.positions} Saxo {sync.data.positions === 1 ? 'position' : 'positions'} and{' '}
      {sync.data.accountsUpdated} cash {sync.data.accountsUpdated === 1 ? 'balance' : 'balances'}.
    </p>
  );
}
