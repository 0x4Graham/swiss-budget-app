import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SaxoStatus } from '@/api/settings';
import Investments from './Investments';

function investments(saxo: Partial<SaxoStatus>, locked = false) {
  const client = new QueryClient();
  client.setQueryData(['api-keys'], { protection: locked ? 'locked' : 'none' });
  client.setQueryData<SaxoStatus>(['saxo'], {
    configured: true, connected: true, environment: 'live', syncing: false,
    refreshTokenExpired: false, refreshTokenExpiresAt: null,
    connectUrl: 'http://localhost:3001/api/saxo/connect', ...saxo,
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}><Investments /></QueryClientProvider>,
  );
}

describe('Saxo controls on Investments', () => {
  it('shows sync for an active session and disables it while syncing', () => {
    const active = investments({});
    expect(active).toContain('Sync Saxo');
    expect(active).not.toContain('Saxo PDF');
    expect(active).not.toContain('Connect to Saxo');
    expect(investments({ syncing: true })).toMatch(/<button[^>]*disabled[^>]*><svg[^]*?<\/svg>Syncing Saxo/);
  });

  it('starts sign-in on the host of the registered redirect URI', () => {
    const disconnected = investments({ connected: false });
    expect(disconnected).toContain('Connect to Saxo');
    expect(disconnected).toContain('href="http://localhost:3001/api/saxo/connect"');
    expect(disconnected).not.toContain('Saxo PDF');
  });

  it('explains why the user must reconnect even when a token is stored', () => {
    const expired = investments({ refreshTokenExpired: true });
    expect(expired).toContain('Reconnect to Saxo');
    expect(expired).toContain('session expired');
    expect(expired).not.toContain('Sync Saxo');
    expect(expired).not.toContain('Saxo PDF');
  });

  it('offers the PDF instead of syncing when live access is unavailable', () => {
    for (const html of [investments({ configured: false }), investments({ environment: 'sim' })]) {
      expect(html).toContain('Saxo PDF');
      expect(html).not.toContain('Sync Saxo');
    }
  });

  it('explains a locked key store and still allows environment-configured access', () => {
    const locked = investments({ configured: false, connected: false, environment: null }, true);
    expect(locked).toContain('Unlock API keys');
    expect(locked).not.toContain('Saxo PDF');
    expect(investments({}, true)).toContain('Sync Saxo');
  });

  it('explains a missing redirect URI without offering an unusable link', () => {
    const missing = investments({ connected: false, connectUrl: null });
    expect(missing).toContain('Check the Saxo redirect URI');
    expect(missing).not.toContain('Connect to Saxo');
  });
});
