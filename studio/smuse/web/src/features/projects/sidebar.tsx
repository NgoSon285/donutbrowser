import { useState } from 'react';
import { Moon, Settings as SettingsIcon, Stethoscope, Sun } from 'lucide-react';
import { SettingsDialog } from '../settings/settings-dialog';
import { HealthDialog } from '../health/health-dialog';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useSmuse } from '@/hooks/use-smuse';
import { useTheme } from '@/hooks/use-theme';
import { EMBED } from '@/lib/embed';
import { cn } from '@/lib/utils';
import { AccountCard } from '../account/account-card';
import { ProjectList } from './project-list';

export function Sidebar({ renaming, setRenaming, className }: { renaming: string | null; setRenaming: (id: string | null) => void; className?: string }) {
  const { connected, state } = useSmuse();
  const { dark, toggle, canToggle } = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);

  return (
    <aside className={cn('flex h-full flex-col gap-4 border-r bg-sidebar p-3', className)}>
      <div className="flex items-center gap-2.5 px-1 pt-1">
        {!EMBED.embedded && ( // inside Donut its page already names the app: no second logo
          <div className="grid size-8 place-items-center rounded-lg bg-brand shadow-sm shadow-primary/30">
            <svg viewBox="0 0 32 32" className="size-5" aria-hidden><path d="M8 22V10l8 8 8-8v12" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          {!EMBED.embedded && <div className="font-semibold tracking-tight">SMUSE <span className="text-brand">Studio</span></div>}
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className={cn('size-1.5 rounded-full', connected ? 'bg-success' : 'bg-destructive')} />
            {connected ? (state?.working ? 'Đang chạy hàng đợi' : 'Sẵn sàng') : 'Mất kết nối server'}
          </div>
        </div>
        {canToggle && (
          <Tooltip content={dark ? 'Giao diện sáng' : 'Giao diện tối'}>
            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label="Đổi giao diện">{dark ? <Sun /> : <Moon />}</Button>
          </Tooltip>
        )}
        <Tooltip content="Kiểm tra hệ thống">
          <Button variant="ghost" size="icon-sm" onClick={() => setHealthOpen(true)} aria-label="Kiểm tra hệ thống"><Stethoscope /></Button>
        </Tooltip>
        <Tooltip content="Cài đặt">
          <Button variant="ghost" size="icon-sm" onClick={() => setSettingsOpen(true)} aria-label="Cài đặt"><SettingsIcon /></Button>
        </Tooltip>
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <HealthDialog open={healthOpen} onOpenChange={setHealthOpen} />

      <ScrollArea className="min-h-0 flex-1">
        <ProjectList renaming={renaming} setRenaming={setRenaming} />
      </ScrollArea>

      <AccountCard />
    </aside>
  );
}
