import { useEffect, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import type { SUploadPage } from '@/lib/types';

export interface SendTarget {
  path: string;
  message?: string;
  affiliateUrl?: string | null;
  vertical?: boolean;
}

/** Post a finished video through SUpload (Facebook Pages): pick Pages, caption, schedule, affiliate first comment. */
export function SendToSUploadDialog({ target, onClose }: { target: SendTarget | null; onClose: () => void }) {
  const { run } = useSmuse();
  const [pages, setPages] = useState<SUploadPage[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [kind, setKind] = useState<'video' | 'reel'>('reel');
  const [when, setWhen] = useState(''); // '' = post now
  const [link, setLink] = useState('');
  const [aiComment, setAiComment] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setMessage(target.message ?? '');
    setLink(target.affiliateUrl ?? '');
    setKind(target.vertical === false ? 'video' : 'reel');
    setWhen('');
    setAiComment(false);
    setPages(null);
    setLoadError('');
    api.suploadPages()
      .then(ps => { setPages(ps); setPicked(ps.filter(p => p.default).map(p => p.id)); })
      .catch(e => setLoadError((e as Error).message));
  }, [target]);

  const toggle = (id: string, on: boolean) => setPicked(ps => (on ? [...ps, id] : ps.filter(x => x !== id)));
  const ready = !!pages?.length && picked.length > 0 && !busy;

  async function send() {
    if (!target || !ready) return;
    setBusy(true);
    const r = await run(
      () => api.suploadPost({ path: target.path, message, pages: picked, videoKind: kind, scheduledAt: when, affiliateLink: link.trim(), aiComment }),
      x => `Đã gửi sang SUpload: ${x.count} bài${x.scheduledAt ? `, hẹn ${x.scheduledAt.replace('T', ' ')}` : ', đăng ngay'}`,
    );
    setBusy(false);
    if (r) onClose();
  }

  return (
    <Dialog open={!!target} onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Đăng qua SUpload</DialogTitle>
          <DialogDescription>Video được chuyển sang SUpload để đăng lên Facebook Page. SUpload cần đang chạy.</DialogDescription>
        </DialogHeader>

        {loadError ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{loadError}</div>
        ) : !pages ? (
          <div className="grid h-24 place-items-center"><Loader2 className="animate-spin text-muted-foreground" /></div>
        ) : !pages.length ? (
          <div className="text-sm text-muted-foreground">SUpload chưa kết nối Page nào. Mở SUpload → Cài đặt → Thêm Page.</div>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>Page</Label>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {pages.map(p => (
                  <Label key={p.id} className="cursor-pointer font-normal">
                    <Checkbox checked={picked.includes(p.id)} onCheckedChange={v => toggle(p.id, v === true)} />
                    {p.name}{p.default && <span className="text-xs text-muted-foreground">(mặc định)</span>}
                  </Label>
                ))}
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="su-msg">Nội dung bài</Label>
              <Textarea id="su-msg" value={message} onChange={e => setMessage(e.target.value)} className="min-h-24" placeholder="Caption, hashtag…" />
            </div>

            <div className="flex flex-wrap items-end gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="su-kind">Loại</Label>
                <select id="su-kind" value={kind} onChange={e => setKind(e.target.value as 'video' | 'reel')} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="reel">Reels</option>
                  <option value="video">Video</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="su-when"><span>Hẹn giờ <span className="font-normal text-muted-foreground">(trống = đăng ngay)</span></span></Label>
                <Input id="su-when" type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} className="w-56" />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="su-link"><span>Link affiliate <span className="font-normal text-muted-foreground">(SUpload bình luận link dưới bài)</span></span></Label>
              <Input id="su-link" value={link} onChange={e => setLink(e.target.value)} placeholder="https://s.shopee.vn/…" />
            </div>
            <Label className="cursor-pointer font-normal">
              <Checkbox checked={aiComment} onCheckedChange={v => setAiComment(v === true)} />
              Bình luận đầu tiên bằng AI của SUpload
            </Label>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Huỷ</Button>
          <Button disabled={!ready} onClick={send}>{busy ? <Loader2 className="animate-spin" /> : <Send />} {busy ? 'Đang gửi…' : when ? 'Hẹn đăng' : 'Đăng ngay'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
