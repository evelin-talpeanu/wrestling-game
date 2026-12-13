import { Download, RotateCcw, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, weekOfDay } from '@/engine/calendar';
import { useGameStore } from '@/store/gameStore';

type Status = { kind: 'ok' | 'error'; text: string } | null;

export function SavePage() {
  const day = useGameStore((s) => s.currentDay);
  const week = weekOfDay(day);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const resetSave = useGameStore((s) => s.resetSave);
  const fileInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>(null);

  function handleExport() {
    const blob = new Blob([exportSave()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wrestling-save-week-${week}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ kind: 'ok', text: 'Save exported.' });
  }

  async function handleImport(file: File) {
    try {
      importSave(await file.text());
      setStatus({ kind: 'ok', text: `Loaded "${file.name}".` });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Could not load the file.' });
    }
  }

  function handleReset() {
    if (!window.confirm('Delete the current save and start a new game? This cannot be undone.')) return;
    resetSave();
    setStatus({ kind: 'ok', text: 'Started a new game.' });
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Save Data</h1>
        <p className="text-sm text-muted-foreground">
          The game saves automatically in this browser. Current date: {formatDate(day)}.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Export / Import</CardTitle>
          <CardDescription>Keep a backup or move your save to another browser as a .json file.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExport}>
            <Download /> Export JSON
          </Button>
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload /> Import JSON
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleImport(file);
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reset Save</CardTitle>
          <CardDescription>Deletes the saved game and starts again from Week 1 with the original roster.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={handleReset}>
            <RotateCcw /> Reset Save
          </Button>
        </CardContent>
      </Card>

      {status && (
        <p className={status.kind === 'ok' ? 'text-sm text-emerald-400' : 'text-sm text-red-400'}>{status.text}</p>
      )}
    </div>
  );
}
