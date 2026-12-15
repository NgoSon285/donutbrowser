import { useState } from 'react';
import { Clapperboard, Download, FolderOpen, Link2, Loader2, Merge, Play, RotateCcw, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tooltip } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import { useMediaViewer } from '@/components/media-viewer';
import { clipJobs, useProjectData, useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import type { Storyboard } from '@/lib/types';
import { cn, fileUrl, fmtTime } from '@/lib/utils';
import { SendToSUploadDialog, type SendTarget } from '../supload/send-dialog';

export function StoryboardList({ onCreate }: { onCreate: () => void }) {
  const { storyboards } = useProjectData();
  const [deleting, setDeleting] = useState<Storyboard | null>(null);
  const { run } = useSmuse();

  if (!storyboards.length) {
    return (
      <EmptyState icon={Clapperboard} title="Chưa có kịch bản">
        Kịch bản cho phép tạo nhiều clip 10 giây nối tiếp với cùng nhân vật, rồi tự ghép thành một video.{' '}
        <button className="cursor-pointer font-medium text-primary hover:underline" onClick={onCreate}>Tạo kịch bản</button>
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {storyboards.map(sb => <StoryboardCard key={sb.id} sb={sb} onDelete={() => setDeleting(sb)} />)}
      <Dialog open={!!deleting} onOpenChange={o => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xoá kịch bản “{deleting?.title}”?</DialogTitle>
            <DialogDescription>Clip chưa chạy sẽ bị huỷ. Clip đã xong và video đã ghép vẫn giữ trong Kết quả.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>Huỷ</Button>
            <Button variant="destructive" onClick={() => { const id = deleting!.id; setDeleting(null); run(() => api.deleteStoryboard(id), 'Đã xoá kịch bản'); }}>Xoá kịch bản</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StoryboardCard({ sb, onDelete }: { sb: Storyboard; onDelete: () => void }) {
  const { state, run } = useSmuse();
  const view = useMediaViewer();
  const [joining, setJoining] = useState(false);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const jobs = clipJobs(sb, state?.jobs ?? []);
  const done = jobs.filter(j => j?.status === 'done').length;
  const running = jobs.some(j => j?.status === 'running' || j?.status === 'pending');
  const aspect = sb.ratio === '16:9' ? 'aspect-video' : sb.ratio === '1:1' ? 'aspect-square' : 'aspect-[9/16]';

  return (
    <article className="rounded-2xl border bg-card p-4 shadow-sm">
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <h3 className="truncate font-semibold">{sb.title}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <Badge variant="outline">{sb.ratio}</Badge>
            <Badge variant="outline">{sb.clips.length} clip · {sb.clips.length * 10}s</Badge>
            {sb.chain && <Badge variant="outline"><Link2 /> nối tiếp</Badge>}
            {sb.source && <Badge variant="info" title="Tạo từ tab Sản phẩm">Auto{sb.source.commissionRate ? ` · HH ${(sb.source.commissionRate * 100).toFixed(1)}%` : ''}</Badge>}
            {sb.music && <Badge variant="outline" title={`${sb.music.name} · ${sb.music.volume}%${sb.music.keepOriginal ? ' · giữ âm gốc' : ''}`}>♪ Nhạc nền</Badge>}
            {!!sb.faces?.length && <Badge variant="outline">Khuôn mặt cố định · {sb.faces.length} ảnh</Badge>}
            {sb.images.length > 0 && <Badge variant="outline">{sb.images.length} ảnh tham chiếu</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {done === sb.clips.length && (
            <Button size="sm" variant="outline" disabled={joining} onClick={async () => { setJoining(true); await run(() => api.concatStoryboard(sb.id), 'Đã ghép lại'); setJoining(false); }}>
              {joining ? <Loader2 className="animate-spin" /> : <Merge />} Ghép lại
            </Button>
          )}
          {sb.supload?.enabled && <SyncBadge sb={sb} />}
          <Tooltip content="Xoá kịch bản"><Button size="icon-sm" variant="ghost" aria-label="Xoá kịch bản" disabled={jobs.some(j => j?.status === 'running')} onClick={onDelete}><Trash2 /></Button></Tooltip>
        </div>
      </header>

      <div className="mt-3 flex items-center gap-3">
        <Progress value={(done / sb.clips.length) * 100} className="flex-1" />
        <span className="text-xs text-muted-foreground tabular-nums">{done}/{sb.clips.length}{running && ' · đang chạy'}</span>
      </div>
      {sb.error && <p className="mt-2 text-xs text-destructive">{sb.error}</p>}

      <div className="mt-4 flex flex-col gap-4 lg:flex-row">
        {sb.final && (
          <div className="flex shrink-0 flex-col gap-2 lg:w-56">
            <div className={cn('overflow-hidden rounded-xl bg-black ring-2 ring-primary/40', aspect)}>
              <video src={fileUrl(sb.final)} controls preload="metadata" className="size-full object-contain" />
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span className="mr-auto">Video đã ghép · {fmtTime(sb.finalAt)}</span>
              <Tooltip content="Mở trong Finder"><Button size="icon-sm" variant="ghost" onClick={() => run(() => api.reveal(sb.final!))}><FolderOpen /></Button></Tooltip>
              <Tooltip content="Tải về"><Button size="icon-sm" variant="ghost" asChild><a href={fileUrl(sb.final)} download><Download /></a></Button></Tooltip>
              {state?.settings.suploadEnabled && <Tooltip content="Đăng qua SUpload"><Button size="icon-sm" variant="ghost" aria-label="Đăng qua SUpload" onClick={() => setSending({ path: sb.final!, message: sb.caption || sb.title, affiliateUrl: sb.affiliateUrl, vertical: sb.ratio === '9:16' })}><Send /></Button></Tooltip>}
            </div>
            {sb.finalNoMusic && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="mr-auto">Bản không nhạc</span>
                <Tooltip content="Xem"><Button size="icon-sm" variant="ghost" aria-label="Xem bản không nhạc" onClick={() => view({ path: sb.finalNoMusic!, caption: `${sb.title} (không nhạc)` })}><Play /></Button></Tooltip>
                <Tooltip content="Mở trong Finder"><Button size="icon-sm" variant="ghost" onClick={() => run(() => api.reveal(sb.finalNoMusic!))}><FolderOpen /></Button></Tooltip>
                <Tooltip content="Tải về"><Button size="icon-sm" variant="ghost" asChild><a href={fileUrl(sb.finalNoMusic)} download><Download /></a></Button></Tooltip>
                {state?.settings.suploadEnabled && <Tooltip content="Đăng bản không nhạc qua SUpload"><Button size="icon-sm" variant="ghost" onClick={() => setSending({ path: sb.finalNoMusic!, message: sb.caption || sb.title, affiliateUrl: sb.affiliateUrl, vertical: sb.ratio === '9:16' })}><Send /></Button></Tooltip>}
              </div>
            )}
            <SendToSUploadDialog target={sending} onClose={() => setSending(null)} />
          </div>
        )}
        <ol className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(104px,1fr))] content-start gap-2">
          {sb.clips.map((text, i) => {
            const j = jobs[i];
            const video = j?.status === 'done' ? j.files.find(f => f.endsWith('.mp4')) : undefined;
            return (
              <li key={i} className="overflow-hidden rounded-lg border bg-muted/40">
                <button className={cn('relative grid w-full place-items-center bg-black/80 text-white', aspect, video ? 'cursor-zoom-in' : 'cursor-default')}
                  onClick={() => video && view({ path: video, caption: `Clip ${i + 1}: ${text}` })} title={text}>
                  {video
                    ? <video src={fileUrl(video) + '#t=0.5'} muted preload="metadata" className="size-full object-cover" />
                    : <span className={cn('px-2 text-center text-[11px] text-white/70', j?.status === 'running' && 'animate-pulse')}>{j?.status === 'running' ? 'Đang tạo…' : j?.status === 'failed' ? 'Lỗi' : j?.status === 'cancelled' ? 'Đã huỷ' : 'Chờ'}</span>}
                  <span className="absolute top-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-medium">{i + 1}</span>
                </button>
                <div className="flex items-center justify-between gap-1 p-1.5">
                  {j ? <StatusBadge status={j.status} /> : <span />}
                  {j && (j.status === 'done' || j.status === 'failed' || j.status === 'cancelled') && (
                    <Tooltip content="Tạo lại clip này"><Button size="icon-sm" variant="ghost" className="size-6" aria-label={`Tạo lại clip ${i + 1}`} onClick={() => run(() => api.retryJob(j.id), `Đang tạo lại clip ${i + 1}`)}><RotateCcw className="size-3.5" /></Button></Tooltip>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </article>
  );
}

/** Auto-post via SUpload status, with a resend button when it failed. */
function SyncBadge({ sb }: { sb: Storyboard }) {
  const { run } = useSmuse();
  const st = sb.supload!;
  const label = {
    waiting: 'Chờ ghép xong để đăng SUpload',
    sending: 'Đang gửi sang SUpload…',
    sent: `Đã gửi SUpload${st.count ? ` (${st.count} bài)` : ''}${(st.postAt || st.scheduledAt) ? `, hẹn ${(st.postAt || st.scheduledAt).replace('T', ' ')}` : ''}`,
    error: `Gửi SUpload lỗi: ${st.error ?? ''}`,
  }[st.status];
  return (
    <Tooltip content={label}>
      <span className="flex items-center gap-1">
        <Badge variant={st.status === 'error' ? 'destructive' : st.status === 'sent' ? 'success' : 'outline'} className="gap-1">
          {st.status === 'sending' ? <Loader2 className="animate-spin" /> : <Send />}
          {st.status === 'sent' ? 'Đã gửi SUpload' : st.status === 'error' ? 'SUpload lỗi' : st.status === 'sending' ? 'Đang gửi' : 'SUpload'}
        </Badge>
        {st.status === 'error' && sb.final && (
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => run(() => api.suploadRetry(sb.id), 'Đã gửi lại sang SUpload')}>Gửi lại</Button>
        )}
      </span>
    </Tooltip>
  );
}
