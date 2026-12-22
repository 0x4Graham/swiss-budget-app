import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, File, X, CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from '@/utils/cn';
import { importFile } from '@/api/import';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import type { ImportResult } from '@/types/transaction';

interface FileUploaderProps {
  source: string;
  accept: string; // e.g. ".csv" or ".pdf"
  onSuccess?: (result: ImportResult) => void;
}

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; progress: number; fileName: string }
  | { status: 'success'; result: ImportResult }
  | { status: 'error'; message: string };

export function FileUploader({ source, accept, onSuccess }: FileUploaderProps) {
  const [state, setState] = useState<UploadState>({ status: 'idle' });

  const handleUpload = useCallback(
    async (file: File) => {
      setState({ status: 'uploading', progress: 0, fileName: file.name });

      // Simulate progress ticks while uploading
      const interval = setInterval(() => {
        setState((prev) => {
          if (prev.status !== 'uploading') return prev;
          return {
            ...prev,
            progress: Math.min(prev.progress + 15, 85),
          };
        });
      }, 200);

      try {
        const result = await importFile(source, file);
        clearInterval(interval);
        setState({ status: 'success', result });
        onSuccess?.(result);
      } catch (err: unknown) {
        clearInterval(interval);
        const msg =
          err instanceof Error
            ? err.message
            : 'Upload failed. Please check the file format and try again.';
        setState({ status: 'error', message: msg });
      }
    },
    [source, onSuccess],
  );

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (file) handleUpload(file);
    },
    [handleUpload],
  );

  const acceptByFormat: Record<string, Record<string, string[]>> = {
    '.csv': { 'text/csv': ['.csv'], 'text/plain': ['.csv'], 'application/vnd.ms-excel': ['.csv'] },
    '.pdf': { 'application/pdf': ['.pdf'] },
    '.xlsx': {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
    },
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    // A source may take several formats, e.g. ".csv,.xlsx".
    accept: Object.assign(
      {},
      ...accept
        .toLowerCase()
        .split(',')
        .map((format) => acceptByFormat[format.trim()] ?? acceptByFormat['.csv']),
    ) as Record<string, string[]>,
    maxFiles: 1,
    multiple: false,
    disabled: state.status === 'uploading',
  });

  const reset = () => setState({ status: 'idle' });

  if (state.status === 'success') {
    const { result } = state;
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6">
        <div className="flex items-start gap-4">
          <CheckCircle className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-emerald-800">Import successful</p>
            <p className="mt-0.5 text-xs text-emerald-700">{result.fileName}</p>
            <dl className="mt-3 grid grid-cols-3 gap-3">
              {[
                { label: 'Total rows', value: result.total },
                { label: 'Imported', value: result.imported },
                { label: 'Duplicates', value: result.duplicates },
              ].map(({ label, value }) => (
                <div key={label} className="rounded-lg bg-white px-3 py-2 text-center shadow-sm">
                  <dd className="text-lg font-semibold text-stone-800">{value}</dd>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-stone-500">
                    {label}
                  </dt>
                </div>
              ))}
            </dl>
            {(result.errors?.length ?? 0) > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs text-amber-700 hover:underline">
                  {result.errors!.length} row{result.errors!.length !== 1 ? 's' : ''} had errors
                </summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {result.errors!.slice(0, 10).map((err, i) => (
                    <li key={i} className="text-xs text-stone-500">
                      Line {err.line}: {err.message}
                      {err.value && <span className="text-stone-400"> ({err.value})</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={reset}
            className="text-emerald-600 hover:bg-emerald-100"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6">
        <div className="flex items-start gap-4">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-500" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-red-700">Import failed</p>
            <p className="mt-1 text-xs text-red-600">{state.message}</p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={reset}
            className="text-red-500 hover:bg-red-100"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div
        {...getRootProps()}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-all',
          isDragActive
            ? 'border-sage-400 bg-sage-50'
            : 'border-stone-200 bg-stone-50 hover:border-stone-300 hover:bg-white',
          state.status === 'uploading' && 'cursor-not-allowed opacity-70',
        )}
      >
        <input {...getInputProps()} />

        {state.status === 'uploading' ? (
          <div className="flex flex-col items-center gap-3">
            <File className="size-8 text-stone-400 animate-pulse" />
            <p className="text-sm font-medium text-stone-600">
              Uploading {state.fileName}...
            </p>
            <Progress value={state.progress} className="h-1.5 w-48" />
            <p className="text-xs text-stone-400">{state.progress}%</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-full bg-stone-100">
              <Upload className="size-5 text-stone-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-stone-700">
                {isDragActive ? 'Drop your file here' : 'Drag and drop your file'}
              </p>
              <p className="mt-0.5 text-xs text-stone-400">
                or{' '}
                <span className="text-sage-600 underline underline-offset-2">
                  browse to upload
                </span>
              </p>
            </div>
            <p className="text-xs text-stone-400">Supports {accept.toUpperCase().split(',').join(' or ')} up to 50 MB</p>
          </div>
        )}
      </div>
    </div>
  );
}
