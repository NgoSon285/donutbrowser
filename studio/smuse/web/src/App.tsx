import { useEffect, useState } from 'react';
import { Clapperboard, Images, ListTodo, Megaphone, Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { MediaViewerProvider } from '@/components/media-viewer';
import { SmuseProvider, useProjectData, useSmuse } from '@/hooks/use-smuse';
import { Sidebar } from '@/features/projects/sidebar';
import { ProjectHeader } from '@/features/projects/project-header';
import { Composer, type ComposerMode } from '@/features/composer/composer';
import { Gallery } from '@/features/gallery/gallery';
import { QueueList } from '@/features/queue/queue-list';
import { StoryboardList } from '@/features/storyboards/storyboard-list';
import { LogPanel } from '@/features/account/log-panel';
import { CampaignsPanel } from '@/features/campaigns/campaigns-panel';

type View = 'results' | 'storyboards' | 'queue' | 'campaigns';

function Workspace() {
  const { jobs, storyboards } = useProjectData();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [mode, setMode] = useState<ComposerMode>('image');
  const [view, setView] = useState<View>('results');

  const results = jobs.reduce((n, j) => n + j.files.length, 0) + storyboards.filter(s => s.final).length;
  const active = jobs.filter(j => j.status === 'pending' || j.status === 'running').length;
  const { state, projectId, connected } = useSmuse();
  const [navOpen, setNavOpen] = useState(false); // mobile: project list as a slide-in drawer
  useEffect(() => setNavOpen(false), [projectId]); // picking a project closes it
  const projectName = state?.projects.find(p => p.id === projectId)?.name ?? '';
  const runningCampaigns = state?.campaigns?.filter(c => c.status === 'running').length ?? 0;
  const count = (n: number, hot = false) => n > 0 && (
    <span className={hot ? 'rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground' : 'text-xs text-muted-foreground tabular-nums'}>{n}</span>
  );

  return (
    <div className="grid h-full grid-cols-[264px_1fr] max-md:grid-cols-1 max-md:grid-rows-[auto_1fr]">
      {/* mobile top bar: the sidebar is a drawer there */}
      <div className="flex items-center gap-2 border-b bg-sidebar px-2 py-2 md:hidden">
        <Button variant="ghost" size="icon-sm" aria-label="Mở danh sách dự án" aria-expanded={navOpen} onClick={() => setNavOpen(true)}><Menu /></Button>
        <span className={cn('size-1.5 shrink-0 rounded-full', connected ? (state?.working ? 'animate-pulse bg-primary' : 'bg-success') : 'bg-destructive')} />
        <span className="truncate text-sm font-medium">{projectName}</span>
      </div>
      {navOpen && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} aria-hidden />}
      <Sidebar renaming={renaming} setRenaming={setRenaming} className={cn('max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:w-[min(300px,85vw)] max-md:shadow-2xl max-md:transition-transform', !navOpen && 'max-md:-translate-x-full')} />
      <main className="min-h-0 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 pt-8 pb-28 max-md:px-4 max-md:pt-5">
          <ProjectHeader onRename={setRenaming} />
          <Composer mode={mode} onModeChange={setMode} onStoryboardCreated={() => setView('storyboards')} />
          <Tabs value={view} onValueChange={v => setView(v as View)}>
            <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&>*]:flex-none">
              <TabsTrigger value="results"><Images /> Kết quả {count(results)}</TabsTrigger>
              <TabsTrigger value="storyboards"><Clapperboard /> Kịch bản {count(storyboards.length)}</TabsTrigger>
              <TabsTrigger value="queue"><ListTodo /> Hàng đợi {count(active, true)}</TabsTrigger>
              <TabsTrigger value="campaigns"><Megaphone /> Chiến dịch {count(runningCampaigns, true)}</TabsTrigger>
            </TabsList>
            <TabsContent value="results"><Gallery /></TabsContent>
            <TabsContent value="storyboards"><StoryboardList onCreate={() => { setMode('storyboard'); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); }} /></TabsContent>
            <TabsContent value="queue"><QueueList /></TabsContent>
            <TabsContent value="campaigns"><CampaignsPanel /></TabsContent>
          </Tabs>
        </div>
      </main>
      <LogPanel />
    </div>
  );
}

export default function App() {
  return (
    <SmuseProvider>
      <TooltipProvider delayDuration={300}>
        <MediaViewerProvider>
          <Workspace />
          <Toaster />
        </MediaViewerProvider>
      </TooltipProvider>
    </SmuseProvider>
  );
}
