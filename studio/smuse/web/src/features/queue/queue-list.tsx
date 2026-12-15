import { useMemo, useState } from 'react';
import { Clapperboard, ImageIcon, ListTodo, RotateCcw, Trash2, Video, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import { useProjectData, useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { cn, fmtDuration, fmtTime } from '@/lib/utils';

type Filter = 'all' | 'active' | 'failed';

export function QueueList() {
  const { jobs } = useProjectData();
  const { run, projectId } = useSmuse();
  const [filter, setFilter] = useState<Filter>('all');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const active = jobs.filter(j => j.status === 'pending' || j.status === 'running').length;

  async function cancelAll() {
    if (!confirmCancel) { setConfirmCancel(true); setTimeout(() => setConfirmCancel(false), 4000); return; } // second click confirms
    setConfirmCancel(false);
    await run(() => api.cancelQueue(projectId), r => `Đã huỷ ${r.cancelled} job`);
  }

  const list = useMemo(() => jobs.filter(j =>
    filter === 'all' || (filter === 'active' ? j.status === 'pending' || j.status === 'running' : j.status === 'failed' || j.status === 'cancelled')), [jobs, filter]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup type="single" value={filter} onValueChange={v => v && setFilter(v as Filter)} aria-label="Lọc hàng đợi">
          <ToggleGroupItem value="all">Tất cả</ToggleGroupItem>
          <ToggleGroupItem value="active">Đang chờ / chạy</ToggleGroupItem>
          <ToggleGroupItem value="failed">Lỗi / đã huỷ</ToggleGroupItem>
        </ToggleGroup>
        {active > 0 && (
          <Button size="sm" variant={confirmCancel ? 'destructive' : 'outline'} onClick={cancelAll}>
            <Ban /> {confirmCancel ? `Bấm lần nữa để huỷ ${active} job` : `Huỷ hàng đợi (${active})`}
          </Button>
        )}
      </div>

      {!list.length ? (
        <EmptyState icon={ListTodo} title={filter === 'all' ? 'Hàng đợi trống' : 'Không có job nào'} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {list.map(j => {
            const Icon = j.storyboardId ? Clapperboard : j.kind === 'video' ? Video : ImageIcon;
            return (
              <li key={j.id} className={cn('flex items-start gap-3 px-4 py-3', j.status === 'running' && 'shimmer')}>
                <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted"><Icon className="size-4 text-muted-foreground" /></div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm" title={j.prompt}>{j.label || j.prompt}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <StatusBadge status={j.status} />
                    <span>{j.kind === 'video' ? 'Video' : 'Ảnh'}{j.ratio && ` · ${j.ratio}`}</span>
                    {j.images.length > 0 && <span>· {j.images.length} ảnh tham chiếu</span>}
                    <span>· {fmtTime(j.created)}</span>
                    {j.started && <span>· {fmtDuration(j.started, j.finished)}</span>}
                  </div>
                  {j.error && <p className="mt-1.5 line-clamp-2 text-xs text-destructive">{j.error}</p>}
                </div>
                <div className="flex shrink-0 gap-0.5">
                  {j.status === 'pending' || j.status === 'running' ? (
                    <Tooltip content={j.status === 'running' ? 'Dừng job đang chạy' : 'Huỷ'}><Button size="icon-sm" variant="ghost" aria-label="Huỷ" onClick={() => run(() => api.cancelJob(j.id), 'Đã huỷ job')}><Ban /></Button></Tooltip>
                  ) : (
                    <>
                      <Tooltip content="Chạy lại"><Button size="icon-sm" variant="ghost" aria-label="Chạy lại" onClick={() => run(() => api.retryJob(j.id), 'Đã thêm lại vào hàng đợi')}><RotateCcw /></Button></Tooltip>
                      <Tooltip content="Xoá khỏi danh sách (giữ file)"><Button size="icon-sm" variant="ghost" aria-label="Xoá" onClick={() => run(() => api.deleteJob(j.id))}><Trash2 /></Button></Tooltip>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
