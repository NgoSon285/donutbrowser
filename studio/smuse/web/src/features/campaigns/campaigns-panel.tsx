import { useState } from 'react';
import { Camera, CheckCircle2, ChevronDown, CircleDashed, Loader2, Megaphone, Music, Pause, Pencil, Play, Plus, ShoppingBag, Trash2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip } from '@/components/ui/tooltip';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ImageDrop } from '@/components/image-drop';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/empty-state';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { campaignHome, rootProjectId, type Campaign, type CampaignInput, type CampaignItem, type CampaignKind, type Job, type Ratio, type Storyboard, type StoryboardMusic, type SUploadCheck, type SUploadOptions } from '@/lib/types';
import { cn } from '@/lib/utils';
import { RatioPicker } from '../composer/ratio-picker';
import { MusicPicker } from '../composer/music-picker';
import { SUploadSyncPanel, defaultSyncOptions } from '../supload/sync-panel';

const SORTS: Record<number, string> = { 1: 'Liên quan', 2: 'Bán chạy', 3: 'Giá cao → thấp', 4: 'Giá thấp → cao', 5: 'Hoa hồng cao' };
const STATUS: Record<Campaign['status'], { label: string; variant: 'outline' | 'info' | 'success' | 'warning' | 'destructive' }> = {
  draft: { label: 'Chưa chạy', variant: 'outline' },
  running: { label: 'Đang chạy', variant: 'info' },
  stopped: { label: 'Đã dừng', variant: 'warning' },
  done: { label: 'Xong', variant: 'success' },
  error: { label: 'Lỗi', variant: 'destructive' },
};
const vnd = (v = 0) => `${Math.round(v).toLocaleString('vi-VN')} ₫`;

/** " 7h–23h, mỗi 1 giờ" for the campaign summary ('' = post right away, all day). */
function postRules(su: NonNullable<Campaign['supload']>) {
  const m = su.spacingMin ?? 0, from = su.hourFrom ?? 0, to = su.hourTo ?? 24;
  const hours = from > 0 || to < 24 ? ` ${from}h–${to}h` : '';
  const every = m ? ` mỗi ${m >= 60 && m % 60 === 0 ? `${m / 60} giờ` : `${m} phút`}` : '';
  return hours && every ? `${hours},${every}` : hours + every;
}

/** Video stage of a created item, from its storyboard and clip jobs. */
function videoStage(sb: Storyboard | undefined, jobs: Job[]) {
  if (!sb) return '';
  if (sb.final) return sb.supload?.status === 'sent' ? 'Đã ghép · đã gửi SUpload' : 'Đã ghép video';
  const clips = jobs.filter(j => j.storyboardId === sb.id);
  const done = clips.filter(j => j.status === 'done').length;
  if (clips.some(j => j.status === 'failed')) return `Clip lỗi (${done}/${sb.clips.length})`;
  return `Đang tạo video ${done}/${sb.clips.length}`;
}

