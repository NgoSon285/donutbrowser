import { useRef, useState } from 'react';
import { FileUp, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { checkCookieText } from '@/lib/cookie-check';

import type { Account } from '@/lib/types';

/** account = whose cookies (default: the main account) */
export function CookieDialog({ open, onOpenChange, account }: { open: boolean; onOpenChange: (o: boolean) => void; account?: Pick<Account, 'id' | 'name'> | null }) {
  const { run } = useSmuse();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const check = checkCookieText(text);

  const close = (o: boolean) => {
    if (!o) setText(''); // never keep the session secret around after closing
    onOpenChange(o);
  };

  async function save() {
    if (!check.ok) return;
    setBusy(true);
    const r = await run(() => api.saveCookies(text.trim(), account?.id), x => `Đã lưu ${x.count} cookie — sẽ kiểm tra khi chạy job tiếp theo`);
    setBusy(false);
    if (r) close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Cập nhật cookie muse.ai{account ? ` · ${account.name}` : ''}</DialogTitle>
          <DialogDescription>
            Trên muse.ai (đã đăng nhập) mở Cookie-Editor → Export → <b>JSON</b>, rồi dán vào đây. Cũng nhận chuỗi <code className="text-xs">name=value; …</code>.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={'[\n  { "name": "...", "value": "...", "domain": ".muse.ai", ... }\n]'}
          className="h-56 resize-none font-mono text-xs [field-sizing:fixed]"
          spellCheck={false}
          autoComplete="off"
          autoFocus
          aria-label="Nội dung cookie"
          aria-invalid={!!text.trim() && !check.ok}
        />

        <div className="flex min-h-5 items-center gap-2 text-xs">
          {check.ok ? (
            <span className="text-success">✓ {check.count} cookie · {check.format === 'json' ? 'JSON (Cookie-Editor)' : 'chuỗi header'}</span>
          ) : (
            check.error && <span className="text-destructive">{check.error}</span>
          )}
          <span className="ml-auto flex items-center gap-1 text-muted-foreground"><ShieldCheck className="size-3.5" /> Chỉ lưu trên máy này</span>
        </div>

        <DialogFooter className="max-sm:flex-col sm:justify-between">
          <Button variant="outline" onClick={() => file.current?.click()}><FileUp /> Chọn file…</Button>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => close(false)}>Huỷ</Button>
            <Button onClick={save} disabled={!check.ok || busy}>{busy && <Loader2 className="animate-spin" />} Lưu cookie</Button>
          </div>
        </DialogFooter>

        <input
          ref={file}
          type="file"
          accept=".json,.txt,application/json,text/plain"
          hidden
          onChange={async e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) setText(await f.text());
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
