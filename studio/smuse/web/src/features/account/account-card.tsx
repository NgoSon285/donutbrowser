import { useState } from 'react';
import { KeyRound, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { useSmuse } from '@/hooks/use-smuse';
import { fmtTime } from '@/lib/utils';
import type { Account } from '@/lib/types';
import { CookieDialog } from './cookie-dialog';
import { AccountsDialog } from './accounts-dialog';
import { ACCOUNT_STATUS, StatusDot } from './account-status';

export function AccountCard() {
  const { state } = useSmuse();
  const [cookieFor, setCookieFor] = useState<Account | null>(null);
  const [manage, setManage] = useState(false);
  const accounts = state?.accounts ?? [];

  return (
    <div className="rounded-xl border bg-card p-3">
      {accounts.length <= 1 ? (
        (() => {
          const a = accounts[0];
          const status = a?.status ?? 'unknown';
          return (
            <>
              <div className="flex items-center gap-2 text-sm font-medium"><StatusDot status={status} /> {ACCOUNT_STATUS[status].label}</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {a?.checked ? `Kiểm tra lúc ${fmtTime(a.checked)}` : 'Sẽ kiểm tra khi chạy job đầu tiên'}
                {a?.browserMode === 'donut' && ' · Donut Browser'}
              </p>
              <Button variant={status === 'expired' ? 'default' : 'outline'} size="sm" className="mt-3 w-full" disabled={!a} onClick={() => setCookieFor(a)}>
                <KeyRound /> Cập nhật cookie
              </Button>
            </>
          );
        })()
      ) : (
        <ul className="space-y-1.5">
          {accounts.map(a => (
            <li key={a.id} className="flex items-center gap-2 text-sm">
              <StatusDot status={a.status} />
              <Tooltip content={`${ACCOUNT_STATUS[a.status].label}${a.checked ? ` · ${fmtTime(a.checked)}` : ''}${a.browserMode === 'donut' ? ' · Donut Browser' : ''}`}>
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
              </Tooltip>
              <Button variant={a.status === 'expired' ? 'default' : 'ghost'} size="icon-sm" aria-label={`Cập nhật cookie ${a.name}`} title="Cập nhật cookie" onClick={() => setCookieFor(a)}>
                <KeyRound />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" className="mt-1 w-full text-muted-foreground" onClick={() => setManage(true)}>
        <Users /> {accounts.length > 1 ? `Quản lý ${accounts.length} tài khoản` : 'Thêm tài khoản muse.ai'}
      </Button>
      <CookieDialog open={!!cookieFor} onOpenChange={o => !o && setCookieFor(null)} account={cookieFor} />
      <AccountsDialog open={manage} onOpenChange={setManage} />
    </div>
  );
}