/** Hands-off campaigns: affiliate (offers -> one project per product -> AI review) or vlog (topics -> one project per episode -> AI vlog) -> video. */
export function CampaignsPanel() {
  const { state, run, projectId, setProjectId } = useSmuse();
  const [dialog, setDialog] = useState<{ editing: Campaign | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const projects = state?.projects ?? [];
  const home = rootProjectId(projects, projectId); // inside a product project: its parent's campaigns
  const campaigns = (state?.campaigns ?? []).filter(c => campaignHome(projects, c) === home).sort((a, b) => b.created - a.created);
  const [ask, setAsk] = useState<{ error: string; go: () => Promise<unknown> } | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [musicFor, setMusicFor] = useState<Campaign | null>(null);

  /** Start only after a short link works for this affiliate ID; otherwise ask first (links fall back to an_redir). */
  const guard = async (affiliateId: string, subId: string, link: string | undefined, go: () => Promise<unknown>) => {
    if (!affiliateId) { await go(); return; } // no ID: plain product links, nothing to shorten
    const r = await run(() => api.checkShortLink(affiliateId, subId, link));
    if (r?.ok) await go();
    else if (r) setAsk({ error: r.error || 'lỗi không rõ', go });
  };
  const start = async (c: Campaign) => {
    setChecking(c.id);
    await guard(c.affiliateId, c.subId, c.items.find(i => i.status !== 'created')?.link,
      () => run(() => api.startCampaign(c.id), 'Đã bắt đầu chiến dịch'));
    setChecking(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch">
        <p className="text-sm text-muted-foreground">
          Chiến dịch tự chạy: <b className="font-medium text-foreground">Affiliate</b> lấy sản phẩm có hoa hồng và làm video review;
          {' '}<b className="font-medium text-foreground">Vlog</b> nghĩ chủ đề từng tập và làm vlog đời thường với cùng một vlogger. Mỗi video một dự án con nằm trong dự án này.
        </p>
        <Button onClick={() => setDialog({ editing: null })}><Plus /> Chiến dịch mới</Button>
      </div>

      {!campaigns.length ? (
        <EmptyState icon={Megaphone} title="Chưa có chiến dịch">Tạo chiến dịch, bấm Bắt đầu, phần còn lại tự chạy.</EmptyState>
      ) : campaigns.map(c => {
        const created = c.items.filter(i => i.status === 'created').length;
        const errors = c.items.filter(i => i.status === 'error').length;
        const st = c.daily && c.status === 'done' ? { label: `Chờ đợt sau (${c.daily.at}h)`, variant: 'info' as const } : STATUS[c.status];
        const vlog = c.kind === 'vlog';
        return (
          <section key={c.id} className="rounded-xl border bg-card">
            <div className="flex flex-wrap items-center gap-3 p-4">
              <button className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left max-sm:basis-full" onClick={() => setOpen(o => (o === c.id ? null : c.id))}>
                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open !== c.id && '-rotate-90')} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 truncate font-medium">
                    {vlog ? <Camera className="size-4 shrink-0 text-muted-foreground" /> : <ShoppingBag className="size-4 shrink-0 text-muted-foreground" />}
                    <span className="truncate">{c.name}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {vlog
                      ? <>Vlog{c.theme ? ` “${c.theme.length > 60 ? c.theme.slice(0, 60) + '…' : c.theme}”` : ''} · {c.maxProducts} tập · {c.clips} clip {c.ratio}{c.faces?.length ? ' · khoá khuôn mặt' : ''}</>
                      : <>“{c.keyword || 'tất cả'}” · {SORTS[c.sortType]} · {c.maxProducts} sản phẩm{c.minCommission ? ` · HH ≥ ${c.minCommission}%` : ''} · {c.clips} clip {c.ratio}
                        {c.affiliateId ? ` · Affiliate ${c.affiliateId}` : ' · chưa có Affiliate ID'}</>}
                    {c.daily ? ` · mỗi ngày +${c.daily.perDay} lúc ${c.daily.at}h` : ''}{c.music ? ' · nhạc nền' : ''}{c.supload ? ` · tự đăng SUpload${postRules(c.supload)}` : ''}
                  </div>
                </div>
              </button>
              <Badge variant={st.variant}>{c.status === 'running' && <Loader2 className="animate-spin" />}{st.label}</Badge>
              <span className="text-xs text-muted-foreground tabular-nums">{created}/{c.items.length || c.maxProducts} kịch bản{errors ? ` · ${errors} lỗi` : ''}</span>
              {c.status === 'running'
                ? <Button size="sm" variant="outline" onClick={() => run(() => api.stopCampaign(c.id), `Sẽ dừng sau ${vlog ? 'tập' : 'sản phẩm'} đang viết`)}><Pause /> Dừng</Button>
                : c.status !== 'done' || errors
                  ? <Button size="sm" disabled={checking === c.id} onClick={() => start(c)}>{checking === c.id ? <Loader2 className="animate-spin" /> : <Play />} {c.status === 'draft' ? 'Bắt đầu' : 'Tiếp tục'}</Button>
                  : null}
              <Tooltip content={c.music ? `Nhạc nền: ${c.music.name}` : 'Thêm nhạc nền'}>
                <Button size="icon-sm" variant="ghost" aria-label="Nhạc nền chiến dịch" className={cn(c.music && 'text-primary')} onClick={() => setMusicFor(c)}><Music /></Button>
              </Tooltip>
              {c.status !== 'running' && (
                <Tooltip content="Sửa chiến dịch">
                  <Button size="icon-sm" variant="ghost" aria-label="Sửa chiến dịch" onClick={() => setDialog({ editing: c })}><Pencil /></Button>
                </Tooltip>
              )}
              {c.status !== 'running' && (
                <Tooltip content="Xoá chiến dịch (giữ các dự án và video đã tạo)">
                  <Button size="icon-sm" variant="ghost" aria-label="Xoá chiến dịch" onClick={() => run(() => api.deleteCampaign(c.id), 'Đã xoá chiến dịch')}><Trash2 /></Button>
                </Tooltip>
              )}
            </div>
            {c.error && <p className="px-4 pb-3 text-sm text-destructive">{c.error}</p>}
            {open === c.id && (
              <ul className="divide-y border-t">
                {!c.items.length && <li className="px-4 py-3 text-sm text-muted-foreground">{c.status === 'running' ? (vlog ? 'AI đang nghĩ chủ đề các tập…' : 'Đang lấy danh sách sản phẩm…') : (vlog ? 'Chưa có chủ đề.' : 'Chưa lấy sản phẩm.')}</li>}
                {c.items.map((it, i) => <ItemRow key={it.itemId} it={it} episode={vlog ? i + 1 : 0} onOpen={() => it.projectId && setProjectId(it.projectId)}
                  stage={videoStage(state?.storyboards.find(s => s.id === it.storyboardId), state?.jobs ?? [])} />)}
              </ul>
            )}
          </section>
        );
      })}

      {dialog && <CampaignDialog key={dialog.editing?.id ?? 'new'} editing={dialog.editing} projectId={home} guard={guard} onClose={() => setDialog(null)} />}
      {musicFor && <CampaignMusicDialog c={musicFor} onClose={() => setMusicFor(null)} />}
      <Dialog open={!!ask} onOpenChange={o => !o && setAsk(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Không tạo được link rút gọn</DialogTitle>
            <DialogDescription>addlivetag báo: {ask?.error}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Nếu vẫn chạy, video sẽ dùng link dài <code>s.shopee.vn/an_redir…</code> (vẫn tính hoa hồng cho Affiliate ID này).
            Thường do cookie affiliate trên addlivetag.com hết hạn: dán cookie mới rồi bấm Bắt đầu lại.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsk(null)}>Huỷ</Button>
            <Button onClick={() => { const go = ask?.go; setAsk(null); go?.(); }}><Play /> Vẫn bắt đầu</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** episode: vlog episode number (0 = affiliate product row) */
function ItemRow({ it, stage, episode, onOpen }: { it: CampaignItem; stage: string; episode: number; onOpen: () => void }) {
  const Icon = { pending: CircleDashed, writing: Loader2, created: CheckCircle2, error: XCircle }[it.status];
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Icon className={cn('size-4 shrink-0', it.status === 'writing' && 'animate-spin', it.status === 'created' && 'text-success', it.status === 'error' && 'text-destructive', it.status === 'pending' && 'text-muted-foreground')} />
      {!!episode && <span className="grid size-10 shrink-0 place-items-center rounded-md bg-muted text-xs font-medium text-muted-foreground tabular-nums">Tập {episode}</span>}
      {it.image && <img src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-10 shrink-0 rounded-md object-cover" />}
      <div className="min-w-0 flex-1">
        {it.link
          ? <a href={it.affLink || it.link} target="_blank" rel="noreferrer" className="line-clamp-1 text-sm hover:underline" title={it.name}>{it.name}</a>
          : <div className="line-clamp-1 text-sm" title={it.name}>{it.name}</div>}
        <div className="text-xs text-muted-foreground">
          {[
            !episode && `${vnd(it.price)} · HH ${((it.commissionRate ?? 0) * 100).toFixed(1)}% · đã bán ${(it.sales ?? 0).toLocaleString('vi-VN')}`,
            episode && it.status === 'pending' && 'Chờ viết',
            it.status === 'writing' && 'AI đang viết kịch bản…',
            stage,
          ].filter(Boolean).join(' · ')}
        </div>
        {it.error && <div className="line-clamp-2 text-xs text-destructive">{it.error}</div>}
      </div>
      {it.projectId && <Button size="sm" variant="ghost" onClick={onOpen}>Mở dự án</Button>}
    </li>
  );
}

/** Change a saved campaign's music: applies to its videos that are not joined yet. */
function CampaignMusicDialog({ c, onClose }: { c: Campaign; onClose: () => void }) {
  const { run } = useSmuse();
  const [on, setOn] = useState(!!c.music);
  const [music, setMusic] = useState<StoryboardMusic | null>(c.music ?? null);
  const save = async () => {
    const r = await run(() => api.setCampaignMusic(c.id, on ? music : null),
      r => `Đã lưu nhạc nền · áp dụng cho ${r.updated} video chưa ghép`);
    if (r) onClose();
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nhạc nền · {c.name}</DialogTitle>
          <DialogDescription>Áp dụng cho sản phẩm sắp làm và các video chưa ghép xong. Video đã ghép giữ nguyên.</DialogDescription>
        </DialogHeader>
        <MusicPicker on={on} onToggle={setOn} value={music} onChange={setMusic} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Huỷ</Button>
          <Button disabled={on && !music} onClick={save}>Lưu</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Guard = (affiliateId: string, subId: string, link: string | undefined, go: () => Promise<unknown>) => Promise<void>;

/** New campaign, or edit `editing` (not running). Mounted only while open, so state starts from the campaign. */
function CampaignDialog({ projectId, guard, onClose, editing }: { projectId: string; guard: Guard; onClose: () => void; editing: Campaign | null }) {
  const { state, run } = useSmuse();
  const s = state?.settings;
  const e = editing;
  const [kind, setKind] = useState<CampaignKind>(e?.kind ?? 'affiliate');
  const vlog = kind === 'vlog';
  const [f, setF] = useState<Omit<CampaignInput, 'supload' | 'ratio' | 'projectId' | 'music' | 'kind' | 'topics' | 'faces' | 'images'>>(() => e
    ? { name: e.name, keyword: e.keyword, sortType: e.sortType, maxProducts: e.maxProducts, minCommission: e.minCommission, clips: e.clips, chain: e.chain, note: e.note, affiliateId: e.affiliateId, subId: e.subId, theme: e.theme ?? '', lock: e.lock ?? '' }
    : { name: '', keyword: '', sortType: 2, maxProducts: 5, minCommission: 0, clips: 4, chain: true, note: '', affiliateId: s?.affiliateId ?? '', subId: s?.affiliateSubId ?? '', theme: '', lock: '' });
  const [topics, setTopics] = useState(e?.topics?.join('\n') ?? '');
  const [faces, setFaces] = useState<string[]>(e?.faces ?? []);
  const [images, setImages] = useState<string[]>(e?.images ?? []);
  const topicList = topics.split('\n').map(t => t.trim()).filter(Boolean);
  const [ratio, setRatio] = useState<Ratio | null>(e?.ratio ?? null);
  const [sync, setSync] = useState<SUploadOptions | null>(e?.supload && s?.suploadEnabled
    ? { ...defaultSyncOptions(e.ratio === '9:16'), pages: e.supload.pages, videoKind: e.supload.videoKind, aiComment: e.supload.aiComment } : null);
  const [syncCheck, setSyncCheck] = useState<SUploadCheck | null>(null);
  const [useMusic, setUseMusic] = useState(!!e?.music);
  const [music, setMusic] = useState<StoryboardMusic | null>(e?.music ?? null);
  const [spacing, setSpacing] = useState(e?.supload?.spacingMin ?? 60); // minutes between two SUpload posts
  const [hours, setHours] = useState({ from: e?.supload?.hourFrom ?? 7, to: e?.supload?.hourTo ?? 23 }); // posting window
  const [daily, setDaily] = useState<{ perDay: number; at: number } | null>(e?.daily ?? null);
  const dailyOk = !daily || (Number.isInteger(daily.perDay) && daily.perDay >= 1 && daily.perDay <= 20 && Number.isInteger(daily.at) && daily.at >= 0 && daily.at <= 23);
  const hoursOk = Number.isInteger(hours.from) && Number.isInteger(hours.to) && hours.from >= 0 && hours.to <= 24 && hours.from < hours.to;
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));
  const r: Ratio = ratio ?? (s?.defaultVideoRatio || '9:16');
  const affOk = /^(\d{5,20})?$/.test(f.affiliateId) && /^([A-Za-z0-9_]{1,40}(-[A-Za-z0-9_]{1,40}){0,4})?$/.test(f.subId);
  const sourceOk = vlog ? !!f.theme?.trim() || topicList.length > 0 : affOk;
  const valid = !!f.name.trim() && f.maxProducts >= 1 && f.maxProducts <= (daily ? 5000 : 50) && dailyOk && f.clips >= 2 && f.clips <= 12 && sourceOk && (!sync || !!syncCheck?.ok) && (!useMusic || !!music) && (!sync || (Number.isInteger(spacing) && spacing >= 0 && spacing <= 1440 && hoursOk));

  async function submit(start: boolean) {
    setBusy(true);
    const input: CampaignInput = {
      ...f, kind, projectId: e?.projectId ?? projectId, ratio: r, music: useMusic ? music : null, daily,
      supload: sync && { pages: sync.pages, videoKind: sync.videoKind, aiComment: sync.aiComment, spacingMin: spacing, hourFrom: hours.from, hourTo: hours.to },
      ...(vlog ? { topics: topicList.slice(0, 50), faces, images } : {}),
    };
    const c = e
      ? await run(async () => { const u = await api.updateCampaign(e.id, input); return start ? api.startCampaign(u.id) : u; }, start ? 'Đã lưu và chạy tiếp' : 'Đã lưu thay đổi · áp dụng cho các video chưa tạo')
      : await run(() => api.createCampaign(input, start), start ? 'Đã bắt đầu chiến dịch' : 'Đã lưu chiến dịch');
    setBusy(false);
    if (c) onClose();
  }

  const num = (k: 'maxProducts' | 'minCommission' | 'clips', min: number, max: number) => (
    <Input type="number" min={min} max={max} value={f[k]} onChange={e => set(k, Number(e.target.value))} className="h-8 w-20 text-right tabular-nums" />
  );

  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{e ? `Sửa chiến dịch · ${e.name}` : 'Chiến dịch mới'}</DialogTitle>
          <DialogDescription>
            {vlog
              ? <>Bắt đầu là tự chạy: dùng các chủ đề bạn nhập, thiếu thì AI tự nghĩ thêm (không trùng tập đã làm trong dự án này) → mỗi tập một dự án mới
                → AI viết kịch bản vlog với cùng một vlogger → tạo video{sync ? ' → đăng qua SUpload' : ''}. Mỗi tập tốn {f.clips} lượt tạo video trên muse.ai.</>
              : <>Bắt đầu là tự chạy: lấy danh sách sản phẩm có hoa hồng → mỗi sản phẩm một dự án mới (không trùng sản phẩm đã làm) → lấy thông tin sản phẩm
                → AI viết kịch bản review → tạo video{sync ? ' → đăng qua SUpload' : ''}. Mỗi sản phẩm tốn {f.clips} lượt tạo video trên muse.ai.</>}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {e && <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Thay đổi áp dụng cho các video chưa tạo; video đã tạo giữ nguyên. Tăng số {vlog ? 'tập' : 'sản phẩm'} để chiến dịch đã xong chạy tiếp.</p>}
          <ToggleGroup type="single" value={kind} disabled={!!e} onValueChange={v => v && setKind(v as CampaignKind)} aria-label="Loại chiến dịch">
            <ToggleGroupItem value="affiliate"><ShoppingBag /> Video affiliate</ToggleGroupItem>
            <ToggleGroupItem value="vlog"><Camera /> Vlog đời thường</ToggleGroupItem>
          </ToggleGroup>
          <Input value={f.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder={vlog ? 'Tên chiến dịch — vd: Vlog một mình ở Sài Gòn' : 'Tên chiến dịch — vd: Tai nghe tháng 11'} aria-label="Tên chiến dịch" />
          {vlog ? <>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-theme">Kênh vlog</Label>
              <Textarea id="cp-theme" value={f.theme} onChange={e => set('theme', e.target.value)} maxLength={1000} className="min-h-16"
                placeholder="Vlog về gì, của ai — vd: Cô gái văn phòng 26 tuổi sống một mình ở Sài Gòn, thích nấu ăn và đi cà phê cuối tuần. Tông ấm, nhẹ nhàng, chữa lành." />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-topics">Chủ đề từng tập <span className="font-normal text-muted-foreground">· mỗi dòng một tập, không bắt buộc; thiếu thì AI tự nghĩ theo kênh</span></Label>
              <Textarea id="cp-topics" value={topics} onChange={e => setTopics(e.target.value)} className="min-h-20"
                placeholder={'Một buổi sáng thứ 7 đi chợ và nấu canh chua\nDọn lại phòng trọ sau một tuần bận rộn\nTối thứ 6 đi cà phê một mình'} />
              <div className="flex items-center gap-2 text-sm">
                <Label className="font-normal">Số tập {num('maxProducts', 1, 50)}</Label>
                {topicList.length > f.maxProducts && <Button size="sm" variant="ghost" onClick={() => set('maxProducts', Math.min(50, topicList.length))}>Lấy đủ {Math.min(50, topicList.length)} chủ đề</Button>}
                <span className="text-xs text-muted-foreground">{topicList.length ? `${Math.min(topicList.length, f.maxProducts)} tập theo danh sách` : 'AI nghĩ tất cả'}{f.maxProducts > topicList.length && topicList.length ? `, AI nghĩ thêm ${f.maxProducts - topicList.length}` : ''}</span>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-lock">Vlogger <span className="font-normal text-muted-foreground">· giống nhau ở mọi tập; trống thì lấy theo tập đầu tiên AI viết</span></Label>
              <Textarea id="cp-lock" value={f.lock} onChange={e => set('lock', e.target.value)} maxLength={2000} className="min-h-14"
                placeholder="vd: Nữ, tóc dài ngang vai, phong cách giản dị; quay bằng điện thoại, ánh sáng tự nhiên, tông ấm." />
              <div className="flex flex-wrap gap-3">
                <ImageDrop value={faces} onChange={setFaces} max={3} hint="Ảnh khuôn mặt vlogger (1–3)" />
                <ImageDrop value={images} onChange={setImages} max={6} hint="Ảnh bối cảnh / đồ vật (nhà, thú cưng…)" />
              </div>
            </div>
          </> : <div className="grid gap-1.5">
            <Label>Nguồn sản phẩm</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input value={f.keyword} onChange={e => set('keyword', e.target.value)} placeholder="Từ khoá (trống = tất cả)" className="min-w-48 flex-1" aria-label="Từ khoá" />
              <select value={f.sortType} onChange={e => set('sortType', Number(e.target.value))} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Sắp xếp">
                {Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <Label className="font-normal">Số sản phẩm {num('maxProducts', 1, 50)}</Label>
              <Label className="font-normal">Hoa hồng tối thiểu {num('minCommission', 0, 100)} %</Label>
            </div>
          </div>}
          <div className="grid gap-1.5">
            <Label>Video</Label>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <Label className="font-normal">Số clip {num('clips', 2, 12)}</Label>
              <RatioPicker value={r} onChange={setRatio} allowFree={false} />
              <Label className="cursor-pointer font-normal"><Checkbox checked={f.chain} onCheckedChange={v => set('chain', v === true)} /> Nối tiếp</Label>
            </div>
            <Textarea value={f.note} onChange={e => set('note', e.target.value)} className="min-h-16" placeholder={vlog ? 'Yêu cầu chung cho AI (không bắt buộc), vd: giọng kể nhỏ nhẹ, có cảnh đồ ăn cận, kết mỗi tập bằng một câu chúc ngủ ngon.' : 'Yêu cầu chung cho AI (không bắt buộc), vd: người review là nữ 25 tuổi, giọng vui, quay ở nhà.'} aria-label="Yêu cầu cho AI" />
          </div>
          <MusicPicker on={useMusic} onToggle={setUseMusic} value={music} onChange={setMusic} />
          <div className="grid gap-1.5">
            <Label className="cursor-pointer font-normal">
              <Checkbox checked={!!daily} onCheckedChange={v => setDaily(v === true ? { perDay: Math.min(f.maxProducts, 20) || 1, at: 8 } : null)} />
              Tự chạy mỗi ngày
            </Label>
            {daily && (
              <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
                <Label className="font-normal">Thêm
                  <Input type="number" min={1} max={20} value={daily.perDay} aria-invalid={!dailyOk} onChange={ev => setDaily(d => d && { ...d, perDay: Number(ev.target.value) })} className="h-8 w-16 text-right tabular-nums" aria-label="Số video mỗi ngày" />
                  {vlog ? 'tập' : 'sản phẩm'} mới mỗi ngày, từ
                  <Input type="number" min={0} max={23} value={daily.at} aria-invalid={!dailyOk} onChange={ev => setDaily(d => d && { ...d, at: Number(ev.target.value) })} className="h-8 w-16 text-right tabular-nums" aria-label="Giờ chạy mỗi ngày" />
                  giờ
                </Label>
                <span className="text-xs text-muted-foreground">
                  Đợt đầu làm {f.maxProducts} {vlog ? 'tập' : 'sản phẩm'} khi bấm Bắt đầu; các ngày sau app tự thêm {vlog ? 'tập mới (AI nghĩ chủ đề không trùng)' : 'sản phẩm mới chưa làm'}. Cần để app chạy. Bấm Dừng để ngưng hẳn.
                </span>
              </div>
            )}
          </div>
          {!vlog && <div className="grid gap-1.5">
            <Label>Link affiliate</Label>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Label className="font-normal">Affiliate ID
                <Input value={f.affiliateId} inputMode="numeric" placeholder="vd 17381880250" aria-invalid={!/^(\d{5,20})?$/.test(f.affiliateId)} onChange={e => set('affiliateId', e.target.value.trim())} className="h-8 w-40" />
              </Label>
              <Label className="font-normal">Sub ID
                <Input value={f.subId} placeholder="vd smuse-thang11" aria-invalid={!/^([A-Za-z0-9_]{1,40}(-[A-Za-z0-9_]{1,40}){0,4})?$/.test(f.subId)} onChange={e => set('subId', e.target.value.trim())} className="h-8 w-40" />
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">Mỗi sản phẩm nhận link s.shopee.vn/an_redir với ID này; trống thì dùng link sản phẩm gốc.</p>
          </div>}
          {s?.suploadEnabled && (
            <div className="grid gap-2">
              <Label className="cursor-pointer font-normal">
                <Checkbox checked={!!sync} onCheckedChange={v => { setSyncCheck(null); setSync(v === true ? defaultSyncOptions(r === '9:16') : null); }} />
                Tự đăng qua SUpload khi mỗi video ghép xong{vlog ? '' : ' (bình luận link affiliate dưới bài)'}
              </Label>
              {sync && <SUploadSyncPanel value={sync} onChange={setSync} onCheck={setSyncCheck} perProduct />}
              {sync && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label className="font-normal">Đăng cách nhau
                    <Input type="number" min={0} max={1440} step={15} value={spacing} onChange={e => setSpacing(Number(e.target.value))} className="h-8 w-24 text-right tabular-nums" aria-label="Số phút giữa 2 bài" />
                    phút
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    {spacing > 0 ? 'Video ghép xong được hẹn giờ đăng sau bài trước, để Page không bị đăng dồn một lúc.' : '0 = đăng ngay khi mỗi video ghép xong.'}
                  </span>
                </div>
              )}
              {sync && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label className="font-normal">Chỉ đăng từ
                    <Input type="number" min={0} max={23} value={hours.from} aria-invalid={!hoursOk} onChange={ev => setHours(h => ({ ...h, from: Number(ev.target.value) }))} className="h-8 w-16 text-right tabular-nums" aria-label="Giờ bắt đầu đăng" />
                    giờ đến
                    <Input type="number" min={1} max={24} value={hours.to} aria-invalid={!hoursOk} onChange={ev => setHours(h => ({ ...h, to: Number(ev.target.value) }))} className="h-8 w-16 text-right tabular-nums" aria-label="Giờ kết thúc đăng" />
                    giờ
                  </Label>
                  <span className="text-xs text-muted-foreground">{hoursOk ? (hours.from === 0 && hours.to === 24 ? 'Đăng cả ngày.' : 'Video xong ngoài khung giờ được hẹn sang đầu khung giờ kế tiếp.') : 'Giờ bắt đầu phải nhỏ hơn giờ kết thúc.'}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Huỷ</Button>
          <Button variant="outline" disabled={busy || !valid} onClick={() => submit(false)}>{e ? 'Lưu' : 'Lưu, chưa chạy'}</Button>
          <Button disabled={busy || !valid} onClick={async () => { setBusy(true); await guard(vlog ? '' : f.affiliateId, f.subId, undefined, () => submit(true)); setBusy(false); }}>{busy ? <Loader2 className="animate-spin" /> : <Play />} {e ? (e.status === 'draft' ? 'Lưu & bắt đầu' : 'Lưu & chạy tiếp') : 'Bắt đầu'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
