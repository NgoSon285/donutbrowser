import { useState } from 'react';
import { Camera, ClipboardPaste, Clapperboard, Loader2, Plus, ShoppingBag, Sparkles, Wand2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ImageDrop } from '@/components/image-drop';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { splitScript } from '@/lib/script';
import type { Ratio } from '@/lib/types';
import { RatioPicker } from './ratio-picker';
import { MusicPicker } from './music-picker';
import { SUploadSyncPanel, defaultSyncOptions } from '../supload/sync-panel';
import type { ScriptStyle, StoryboardMusic, SUploadCheck, SUploadOptions } from '@/lib/types';

const MAX = 12;
const blank = (n: number) => Array.from({ length: n }, () => '');

export function StoryboardComposer({ onCreated }: { onCreated?: () => void }) {
  const { projectId, run, state } = useSmuse();
  const [title, setTitle] = useState('');
  const [lock, setLock] = useState('');
  const [caption, setCaption] = useState('');
  const [pickedRatio, setRatio] = useState<Ratio | null>(null); // null = follow Settings
  const ratio: Ratio = pickedRatio ?? (state?.settings.defaultVideoRatio || '9:16');
  const [images, setImages] = useState<string[]>([]);
  const [faces, setFaces] = useState<string[]>([]);
  const [useMusic, setUseMusic] = useState(false);
  const [music, setMusic] = useState<StoryboardMusic | null>(null);
  const musicMissing = useMusic && !music;
  const [pickedChain, setChain] = useState<boolean | null>(null);
  const chain = pickedChain ?? state?.settings.defaultChain ?? true;
  const [clips, setClips] = useState<string[]>(blank(6));
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<{ idea: string; n: number; style: ScriptStyle; url: string; page: string } | null>(null);
  const affiliate = ai?.style === 'affiliate', vlog = ai?.style === 'vlog';
  const [writing, setWriting] = useState(false);
  const [affiliateUrl, setAffiliateUrl] = useState<string | null>(null); // kept for posting via SUpload later
  const [sync, setSync] = useState<SUploadOptions | null>(null); // null = don't post via SUpload
  const [syncCheck, setSyncCheck] = useState<SUploadCheck | null>(null);
  const syncOn = !!sync && !!state?.settings.suploadEnabled; // turned off in Settings meanwhile -> ignore
  const syncBlocked = syncOn && !syncCheck?.ok;

  const aiReady = !!ai && ai.n >= 2 && ai.n <= MAX && (ai.style === 'affiliate' ? /^https?:\/\/\S+$/.test(ai.url.trim()) || !!ai.page.trim() : !!ai.idea.trim());

  async function aiWrite() {
    if (!ai || !aiReady) return;
    setWriting(true);
    const r = await run(
      () => api.writeScript({ idea: ai.idea, clips: ai.n, lock, hasImages: images.length > 0, hasFace: faces.length > 0, affiliateUrl: affiliate ? ai.url.trim() : undefined, pageText: affiliate ? ai.page : undefined, style: ai.style }),
      s => s.product
        ? `“${s.product.name}”: ${s.images?.length ?? 0} ảnh sản phẩm, ${s.clips.length} clip. Xem lại rồi bấm Tạo & chạy`
        : `AI đã viết ${s.clips.length} clip, xem lại rồi bấm Tạo & chạy`,
    );
    setWriting(false);
    if (r) {
      setTitle(r.title); setLock(r.lock); setClips(r.clips); setAi(null); setCaption(r.caption ?? '');
      if (affiliate && ai.url.trim()) {
        setAffiliateUrl(ai.url.trim());
        setSync(s => s && !s.affiliateLink ? { ...s, affiliateLink: ai.url.trim() } : s);
      }
      if (r.images?.length) setImages(im => [...new Set([...im, ...r.images!])]);
    }
  }
  const filled = clips.filter(c => c.trim()).length;

  const setClip = (i: number, v: string) => setClips(cs => cs.map((c, j) => (j === i ? v : c)));

  async function submit() {
    setBusy(true);
    const r = await run(
      () => api.createStoryboard({ projectId, title, lock, ratio, images, faces, music: useMusic ? music : null, chain, clips, affiliateUrl, caption, supload: syncOn ? { enabled: true, ...sync! } : null }),
      sb => `Đã tạo kịch bản “${sb.title}” (${sb.clips.length} clip)`,
    );
    setBusy(false);
    if (r) { setTitle(''); setLock(''); setCaption(''); setImages([]); setFaces([]); setUseMusic(false); setMusic(null); setClips(blank(6)); setAffiliateUrl(null); setSync(null); onCreated?.(); }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Input value={title} onChange={e => setTitle(e.target.value)} maxLength={80} placeholder="Tên kịch bản — VD: Review áo polo navy" className="min-w-56 flex-1" aria-label="Tên kịch bản" />
        <RatioPicker value={ratio} onChange={setRatio} allowFree={false} />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="sb-lock">Mô tả khoá</Label>
        <Textarea id="sb-lock" value={lock} onChange={e => setLock(e.target.value)} className="min-h-16"
          placeholder={faces.length
            ? 'Có ảnh khuôn mặt: chỉ mô tả người (giới tính, tuổi, vóc dáng), phong cách, bối cảnh chung. Trang phục ghi trong từng clip nếu muốn đổi. VD: Nam 25 tuổi, dáng cao gầy, phong cách đời thường, ánh sáng tự nhiên.'
            : 'Nhân vật, trang phục, bối cảnh, phong cách — chèn y nguyên vào mọi clip để giữ đồng nhất. VD: Nam trẻ tóc đen ngắn, áo polo navy, quần kaki be, studio nền trắng, ánh sáng mềm.'} />
      </div>

      <div className="grid gap-1.5">
        <Label><span>Ảnh khuôn mặt nhân vật <span className="font-normal text-muted-foreground">· 1–3 ảnh rõ mặt; giữ cố định khuôn mặt, quần áo và ngoại hình đổi theo từng clip</span></span></Label>
        <ImageDrop value={faces} onChange={setFaces} max={3} hint="Ảnh chân dung nhân vật" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ImageDrop value={images} onChange={setImages} hint={faces.length ? 'Ảnh sản phẩm / bối cảnh' : 'Ảnh nhân vật / sản phẩm'} />
        <Label className="cursor-pointer font-normal text-muted-foreground">
          <Checkbox checked={chain} onCheckedChange={v => setChain(v === true)} />
          Nối tiếp — dùng khung cuối clip trước làm tham chiếu
        </Label>
      </div>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label><span>Các clip <span className="font-normal text-muted-foreground">· mỗi clip 10 giây</span></span></Label>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setAi(a => a ?? { idea: title, n: Math.max(clips.length, 2), style: 'free', url: '', page: '' })}><Wand2 /> AI viết</Button>
            <Button variant="ghost" size="sm" onClick={() => setPaste('')}><ClipboardPaste /> Dán cả kịch bản</Button>
          </div>
        </div>
        <ol className="grid gap-2">
          {clips.map((c, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-2 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground">{i + 1}</span>
              <Textarea value={c} onChange={e => setClip(i, e.target.value)} className="min-h-12 flex-1" placeholder={`Cảnh, hành động, lời thoại của clip ${i + 1}`} aria-label={`Clip ${i + 1}`} />
              <Button variant="ghost" size="icon-sm" className="mt-1.5" aria-label={`Bỏ clip ${i + 1}`} disabled={clips.length <= 2} onClick={() => setClips(cs => cs.filter((_, j) => j !== i))}><X /></Button>
            </li>
          ))}
        </ol>
        <Button variant="outline" size="sm" className="w-fit" disabled={clips.length >= MAX} onClick={() => setClips(cs => [...cs, ''])}><Plus /> Thêm clip</Button>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="sb-caption">Nội dung bài đăng <span className="font-normal text-muted-foreground">· AI viết kèm hashtag; dùng khi đăng qua SUpload, trống = tên kịch bản</span></Label>
        <Textarea id="sb-caption" value={caption} onChange={e => setCaption(e.target.value)} maxLength={2000} className="min-h-14" placeholder="VD: Sáng thứ 7 chậm rãi đi chợ, nấu nồi canh chua cho mình 🍲 #vlog #cuocsong #saigon" />
      </div>

      <div className="grid gap-2 border-t pt-3">
        <MusicPicker on={useMusic} onToggle={setUseMusic} value={music} onChange={setMusic} />
      </div>

      {state?.settings.suploadEnabled && <div className="grid gap-2 border-t pt-3">
        <Label className="cursor-pointer font-normal">
          <Checkbox checked={!!sync} onCheckedChange={v => { setSyncCheck(null); setSync(v === true ? defaultSyncOptions(ratio === '9:16', affiliateUrl ?? '') : null); }} />
          Tự đăng qua SUpload khi ghép xong
        </Label>
        {sync && <SUploadSyncPanel value={sync} onChange={setSync} onCheck={setSyncCheck} />}
      </div>}

      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground">{filled} clip ≈ {filled * 10} giây · tự ghép khi xong{useMusic ? ' + nhạc nền' : ''}{syncOn ? ' rồi đăng qua SUpload' : ''}</span>
        <Button variant="brand" className="ml-auto" disabled={busy || filled < 2 || !title.trim() || syncBlocked || musicMissing} title={syncBlocked ? 'Cấu hình SUpload chưa đủ' : musicMissing ? 'Chọn file nhạc nền hoặc bỏ tích Nhạc nền' : undefined} onClick={submit}><Clapperboard /> Tạo & chạy</Button>
      </div>

      <Dialog open={ai !== null} onOpenChange={o => !o && !writing && setAi(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>AI viết kịch bản</DialogTitle>
            <DialogDescription>Mô tả ý tưởng; AI điền tên, mô tả khoá và từng clip. Đổi nhà cung cấp AI trong Cài đặt → AI viết kịch bản.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <ToggleGroup type="single" value={ai?.style ?? 'free'} onValueChange={v => v && setAi(a => a && { ...a, style: v as ScriptStyle })} aria-label="Loại video">
              <ToggleGroupItem value="free"><Sparkles /> Tự do</ToggleGroupItem>
              <ToggleGroupItem value="affiliate"><ShoppingBag /> Video affiliate</ToggleGroupItem>
              <ToggleGroupItem value="vlog"><Camera /> Vlog đời thường</ToggleGroupItem>
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              {affiliate ? 'Chỉ cần link sản phẩm, AI tự lấy ảnh và thông tin để viết video review.'
                : vlog ? 'Kiểu tự quay, chân thực, kể chuyện một ngày/khoảnh khắc của vlogger. Không bán hàng. Thêm ảnh khuôn mặt để giữ cùng một vlogger qua các tập.'
                : 'Viết theo đúng ý tưởng bạn mô tả.'}
            </p>
          </div>
          {affiliate && (
            <Input
              value={ai.url}
              onChange={e => setAi(a => a && { ...a, url: e.target.value })}
              placeholder="https://shopee.vn/… hoặc link rút gọn affiliate"
              aria-label="Link sản phẩm"
              autoFocus
            />
          )}
          {affiliate && (
            <details className="text-sm" open={!!ai.page}>
              <summary className="cursor-pointer text-muted-foreground">Sàn khác Shopee hoặc chưa có key? Dán nội dung trang sản phẩm</summary>
              <Textarea
                value={ai.page}
                onChange={e => setAi(a => a && { ...a, page: e.target.value })}
                className="mt-2 min-h-28 text-xs"
                placeholder="Mở link trong Chrome của bạn, ⌘A rồi ⌘C cả trang sản phẩm, dán vào đây. AI tự lấy tên, giá, mô tả. Ảnh sản phẩm thì kéo thả vào ô ảnh tham chiếu."
                aria-label="Nội dung trang sản phẩm"
              />
            </details>
          )}
          <Textarea
            value={ai?.idea ?? ''}
            onChange={e => setAi(a => a && { ...a, idea: e.target.value })}
            className={affiliate ? 'min-h-20' : 'min-h-40'}
            autoFocus={!affiliate}
            placeholder={affiliate
              ? 'Yêu cầu thêm (không bắt buộc). VD: người review là nữ 25 tuổi, giọng vui, quay ở nhà.'
              : vlog
                ? 'Chủ đề tập vlog. VD: Một ngày thứ 7 của cô gái văn phòng sống một mình ở Sài Gòn: dậy muộn, đi chợ, nấu canh chua, tối ra bờ sông hóng gió.'
                : 'VD: Video bán áo polo nam navy, chất cotton mát, giá 299k, người mẫu nam 25 tuổi đi cà phê với bạn, kết thúc kêu gọi đặt hàng.'}
            aria-label={affiliate ? 'Yêu cầu thêm' : vlog ? 'Chủ đề vlog' : 'Ý tưởng video'}
          />
          <div className="flex items-center gap-2 text-sm">
            <Label htmlFor="ai-n">Số clip</Label>
            <Input id="ai-n" type="number" min={2} max={MAX} value={ai?.n ?? 6} onChange={e => setAi(a => a && { ...a, n: Number(e.target.value) })} className="h-8 w-20 text-right tabular-nums" />
            <span className="text-xs text-muted-foreground">≈ {(ai?.n ?? 0) * 10} giây{lock.trim() ? ' · giữ mô tả khoá đang có' : ''}</span>
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={writing} onClick={() => setAi(null)}>Huỷ</Button>
            <Button disabled={writing || !aiReady} onClick={aiWrite}>
              {writing ? <Loader2 className="animate-spin" /> : <Wand2 />} {writing ? (affiliate ? 'Đang đọc sản phẩm & viết…' : 'Đang viết…') : 'Viết'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={paste !== null} onOpenChange={o => !o && setPaste(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Dán kịch bản</DialogTitle>
            <DialogDescription>Các clip cách nhau bằng một dòng trống, hoặc bắt đầu bằng “Clip 1”, “Clip 2”… (định dạng muse.ai viết).</DialogDescription>
          </DialogHeader>
          <Textarea value={paste ?? ''} onChange={e => setPaste(e.target.value)} className="min-h-72 font-mono text-xs" autoFocus />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPaste(null)}>Huỷ</Button>
            <Button onClick={() => {
              const parts = splitScript(paste ?? '').slice(0, MAX);
              if (parts.length) { setClips(parts.length >= 2 ? parts : [...parts, '']); setPaste(null); }
            }}>Tách thành {splitScript(paste ?? '').slice(0, MAX).length} clip</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
