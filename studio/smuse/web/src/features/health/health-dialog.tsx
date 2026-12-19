import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, CircleX, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { fmtTime } from '@/lib/utils';
import type { HealthItem, HealthReport } from '@/lib/types';

const ICON = {
  ok: <CircleCheck className="size-4 text-success" />,
  warn: <CircleAlert className="size-4 text-warning" />,
  error: <CircleX className="size-4 text-destructive" />,
} satisfies Record<HealthItem['level'], React.ReactNode>;

const SUMMARY = { ok: 'Mọi thứ sẵn sàng', warn: 'Chạy được, có vài điểm cần chú ý', error: 'Có lỗi cần sửa trước khi chạy' } as const;

export function HealthDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = () => {
    setBusy(true);
    setError(null);
    api.health().then(setReport, e => setError((e as Error).message)).finally(() => setBusy(false));
  };
  useEffect(() => { if (open) check(); }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Kiểm tra hệ thống</DialogTitle>
          <DialogDescription>
            {report ? `${SUMMARY[report.level]} · lúc ${fmtTime(report.at)}` : 'Tài khoản muse.ai, Donut, ffmpeg, AI và SUpload.'}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!report && busy && <div className="grid h-32 place-items-center"><Loader2 className="animate-spin text-muted-foreground" /></div>}
        {report && (
          <ul className="divide-y">
            {report.items.map(i => (
              <li key={i.id} className="flex gap-3 py-2.5">
                <span className="mt-0.5">{ICON[i.level]}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{i.label}</div>
                  <div className="text-xs break-words text-muted-foreground">{i.detail}</div>
                  {i.fix && i.level !== 'ok' && <div className="mt-0.5 text-xs">→ {i.fix}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <Button variant="outline" size="sm" disabled={busy} onClick={check}><RefreshCw className={busy ? 'animate-spin' : ''} /> Kiểm tra lại</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
