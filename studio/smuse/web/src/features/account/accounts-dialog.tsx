import { useEffect, useState } from 'react';
import { KeyRound, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { DEFAULT_ACCOUNT_ID, type Account, type BrowserMode, type DonutStatus } from '@/lib/types';
import { CookieDialog } from './cookie-dialog';
import { ACCOUNT_STATUS, StatusDot } from './account-status';

type Draft = { name: string; browserMode: BrowserMode; donutProfileId: string };
const blank: Draft = { name: '', browserMode: 'local', donutProfileId: '' };
const selectCls = 'h-8 rounded-md border bg-background px-2 text-sm';

/** Name + browser + Donut profile, shared by the "edit" rows and the "add" form. */
function AccountFields({ draft, set, donut, takenBy }: { draft: Draft; set: (d: Draft) => void; donut: DonutStatus | null; takenBy: (profileId: string) => string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input value={draft.name} maxLength={40} placeholder="Tên tài khoản" onChange={e => set({ ...draft, name: e.target.value })} className="h-8 w-40" aria-label="Tên tài khoản" />
      <select value={draft.browserMode} onChange={e => set({ ...draft, browserMode: e.target.value as BrowserMode })} className={selectCls} aria-label="Trình duyệt">
        <option value="local">Chrome trên máy</option>
        <option value="donut">Donut Browser</option>
      </select>
      {draft.browserMode === 'donut' && (
        <select value={draft.donutProfileId} onChange={e => set({ ...draft, donutProfileId: e.target.value })} className={`${selectCls} w-48`} aria-label="Profile Donut" aria-invalid={!draft.donutProfileId}>
          <option value="">Chọn profile Donut…</option>
          {draft.donutProfileId && !donut?.profiles.some(p => p.id === draft.donutProfileId) && <option value={draft.donutProfileId}>{draft.donutProfileId}</option>}
          {donut?.profiles.map(p => {
            const by = takenBy(p.id);
            return <option key={p.id} value={p.id} disabled={!!by}>{p.name}{by ? ` (đã dùng: ${by})` : p.running ? ' (đang mở)' : ''}</option>;
          })}
        </select>
      )}
    </div>
  );
}

function AccountRow({ account, donut, takenBy }: { account: Account; donut: DonutStatus | null; takenBy: (profileId: string, self: string) => string | null }) {
  const { run } = useSmuse();
  const pick = (a: Account): Draft => ({ name: a.name, browserMode: a.browserMode, donutProfileId: a.donutProfileId });
  const [draft, setDraft] = useState<Draft>(pick(account));
  const [busy, setBusy] = useState(false);
  const [cookies, setCookies] = useState(false);
  useEffect(() => setDraft(pick(account)), [account.name, account.browserMode, account.donutProfileId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = draft.name !== account.name || draft.browserMode !== account.browserMode || draft.donutProfileId !== account.donutProfileId;
  const isMain = account.id === DEFAULT_ACCOUNT_ID;

  async function act<T>(fn: () => Promise<T>, ok: string) {
    setBusy(true);
    await run(fn, ok);
    setBusy(false);
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <StatusDot status={account.status} /> {ACCOUNT_STATUS[account.status].short}{isMain && ' · tài khoản chính'}
      </div>
      <AccountFields draft={draft} set={setDraft} donut={donut} takenBy={id => takenBy(id, account.id)} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!dirty || busy || !draft.name.trim() || (draft.browserMode === 'donut' && !draft.donutProfileId)} onClick={() => act(() => api.updateAccount(account.id, draft), 'Đã lưu tài khoản')}>
          {busy && <Loader2 className="animate-spin" />} Lưu
        </Button>
        <Button variant="outline" size="sm" onClick={() => setCookies(true)}><KeyRound /> Cookie</Button>
        {!isMain && (
          <Button variant="ghost" size="sm" className="ml-auto text-destructive" disabled={busy}
            onClick={() => confirm(`Xoá tài khoản "${account.name}"? Dự án của nó chuyển về tài khoản chính, cookie và thư mục Chrome của nó bị xoá.`) && act(() => api.deleteAccount(account.id), 'Đã xoá tài khoản')}>
            <Trash2 /> Xoá
          </Button>
        )}
      </div>
      <CookieDialog open={cookies} onOpenChange={setCookies} account={account} />
    </li>
  );
}

export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { state, run } = useSmuse();
  const [donut, setDonut] = useState<DonutStatus | null>(null);
  const [loadingDonut, setLoadingDonut] = useState(false);
  const [draft, setDraft] = useState<Draft>(blank);
  const [adding, setAdding] = useState(false);
  const accounts = state?.accounts ?? [];
  const usesDonut = accounts.some(a => a.browserMode === 'donut') || draft.browserMode === 'donut';

  const loadDonut = () => {
    setLoadingDonut(true);
    api.donut().then(setDonut).catch(() => {}).finally(() => setLoadingDonut(false));
  };
  useEffect(() => { if (open) { loadDonut(); setDraft(blank); } }, [open]);

  const takenBy = (profileId: string, self: string | null) => accounts.find(a => a.id !== self && a.browserMode === 'donut' && a.donutProfileId === profileId)?.name ?? null;

  async function add() {
    setAdding(true);
    const r = await run(() => api.createAccount(draft), a => `Đã thêm "${a.name}". Dán cookie của tài khoản này để bắt đầu.`);
    setAdding(false);
    if (r) setDraft(blank);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Tài khoản muse.ai</DialogTitle>
          <DialogDescription>
            Mỗi tài khoản có cookie, trình duyệt và hàng đợi riêng, các tài khoản chạy song song. Chọn tài khoản cho từng dự án ở đầu trang dự án;
            dự án con của chiến dịch dùng tài khoản của dự án gốc.
          </DialogDescription>
        </DialogHeader>

        {usesDonut && (
          <div className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1">
              {!donut ? 'Đang kiểm tra Donut…'
                : !donut.hasToken ? 'Chưa có token Donut: Cài đặt → muse.ai → Token API Donut.'
                : donut.error ?? `Donut: ${donut.profiles.length} profile`}
            </span>
            <Button variant="ghost" size="icon-sm" aria-label="Tải lại profile Donut" title="Tải lại profile Donut" disabled={loadingDonut} onClick={loadDonut}>
              <RefreshCw className={loadingDonut ? 'animate-spin' : ''} />
            </Button>
          </div>
        )}

        <ul className="divide-y">
          {accounts.map(a => <AccountRow key={a.id} account={a} donut={donut} takenBy={takenBy} />)}
        </ul>

        <div className="space-y-2 border-t pt-3">
          <div className="text-sm font-medium">Thêm tài khoản</div>
          <AccountFields draft={draft} set={setDraft} donut={donut} takenBy={id => takenBy(id, null)} />
          <Button size="sm" disabled={adding || !draft.name.trim() || (draft.browserMode === 'donut' && !draft.donutProfileId)} onClick={add}>
            {adding ? <Loader2 className="animate-spin" /> : <Plus />} Thêm
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
