import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useSetISINMapping } from '@/hooks/useInvestments';

interface ISINMapperDialogProps {
  isin: string;
  securityName?: string;
  open: boolean;
  onClose: () => void;
}

export function ISINMapperDialog({ isin, securityName, open, onClose }: ISINMapperDialogProps) {
  const [ticker, setTicker] = useState('');
  const [exchange, setExchange] = useState('');
  const [nameOverride, setNameOverride] = useState(securityName ?? '');

  const { mutate, isPending, isError, error } = useSetISINMapping();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) return;

    mutate(
      {
        isin,
        ticker: ticker.trim().toUpperCase(),
        exchange: exchange.trim() || undefined,
        securityName: nameOverride.trim() || undefined,
      },
      {
        onSuccess: () => {
          setTicker('');
          setExchange('');
          onClose();
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Map ticker for ISIN</DialogTitle>
          <DialogDescription>
            <span className="font-mono font-medium text-stone-700">{isin}</span>
            {securityName && (
              <span className="block mt-0.5 truncate">{securityName}</span>
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ticker">
              Ticker symbol <span className="text-red-500">*</span>
            </Label>
            <Input
              id="ticker"
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              placeholder="e.g. AAPL or NESN.SW"
              required
              className="font-mono uppercase"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="exchange">
              Exchange <span className="text-stone-400">(optional)</span>
            </Label>
            <Input
              id="exchange"
              type="text"
              value={exchange}
              onChange={(e) => setExchange(e.target.value)}
              placeholder="e.g. SW, US, L"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">
              Security name <span className="text-stone-400">(optional)</span>
            </Label>
            <Input
              id="name"
              type="text"
              value={nameOverride}
              onChange={(e) => setNameOverride(e.target.value)}
              placeholder="Override display name"
            />
          </div>

          {isError && (
            <p className="text-xs text-red-500">
              {error instanceof Error ? error.message : 'Failed to save mapping'}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !ticker.trim()}>
              {isPending ? 'Saving...' : 'Save mapping'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
