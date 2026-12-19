import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Clock, FolderOpen, Loader2, Users, MonitorCog, RotateCcw, Sparkles, Bot, Wand2, RefreshCw, Cloud } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { desktopNotify, useSmuse } from '@/hooks/use-smuse';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import type { AiProvider, CloudStatus, DonutStatus, Settings, SettingsInfo } from '@/lib/types';
import { RatioPicker } from '../composer/ratio-picker';
import { AccountsDialog } from '../account/accounts-dialog';

type NumKey = 'jobTimeoutMin' | 'quietSec' | 'textOnlySec' | 'uploadWaitSec' | 'parallelProjects' | 'clipRetries';
const LIMITS: Record<NumKey, [number, number, string]> = {
  jobTimeoutMin: [3, 60, 'phút'],
  quietSec: [10, 180, 'giây'],
  textOnlySec: [60, 1200, 'giây'],
  uploadWaitSec: [1, 15, 'giây'],
  parallelProjects: [1, 6, 'video'],
  clipRetries: [0, 3, 'lần'],
};

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0 max-sm:min-w-0">{children}</div>
    </div>
  );
}

export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { state, run } = useSmuse();
  const { dark, toggle, canToggle } = useTheme();
  const [draft, setDraft] = useState<Settings | null>(null);
  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [aiKey, setAiKey] = useState('');
  const [models, setModels] = useState<string[] | null>(null); // null = not fetched / failed
  const [loadingModels, setLoadingModels] = useState(false);
  const [shopee, setShopee] = useState<{ addlivetag: boolean } | null>(null);
  const [altKey, setAltKey] = useState('');
  const [cloud, setCloud] = useState<CloudStatus | null>(null);
  const [cloudForm, setCloudForm] = useState({ url: '', key: '' });
  const [cloudBusy, setCloudBusy] = useState(false);
  const [notifyOn, setNotifyOn] = useState(() => desktopNotify.on());
  const [donut, setDonut] = useState<DonutStatus | null>(null);
  const [donutToken, setDonutToken] = useState('');
  const [donutBusy, setDonutBusy] = useState(false);

  // fresh copy each time the dialog opens
  useEffect(() => {
    if (!open) return;
    if (state?.settings) setDraft({ ...state.settings });
    api.settings().then(r => setInfo(r.info)).catch(() => {});
    api.aiProviders().then(setProviders).catch(() => {});
    api.shopeeStatus().then(setShopee).catch(() => {});
    api.cloud().then(c => { setCloud(c); setCloudForm({ url: c.url, key: '' }); }).catch(() => {});
    api.donut().then(setDonut).catch(() => {});
    setAltKey('');
    setAiKey('');
    setDonutToken('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = state?.settings;
  const dirty = useMemo(() => !!draft && !!saved && (Object.keys(draft) as (keyof Settings)[]).some(k => draft[k] !== saved[k]), [draft, saved]);
  const numError = (k: NumKey) => {
    const v = draft?.[k];
    const [min, max] = LIMITS[k];
    return v === undefined || !Number.isInteger(v) || v < min || v > max;
  };
  const badUrl = !!draft?.aiBaseUrl && !/^https?:\/\/\S+$/.test(draft.aiBaseUrl);
  const badDonut = !!draft && !/^https?:\/\/\S+$/.test(draft.donutUrl);
  const invalid = (Object.keys(LIMITS) as NumKey[]).some(numError) || (draft?.threadPrefix.length ?? 0) > 30 || badUrl || (!!draft?.suploadEnabled && !/^https?:\/\/\S+$/.test(draft.suploadUrl)) || badDonut;
  const provider = providers.find(p => p.id === draft?.aiProvider);

  // connect/disconnect or pull: the cloud copy may replace settings and keys, so reload the dialog's copies
  async function cloudAction(fn: () => Promise<CloudStatus>, ok: (c: CloudStatus) => string) {
    setCloudBusy(true);
    const c = await run(fn, ok);
    setCloudBusy(false);
    if (!c) return;
    setCloud(c);
    setCloudForm(f => ({ ...f, key: '' }));
    const fresh = await api.state().catch(() => null);
    if (fresh) setDraft({ ...fresh.settings });
    api.aiProviders().then(setProviders).catch(() => {});
    api.shopeeStatus().then(setShopee).catch(() => {});
  }

  async function donutAction(fn: () => Promise<DonutStatus>, ok?: string) {
    setDonutBusy(true);
    const r = await run(fn, ok);
    setDonutBusy(false);
    if (r) { setDonut(r); setDonutToken(''); }
  }

  async function fetchModels(quiet = false) {
    if (!draft) return;
    setLoadingModels(true);
    try {
      const list = await api.aiModels(draft.aiProvider, draft.aiBaseUrl);
      setModels(list);
      if (!quiet) toast.success(`Lấy được ${list.length} model`);
    } catch (e) {
      setModels(null);
      if (!quiet) toast.error((e as Error).message);
    } finally {
      setLoadingModels(false);
    }
  }

  // refresh the model list whenever the provider (or custom URL) changes and a key exists
  useEffect(() => {
    setModels(null);
    if (open && draft && (provider?.hasKey || (draft.aiProvider === 'custom' && draft.aiBaseUrl && !badUrl))) fetchModels(true);
  }, [open, draft?.aiProvider, draft?.aiBaseUrl, provider?.hasKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveKey(key: string) {
    if (!draft) return;
    const r = await run(() => api.saveAiKey(draft.aiProvider, key), key ? 'Đã lưu API key' : 'Đã xoá API key');
    if (r) { setProviders(r); setAiKey(''); }
  }
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft(d => (d ? { ...d, [k]: v } : d));

  async function save() {
    if (!draft || !saved) return;
    const patch = Object.fromEntries((Object.keys(draft) as (keyof Settings)[]).filter(k => draft[k] !== saved[k]).map(k => [k, draft[k]]));
    setSaving(true);
    const r = await run(() => api.updateSettings(patch), 'Đã lưu cài đặt');
    setSaving(false);
    if (r) onOpenChange(false);
  }

  async function reset() {
    const r = await run(() => api.resetSettings(), 'Đã khôi phục mặc định');
    if (r) setDraft({ ...r });
  }

  const num = (k: NumKey) => (
    <div className="flex items-center gap-2">
      <Input
        type="number"
        inputMode="numeric"
        min={LIMITS[k][0]}
        max={LIMITS[k][1]}
        value={Number.isNaN(draft?.[k]) ? '' : draft?.[k] ?? ''}
        onChange={e => set(k, e.target.value === '' ? NaN : Number(e.target.value))}
        aria-invalid={numError(k)}
        className="h-8 w-20 text-right tabular-nums"
      />
      <span className="w-9 text-xs text-muted-foreground">{LIMITS[k][2]}</span>
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 max-sm:p-0 sm:max-w-2xl">
          <DialogHeader className="border-b px-6 py-4 max-sm:px-4">
            <DialogTitle>Cài đặt</DialogTitle>
            <DialogDescription>Áp dụng cho job chạy tiếp theo.</DialogDescription>
          </DialogHeader>

          {!draft ? (
            <div className="grid h-72 place-items-center"><Loader2 className="animate-spin text-muted-foreground" /></div>
          ) : (
            <Tabs defaultValue="create" orientation="vertical" className="min-w-0 flex-row gap-0 max-sm:flex-col">
              <TabsList className="h-auto w-44 flex-col items-stretch justify-start gap-1 rounded-none border-r bg-transparent p-3 max-sm:w-full max-sm:min-w-0 max-sm:flex-row max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:border-r-0 max-sm:border-b">
                {[
                  ['create', Sparkles, 'Tạo nội dung'],
                  ['muse', Bot, 'muse.ai'],
                  ['ai', Wand2, 'AI viết kịch bản'],
                  ['timing', Clock, 'Thời gian chờ'],
                  ['system', MonitorCog, 'Hệ thống'],
                  ['cloud', Cloud, 'Đồng bộ'],
                ].map(([v, Icon, label]) => {
                  const I = Icon as typeof Sparkles;
                  return (
                    <TabsTrigger key={v as string} value={v as string} className="h-8 flex-none justify-start data-[state=active]:bg-accent data-[state=active]:text-accent-foreground data-[state=active]:shadow-none dark:data-[state=active]:bg-accent">
                      <I /> {label as string}
                    </TabsTrigger>
                  );
                })}
              </TabsList>

              <div className="min-h-80 min-w-0 flex-1 px-6 py-2 max-sm:px-4">
                <TabsContent value="create" className="divide-y">
                  <Row title="Tỉ lệ mặc định cho ảnh"><RatioPicker value={draft.defaultImageRatio} onChange={r => set('defaultImageRatio', r)} /></Row>
                  <Row title="Tỉ lệ mặc định cho video"><RatioPicker value={draft.defaultVideoRatio} onChange={r => set('defaultVideoRatio', r)} /></Row>
                  <Row title="Kịch bản: bật nối tiếp sẵn" hint="Dùng khung cuối clip trước làm ảnh tham chiếu cho clip sau">
                    <Switch checked={draft.defaultChain} onCheckedChange={v => set('defaultChain', v)} />
                  </Row>
                </TabsContent>

                <TabsContent value="muse" className="divide-y">
                  <Row title="Tự đặt tên side chat" hint="Đổi tên side chat của mỗi dự án trên muse.ai theo tên dự án">
                    <Switch checked={draft.autoRenameThread} onCheckedChange={v => set('autoRenameThread', v)} />
                  </Row>
                  <Row title="Tiền tố tên side chat" hint={<>Ví dụ: “{draft.threadPrefix}{state?.projects[1]?.name ?? 'Tên dự án'}”</>}>
                    <Input value={draft.threadPrefix} maxLength={30} disabled={!draft.autoRenameThread} onChange={e => set('threadPrefix', e.target.value)} className="h-8 w-40" />
                  </Row>
                  <Row title="Số video chạy cùng lúc (mỗi tài khoản)" hint="Mỗi tài khoản muse.ai chạy tối đa ngần này job cùng lúc; các tài khoản chạy song song. Tab chính chạy job đầu tiên; chỉ mở thêm tab khi có nhiều job chạy cùng lúc. Kịch bản bật Nối tiếp luôn chạy từng clip một. muse.ai cho tối đa 6 video cùng lúc.">{num('parallelProjects')}</Row>
                  <Row title="Tự chạy lại clip lỗi" hint="Clip của kịch bản bị muse.ai trả lỗi sẽ tự xếp hàng chạy lại, để chiến dịch chạy qua đêm không bị kẹt một video. 0 = không tự chạy lại.">{num('clipRetries')}</Row>
                  <Row title="Ẩn cửa sổ trình duyệt" hint="Chạy Chrome hoặc profile Donut ở chế độ nền (headless). Tắt đi nếu muse.ai báo lỗi đăng nhập hoặc job không chạy.">
                    <Switch checked={draft.headless} onCheckedChange={v => set('headless', v)} />
                  </Row>
                  <Row title="Tài khoản muse.ai" hint="Cookie, trình duyệt (Chrome hoặc profile Donut) và hàng đợi riêng cho mỗi tài khoản">
                    <Button variant="outline" size="sm" onClick={() => setAccountsOpen(true)}><Users /> Quản lý ({state?.accounts.length ?? 1})</Button>
                  </Row>
                  <div className="pt-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Donut Browser</div>
                  <Row title="Địa chỉ API Donut" hint="Donut → Cài đặt → API. Mặc định http://127.0.0.1:10108; đổi địa chỉ thì Lưu rồi bấm Kiểm tra.">
                    <Input value={draft.donutUrl} maxLength={300} aria-invalid={!/^https?:\/\/\S+$/.test(draft.donutUrl)} onChange={e => set('donutUrl', e.target.value.trim())} className="h-8 w-56 font-mono text-xs" />
                  </Row>
                  <Row title="Token API Donut" hint={donut?.hasToken ? '✓ Đã lưu trên máy này (donut-key.txt). Nhập token mới để thay.' : 'Chưa có token. Chỉ lưu trên máy này, không đồng bộ lên cloud.'}>
                    <div className="flex gap-2">
                      <Input type="password" value={donutToken} autoComplete="off" placeholder="Dán token" onChange={e => setDonutToken(e.target.value.trim())} className="h-8 w-44" />
                      <Button variant="outline" size="sm" disabled={!donutToken || donutBusy} onClick={() => donutAction(() => api.saveDonutToken(donutToken), 'Đã lưu token Donut')}>Lưu</Button>
                      {donut?.hasToken && <Button variant="ghost" size="sm" disabled={donutBusy} onClick={() => donutAction(() => api.saveDonutToken(''), 'Đã xoá token Donut')}>Xoá</Button>}
                    </div>
                  </Row>
                  <Row title="Kết nối Donut" hint={!donut ? '…' : donut.error ?? (!donut.hasToken ? 'Lưu token để kiểm tra' : `✓ Kết nối được, ${donut.profiles.length} profile`)}>
                    <Button variant="outline" size="sm" disabled={donutBusy} onClick={() => donutAction(() => api.donut())}>
                      <RefreshCw className={donutBusy ? 'animate-spin' : ''} /> Kiểm tra
                    </Button>
                  </Row>
                </TabsContent>

                <TabsContent value="ai" className="divide-y">
                  <Row title="Nhà cung cấp">
                    <select
                      value={draft.aiProvider}
                      onChange={e => { set('aiProvider', e.target.value); set('aiModel', ''); setAiKey(''); }}
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                      aria-label="Nhà cung cấp AI"
                    >
                      {providers.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </Row>
                  <Row
                    title="Model"
                    hint={<>
                      {provider?.model ? `Để trống = ${provider.model}` : 'Bắt buộc với nhà cung cấp tuỳ chỉnh'}
                      {models && ` · ${models.length} model có sẵn, gõ để lọc`}
                    </>}
                  >
                    <div className="flex gap-2">
                      <Input list="ai-models" value={draft.aiModel} maxLength={100} placeholder={provider?.model || 'tên model'} onChange={e => set('aiModel', e.target.value.trim())} className="h-8 w-56 font-mono text-xs" />
                      <datalist id="ai-models">{models?.map(m => <option key={m} value={m} />)}</datalist>
                      <Button variant="outline" size="icon-sm" aria-label="Lấy danh sách model" title="Lấy danh sách model" disabled={loadingModels} onClick={() => fetchModels()}>
                        <RefreshCw className={loadingModels ? 'animate-spin' : ''} />
                      </Button>
                    </div>
                  </Row>
                  {draft.aiProvider === 'custom' && (
                    <Row title="Base URL" hint="API tương thích OpenAI, ví dụ http://localhost:11434/v1 (Ollama), https://api.groq.com/openai/v1">
                      <Input value={draft.aiBaseUrl} maxLength={300} placeholder="https://…/v1" aria-invalid={badUrl} onChange={e => set('aiBaseUrl', e.target.value.trim())} className="h-8 w-56 font-mono text-xs" />
                    </Row>
                  )}
                  <Row title="API key" hint={provider?.hasKey ? '✓ Đã lưu trên máy này. Nhập key mới để thay.' : 'Chưa có key. Chỉ lưu trên máy này (ai-keys.json).'}>
                    <div className="flex gap-2">
                      <Input type="password" value={aiKey} autoComplete="off" placeholder="Dán API key" onChange={e => setAiKey(e.target.value)} className="h-8 w-44" />
                      <Button variant="outline" size="sm" disabled={!aiKey.trim()} onClick={() => saveKey(aiKey.trim())}>Lưu key</Button>
                      {provider?.hasKey && <Button variant="ghost" size="sm" onClick={() => saveKey('')}>Xoá</Button>}
                    </div>
                  </Row>
                  <Row
                    title="addlivetag (Shopee VN)"
                    hint={<>{shopee?.addlivetag ? '✓ Đã lưu key. ' : ''}Dùng cho video affiliate từ link Shopee. API bên thứ ba, miễn phí cho dùng cá nhân/không thương mại. Lấy key: đăng nhập addlivetag.com → API Key → Tạo Key.</>}
                  >
                    <div className="flex gap-2">
                      <Input type="password" value={altKey} autoComplete="off" placeholder="API key" onChange={e => setAltKey(e.target.value.trim())} className="h-8 w-44" />
                      <Button variant="outline" size="sm" disabled={!altKey} onClick={async () => {
                        const r = await run(() => api.saveAddlivetag(altKey), 'Đã lưu key addlivetag');
                        if (r) { setShopee(r); setAltKey(''); }
                      }}>Lưu</Button>
                      {shopee?.addlivetag && <Button variant="ghost" size="sm" onClick={async () => {
                        const r = await run(() => api.saveAddlivetag(''), 'Đã xoá');
                        if (r) setShopee(r);
                      }}>Xoá</Button>}
                    </div>
                  </Row>
                </TabsContent>

                <TabsContent value="timing" className="divide-y">
                  <Row title="Giới hạn mỗi job" hint="Quá thời gian này job bị đánh lỗi (video thường mất 2–15 phút)">{num('jobTimeoutMin')}</Row>
                  <Row title="Coi là xong sau khi im lặng" hint="Đã có media và chat không thay đổi trong khoảng này">{num('quietSec')}</Row>
                  <Row title="Chờ khi muse.ai chỉ trả lời chữ" hint="Không có media và chat im lặng trong khoảng này thì dừng">{num('textOnlySec')}</Row>
                  <Row title="Chờ upload mỗi ảnh tham chiếu" hint="Tăng lên nếu muse.ai báo thiếu ảnh">{num('uploadWaitSec')}</Row>
                </TabsContent>

                <TabsContent value="cloud" className="divide-y">
                  <div className="py-3 text-sm text-muted-foreground">
                    Lưu cài đặt và API key (AI, addlivetag) lên Supabase để dùng chung giữa các máy. Khi kết nối hoặc mở app, bản trên cloud
                    được ưu tiên; mỗi lần đổi cài đặt/key sẽ tự lưu lên. Cookie muse.ai vẫn chỉ ở máy này.
                  </div>
                  <Row title="Trạng thái" hint={cloud?.error ?? (cloud?.at ? `Lần đồng bộ gần nhất: ${new Date(cloud.at).toLocaleString('vi-VN')}` : undefined)}>
                    <span className={`text-sm ${cloud?.state === 'ok' ? 'text-success' : cloud?.state === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
                      {!cloud ? '…' : !cloud.configured ? 'Chưa kết nối' : cloud.state === 'ok' ? '✓ Đã đồng bộ' : cloud.state === 'error' ? 'Lỗi' : 'Đã cấu hình'}
                    </span>
                  </Row>
                  <Row title="Project URL" hint="Supabase → Project Settings → API (vd https://xxxx.supabase.co)">
                    <Input value={cloudForm.url} placeholder="https://….supabase.co" onChange={e => setCloudForm(f => ({ ...f, url: e.target.value.trim() }))} className="h-8 w-64 font-mono text-xs" />
                  </Row>
                  <Row title="Secret key" hint="Supabase → Project Settings → API Keys → Secret key (sb_secret_…) hoặc service_role. Chỉ lưu trên máy (supabase.json), không gửi lên trình duyệt.">
                    <Input type="password" value={cloudForm.key} autoComplete="off" placeholder={cloud?.configured ? '•••••• (đã lưu)' : 'sb_secret_…'} onChange={e => setCloudForm(f => ({ ...f, key: e.target.value.trim() }))} className="h-8 w-64" />
                  </Row>
                  <div className="flex flex-wrap justify-end gap-2 py-3">
                    {cloud?.configured && <Button variant="ghost" size="sm" disabled={cloudBusy} onClick={() => cloudAction(() => api.connectCloud('', ''), () => 'Đã ngắt Supabase (cài đặt vẫn giữ trên máy)')}>Ngắt kết nối</Button>}
                    {cloud?.configured && <Button variant="outline" size="sm" disabled={cloudBusy} title="Ghi đè bản trên cloud bằng cài đặt + key trên máy này" onClick={() => cloudAction(() => api.pushCloud(), () => 'Đã đẩy cài đặt trên máy lên Supabase')}><Cloud /> Đẩy lên cloud</Button>}
                    {cloud?.configured && <Button variant="outline" size="sm" disabled={cloudBusy} title="Ghi đè cài đặt + key trên máy này bằng bản trên cloud" onClick={() => cloudAction(() => api.pullCloud(), c => c.result === 'pushed' ? 'Cloud chưa có bản nào, đã tải bản trên máy lên' : 'Đã tải cài đặt từ Supabase')}><RefreshCw /> Tải từ cloud</Button>}
                    <Button size="sm" disabled={cloudBusy || !cloudForm.url || !cloudForm.key} onClick={() => cloudAction(() => api.connectCloud(cloudForm.url, cloudForm.key), c => c.result === 'pulled' ? 'Đã kết nối, dùng cài đặt từ Supabase' : 'Đã kết nối, đã lưu cài đặt lên Supabase')}>
                      {cloudBusy && <Loader2 className="animate-spin" />} Kết nối
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="system" className="divide-y">
                  {canToggle && <Row title="Giao diện tối"><Switch checked={dark} onCheckedChange={toggle} /></Row>}
                  <Row title="Thông báo trên máy" hint={desktopNotify.supported()
                    ? 'Báo khi video ghép xong, đã đăng/hẹn đăng, chiến dịch xong hoặc lỗi, cookie hết hạn, kể cả khi đang mở tab khác. Thông báo do trình duyệt hiện, không gửi đi đâu.'
                    : 'Trình duyệt này không hỗ trợ thông báo.'}>
                    <Switch checked={notifyOn} disabled={!desktopNotify.supported()} onCheckedChange={async v => {
                      const r = await desktopNotify.enable(v);
                      setNotifyOn(r);
                      if (v && !r) toast.error('Trình duyệt đã chặn thông báo. Cho phép trong cài đặt trang (biểu tượng ổ khoá) rồi bật lại.');
                    }} />
                  </Row>
                  <div className="space-y-2 py-3">
                    <div className="text-sm font-medium">Thư mục kết quả</div>
                    <div className="flex gap-2">
                      <Input
                        value={draft.outDir}
                        placeholder={info?.defaultOutDir ?? 'Mặc định'}
                        onChange={e => set('outDir', e.target.value.trim())}
                        className="h-8 font-mono text-xs"
                      />
                      <Button variant="outline" size="sm" onClick={async () => { const r = await run(() => api.pickFolder()); if (r?.path) set('outDir', r.path); }}>Chọn…</Button>
                      <Button variant="outline" size="sm" onClick={() => run(() => api.openResultsFolder())}><FolderOpen /> Mở</Button>
                    </div>
                    <div className="text-xs text-muted-foreground">Đường dẫn tuyệt đối hoặc ~/…; để trống để dùng mặc định. Áp dụng cho job mới, file cũ giữ nguyên chỗ.</div>
                  </div>
                  <Row title="Kết nối SUpload" hint="Đăng video lên Facebook Page qua SUpload. Bật/tắt trên Supabase (bảng smuse_config, cột supload_enabled), rồi Đồng bộ → Tải từ cloud.">
                    <span className={`text-sm ${draft.suploadEnabled ? 'text-success' : 'text-muted-foreground'}`}>{draft.suploadEnabled ? 'Đang bật' : 'Đang tắt'}</span>
                  </Row>
                  {draft.suploadEnabled && (
                    <Row title="Địa chỉ SUpload" hint="Mặc định http://127.0.0.1:5050">
                      <Input value={draft.suploadUrl} maxLength={300} aria-invalid={!/^https?:\/\/\S+$/.test(draft.suploadUrl)} onChange={e => set('suploadUrl', e.target.value.trim())} className="h-8 w-56 font-mono text-xs" />
                    </Row>
                  )}
                  <Row title="ffmpeg" hint={<span className="font-mono break-all">{info?.ffmpeg ?? '…'}</span>}><span /></Row>
                  <Row title="Profile Chrome (tài khoản chính)" hint={<span className="font-mono break-all">{info?.profileDir ?? '…'}</span>}><span /></Row>
                  <Row title="Node.js"><span className="font-mono text-xs text-muted-foreground">{info?.node ?? '…'}</span></Row>
                </TabsContent>
              </div>
            </Tabs>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t px-6 py-3 max-sm:px-4">
            <Button variant="ghost" size="sm" onClick={reset}><RotateCcw /> Khôi phục mặc định</Button>
            <span className="ml-auto text-xs text-muted-foreground max-sm:order-first max-sm:basis-full">{invalid ? 'Có giá trị ngoài giới hạn' : dirty ? 'Có thay đổi chưa lưu' : ''}</span>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Đóng</Button>
            <Button onClick={save} disabled={!dirty || invalid || saving}>{saving && <Loader2 className="animate-spin" />} Lưu</Button>
          </div>
        </DialogContent>
      </Dialog>
      <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />
    </>
  );
}
