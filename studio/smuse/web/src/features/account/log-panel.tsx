import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useSmuse } from '@/hooks/use-smuse';
import { cn } from '@/lib/utils';

/** Floating live log: collapsed pill shows the last line, expands to a scrolling console. */
export function LogPanel() {
  const { logs, state } = useSmuse();
  const [open, setOpen] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [logs, open]);

  const last = logs.at(-1) ?? 'Chưa có log';

  return (
    <div className={cn('fixed right-4 bottom-4 z-40 w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-popover shadow-2xl transition-all', !open && 'w-auto max-w-[min(560px,calc(100vw-2rem))]')}>
      <button className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className={cn('size-1.5 shrink-0 rounded-full', state?.working ? 'animate-pulse bg-primary' : 'bg-muted-foreground/50')} />
        <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
        {/* phones: collapsed = a small pill, so it doesn't cover the content */}
        <span className={cn('truncate font-mono text-muted-foreground', !open && 'max-sm:hidden')}>{open ? 'Nhật ký' : last}</span>
        <ChevronDown className={cn('ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform', !open && 'rotate-180 max-sm:hidden')} />
      </button>
      {open && (
        <div className="border-t">
          <ScrollArea className="h-64" viewportRef={viewport}>
            <pre className="px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{logs.join('\n')}</pre>
          </ScrollArea>
          <div className="flex justify-end border-t px-2 py-1.5">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Thu gọn</Button>
          </div>
        </div>
      )}
    </div>
  );
}
