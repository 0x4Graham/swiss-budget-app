import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/api/client';
import { fetchApiKeys, removeApiKey, saveApiKey, type ApiKey } from '@/api/settings';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Pages that show whether a service is configured. */
const AFFECTED = ['api-keys', 'settings', 'saxo', 'committee', 'crypto'];

export function ApiKeys() {
  const { data, isError } = useQuery({ queryKey: ['api-keys'], queryFn: fetchApiKeys });

  return (
    <div>
      <h2 className="mb-1 text-sm font-semibold text-stone-700">API Keys</h2>
      <p className="text-xs text-stone-500">
        Changes apply immediately. Keys are stored unencrypted in <code>api-keys.json</code> next to the database and are
        never shown again. For budget AI, also set the model and its address in <code>.env</code> (see the README).
      </p>
      {isError && <p role="alert" className="mt-3 text-sm text-rose-700">Could not load the API keys.</p>}
      {data?.blocked && <p role="alert" className="mt-3 text-sm text-amber-800">{data.blocked}</p>}
      <div className="mt-3 divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
        {data?.keys.map((key) => <ApiKeyRow key={key.name} apiKey={key} blocked={data.blocked !== null} />)}
      </div>
    </div>
  );
}

function ApiKeyRow({ apiKey, blocked }: { apiKey: ApiKey; blocked: boolean }) {
  const queryClient = useQueryClient();
  // The key stays in this field only. A React Query mutation would cache it as its variables.
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const { name, label, note, source } = apiKey;

  async function change(action: () => Promise<void>, done: string) {
    setBusy(true);
    setResult(null);
    try {
      await action();
      setValue('');
      setResult({ ok: true, text: done });
      await Promise.all(AFFECTED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch (error) {
      setResult({ ok: false, text: apiErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void change(() => saveApiKey(name, value), 'Saved.');
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2 px-4 py-3">
      <Label htmlFor={name} className="text-sm text-stone-700">{label}</Label>
      <p id={`${name}-note`} className="text-xs text-stone-500">{note}</p>
      {source === 'environment' ? (
        <p className="text-xs text-stone-600">Set by the environment as <code>{name}</code>. Change it there.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Input
            id={name}
            type="password"
            // Keeps browsers from filling in the app's own login password.
            autoComplete="new-password"
            className="min-w-40 flex-1"
            placeholder={source === 'app' ? '•••••••• (set)' : 'Not set'}
            aria-describedby={`${name}-note`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={blocked || busy}
          />
          <Button type="submit" variant="outline" disabled={blocked || busy || !value.trim()}>
            {source === 'app' ? 'Replace' : 'Save'}
          </Button>
          {source === 'app' && (
            <Button type="button" variant="destructive" disabled={blocked || busy} onClick={() => change(() => removeApiKey(name), 'Removed.')}>
              Remove
            </Button>
          )}
        </div>
      )}
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-xs text-emerald-700' : 'text-xs text-rose-700'}>
          {result.text}
        </p>
      )}
    </form>
  );
}
