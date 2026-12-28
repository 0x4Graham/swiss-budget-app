import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageLayout } from '@/components/layout/PageLayout';
import { ImportSourceSelector } from '@/components/import/ImportSourceSelector';
import { IMPORT_SOURCES } from '@/components/import/importSources';
import { FileUploader } from '@/components/import/FileUploader';
import type { ImportResult } from '@/types/transaction';
import { formatDate } from '@/utils/formatDate';
import { CheckCircle2, History, Info } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

interface HistoryEntry {
  result: ImportResult;
  importedAt: string;
}

export default function Import() {
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const queryClient = useQueryClient();

  const selectedMeta = IMPORT_SOURCES.find((s) => s.id === selectedSource);

  function handleSuccess(result: ImportResult) {
    setHistory((prev) => [
      { result, importedAt: new Date().toISOString() },
      ...prev.slice(0, 9), // keep last 10
    ]);
    // An import changes nearly every derived view (trends, budgets, reports, holdings), so refresh everything
    void queryClient.invalidateQueries();
  }

  return (
    <PageLayout
      title="Import"
      description="Upload bank statements and portfolio reports to import your transactions"
    >
      <div className="flex flex-col gap-6">
        {/* Step 1: Source selector */}
        <Card>
          <CardContent className="p-6">
            <div className="mb-4 flex items-center gap-2">
              <Badge className="flex size-6 items-center justify-center rounded-full">
                1
              </Badge>
              <h2 className="text-sm font-semibold text-stone-800">Select import source</h2>
            </div>
            <ImportSourceSelector
              selected={selectedSource}
              onSelect={setSelectedSource}
            />
          </CardContent>
        </Card>

        {/* Step 2: File upload — shown when source is selected */}
        {selectedSource && selectedMeta && (
          <Card>
            <CardContent className="p-6">
              <div className="mb-4 flex items-center gap-2">
                <Badge className="flex size-6 items-center justify-center rounded-full">
                  2
                </Badge>
                <h2 className="text-sm font-semibold text-stone-800">
                  Upload{' '}
                  <span className="font-normal text-stone-500">{selectedMeta.label}</span>
                </h2>
              </div>
              <FileUploader
                source={selectedSource}
                accept={selectedMeta.format}
                onSuccess={handleSuccess}
              />
            </CardContent>
          </Card>
        )}

        {/* Import history */}
        {history.length > 0 && (
          <Card>
            <CardContent className="p-6">
              <div className="mb-4 flex items-center gap-2">
                <History className="size-4 text-stone-500" />
                <h2 className="text-sm font-semibold text-stone-800">Recent imports</h2>
              </div>
              <div className="flex flex-col gap-2">
                {history.map((entry, i) => (
                  <ImportHistoryRow key={i} entry={entry} />
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tips */}
        <Alert className="rounded-[1.4rem] border-white/70 bg-white/72 p-5">
          <Info className="mt-0.5" />
          <AlertTitle className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-600">
            Import tips
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-3 flex flex-col gap-2 text-xs leading-6 text-stone-600">
              <li><strong className="font-medium text-stone-800">Yuh:</strong> Export via app Settings → Data Export and use the Activity CSV.</li>
              <li><strong className="font-medium text-stone-800">Revolut:</strong> Open Statements, choose the date range, then export as CSV.</li>
              <li><strong className="font-medium text-stone-800">Swisscard:</strong> Download the statement CSV from the online portal.</li>
              <li><strong className="font-medium text-stone-800">ZKB:</strong> Download the account statement CSV from your ZKB e-banking portal.</li>
              <li><strong className="font-medium text-stone-800">UBS and PostFinance:</strong> Download the account transactions as CSV from e-banking or e-finance. Credit card statements use another format and are not supported.</li>
              <li>Duplicate transactions are detected automatically and skipped.</li>
            </ul>
          </AlertDescription>
        </Alert>
      </div>
    </PageLayout>
  );
}

function ImportHistoryRow({ entry }: { entry: HistoryEntry }) {
  const { result, importedAt } = entry;
  return (
    <div className="flex items-center justify-between rounded-lg border border-stone-100 bg-stone-50 px-4 py-3">
      <div className="flex items-center gap-3">
        <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
        <div>
          <p className="text-sm font-medium text-stone-700">{result.fileName}</p>
          <p className="text-xs text-stone-400">
            {result.source} — {formatDate(importedAt)}
          </p>
          {result.categorization && result.categorization.total > 0 && (
            <p className="mt-0.5 text-xs text-stone-500">
              {result.categorization.categorized} categorised automatically
              {result.categorization.remaining > 0 && (
                <>
                  {' · '}
                  <Link to="/review" className="font-medium text-amber-700 underline underline-offset-2">
                    {result.categorization.remaining} need a category
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-4 text-right">
        <div>
          <p className="text-sm font-semibold text-stone-800">{result.imported}</p>
          <p className="text-[10px] uppercase tracking-wide text-stone-400">imported</p>
        </div>
        {result.duplicates > 0 && (
          <div>
            <p className="text-sm font-semibold text-amber-600">{result.duplicates}</p>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">skipped</p>
          </div>
        )}
      </div>
    </div>
  );
}
