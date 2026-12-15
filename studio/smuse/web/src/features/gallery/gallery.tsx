import { useMemo, useState } from 'react';
import { Download, FolderOpen, Image as ImageIcon, Play, RotateCcw, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyState } from '@/components/empty-state';
import { useMediaViewer } from '@/components/media-viewer';
import { useProjectData, useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { cn, fileUrl, fmtTime, isVideo } from '@/lib/utils';
import { SendToSUploadDialog, type SendTarget } from '../supload/send-dialog';

type Filter = 'all' | 'image' | 'video';

export function Gallery() {
  const { jobs, storyboards } = useProjectData();
  const { run, state } = useSmuse();
  const view = useMediaViewer();
  const [filter, setFilter] = useState<Filter>('all');
  const [sending, setSending] = useState<SendTarget | null>(null);

  const items = useMemo(() => {
    const fromJobs = jobs.flatMap(j => j.files.map(f => ({ path: f, caption: j.label || j.prompt, jobId: j.id as string | null, ratio: j.ratio, at: j.finished ?? j.created, title: '', affiliateUrl: null as string | null | undefined })));
    const joined = storyboards.filter(s => s.final).map(s => ({ path: s.final!, caption: `${s.title} — video đã ghép (${s.clips.length} clip)`, jobId: null, ratio: s.ratio, at: s.finalAt ?? s.created, title: s.caption || s.title, affiliateUrl: s.affiliateUrl }));
    const noMusic = storyboards.filter(s => s.finalNoMusic).map(s => ({ path: s.finalNoMusic!, caption: `${s.title} — bản không nhạc`, jobId: null, ratio: s.ratio, at: (s.finalAt ?? s.created) - 1, title: s.caption || s.title, affiliateUrl: s.affiliateUrl }));
    return [...joined, ...noMusic, ...fromJobs]
      .sort((a, b) => b.at - a.at)
      .filter(i => filter === 'all' || (filter === 'video') === isVideo(i.path));
  }, [jobs, storyboards, filter]);

  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup type="single" value={filter} onValueChange={v => v && setFilter(v as Filter)} aria-label="Lọc kết quả">
        <ToggleGroupItem value="all">Tất cả</ToggleGroupItem>
        <ToggleGroupItem value="image">Ảnh</ToggleGroupItem>
        <ToggleGroupItem value="video">Video</ToggleGroupItem>
      </ToggleGroup>

      {!items.length ? (
        <EmptyState icon={ImageIcon} title="Chưa có kết quả">Tạo ảnh hoặc video ở khung phía trên. Kết quả sẽ hiện ở đây ngay khi muse.ai trả về.</EmptyState>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] items-start gap-3 max-sm:grid-cols-2 max-sm:gap-2">
          {items.map(it => {
            const video = isVideo(it.path);
            const tall = it.ratio === '9:16';
            return (
              <figure key={it.path} className="group relative overflow-hidden rounded-xl border bg-muted">
                <button className={cn('block w-full cursor-zoom-in bg-black', tall ? 'aspect-[9/16]' : it.ratio === '16:9' ? 'aspect-video' : 'aspect-square')}
                  onClick={() => view({ path: it.path, caption: it.caption })} aria-label={`Xem: ${it.caption}`}>
                  {video
                    ? <video src={fileUrl(it.path) + '#t=0.5'} muted preload="metadata" className="size-full object-cover" />
                    : <img src={fileUrl(it.path)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />}
                  {video && <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-black/60 text-white backdrop-blur"><Play className="size-3.5 fill-current" /></span>}
                </button>
                <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-3 pt-10 text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <p className="line-clamp-2 text-xs">{it.caption}</p>
                  <div className="pointer-events-auto flex items-center gap-1">
                    <span className="mr-auto text-[11px] text-white/70">{fmtTime(it.at)}</span>
                    <Tooltip content="Mở trong Finder"><Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => run(() => api.reveal(it.path))}><FolderOpen /></Button></Tooltip>
                    <Tooltip content="Tải về"><Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/20 hover:text-white" asChild><a href={fileUrl(it.path)} download><Download /></a></Button></Tooltip>
                    {video && state?.settings.suploadEnabled && <Tooltip content="Đăng qua SUpload"><Button size="icon-sm" variant="ghost" aria-label="Đăng qua SUpload" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setSending({ path: it.path, message: it.title, affiliateUrl: it.affiliateUrl, vertical: tall })}><Send /></Button></Tooltip>}
                    {it.jobId && <Tooltip content="Tạo lại với prompt này"><Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => run(() => api.retryJob(it.jobId!), 'Đã thêm lại vào hàng đợi')}><RotateCcw /></Button></Tooltip>}
                  </div>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
      <SendToSUploadDialog target={sending} onClose={() => setSending(null)} />
    </div>
  );
}
