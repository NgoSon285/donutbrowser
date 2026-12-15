import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import type { SUploadCheck, SUploadOptions } from '@/lib/types';

export const defaultSyncOptions = (vertical: boolean, affiliateLink = ''): SUploadOptions => ({
  message: '', pages: [], videoKind: vertical ? 'reel' : 'video', scheduledAt: '', affiliateLink, aiComment: false,
});

/**
 * Options for "post via SUpload when joined", plus a live check of SUpload's setup.
 * onCheck reports the latest result so the parent can block submit while something is missing.
 */
export function SUploadSyncPanel({ value, onChange, onCheck, perProduct = false }: {
  value: SUploadOptions;
  onChange: (v: SUploadOptions) => void;
  onCheck: (c: SUploadCheck | null) => void;
  /** campaigns: caption, schedule and link come from each product, so only Pages/kind/AI comment are asked */
  perProduct?: boolean;
}) {
  const [check, setCheck] = useState<SUploadCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const set = <K extends keyof SUploadOptions>(k: K, v: SUploadOptions[K]) => onChange({ ...value, [k]: v });

  async function runCheck() {
    setChecking(true);
    onCheck(null);
    const r = await api.suploadCheck(value).catch(e => ({ ok: false, url: '', pages: [], errors: [(e as Error).message], warnings: [] }));
    setChecking(false);
    setCheck(r);
    onCheck(r);
    // first check: preselect SUpload's default page
    if (!value.pages.length && r.pages.some(p => p.default)) onChange({ ...value, pages: r.pages.filter(p => p.default).map(p => p.id) });
  }

  // re-check whenever an option that changes what can be posted changes
  const key = `${value.pages.join(',')}|${!!value.affiliateLink.trim()}|${value.aiComment}`;
  useEffect(() => { runCheck(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string, on: boolean) => set('pages', on ? [...value.pages, id] : value.pages.filter(x => x !== id));

  return (
    <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
      <div className={`flex items-start gap-2 text-sm ${checking ? 'text-muted-foreground' : check?.ok ? 'text-success' : 'text-destructive'}`}>
        {checking ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" /> : check?.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
        <div className="min-w-0 flex-1">
          {checking ? 'Đang kiểm tra cấu hình SUpload…' : check?.ok ? `SUpload sẵn sàng (${check.url})` : 'Chưa đăng qua SUpload được:'}
          {!checking && !!check?.errors.length && <ul className="mt-1 list-disc pl-4">{check.errors.map(e => <li key={e}>{e}</li>)}</ul>}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Kiểm tra lại" title="Kiểm tra lại" disabled={checking} onClick={runCheck}><RefreshCw /></Button>
      </div>
      {!checking && !!check?.warnings.length && (
        <ul className="grid gap-1 text-xs text-warning">
          {check.warnings.map(w => <li key={w} className="flex gap-1.5"><TriangleAlert className="mt-px size-3.5 shrink-0" />{w}</li>)}
        </ul>
      )}

      {!!check?.pages.length && (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {check.pages.map(p => (
              <Label key={p.id} className="cursor-pointer font-normal" title={[...p.errors, ...p.warnings].join('\n') || undefined}>
                <Checkbox checked={value.pages.includes(p.id)} onCheckedChange={v => toggle(p.id, v === true)} />
                {p.name}
                <span className="text-xs text-muted-foreground">{p.kind === 'api' ? 'Graph API' : 'trình duyệt'}{p.default ? ' · mặc định' : ''}</span>
                {!!p.errors.length && <CircleAlert className="size-3.5 text-destructive" />}
              </Label>
            ))}
          </div>
          {!perProduct && <Textarea value={value.message} onChange={e => set('message', e.target.value)} className="min-h-16" placeholder="Nội dung bài (để trống = nội dung bài đăng ở trên, hoặc tên kịch bản)" aria-label="Nội dung bài" />}
          <div className="flex flex-wrap items-center gap-3">
            <select value={value.videoKind} onChange={e => set('videoKind', e.target.value as 'video' | 'reel')} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Loại video">
              <option value="reel">Reels</option>
              <option value="video">Video</option>
            </select>
            {!perProduct && <Label className="font-normal text-muted-foreground">
              Hẹn giờ
              <Input type="datetime-local" value={value.scheduledAt} onChange={e => set('scheduledAt', e.target.value)} className="w-52" />
            </Label>}
            <span className="text-xs text-muted-foreground">{perProduct ? 'Nội dung bài do AI viết kèm hashtag cho từng video.' : value.scheduledAt ? '' : 'trống = đăng ngay khi ghép xong'}</span>
          </div>
          {!perProduct && <Input value={value.affiliateLink} onChange={e => set('affiliateLink', e.target.value)} placeholder="Link affiliate để SUpload bình luận dưới bài (không bắt buộc)" aria-label="Link affiliate" />}
          <Label className="cursor-pointer font-normal">
            <Checkbox checked={value.aiComment} onCheckedChange={v => set('aiComment', v === true)} />
            Bình luận đầu tiên bằng AI của SUpload
          </Label>
        </>
      )}
    </div>
  );
}
