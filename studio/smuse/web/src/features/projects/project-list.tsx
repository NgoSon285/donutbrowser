import { useState } from 'react';
import { Camera, ChevronRight, Folder, FolderInput, FolderOpen, Megaphone, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { campaignHome, DEFAULT_PROJECT_ID, type Campaign, type Project } from '@/lib/types';
import { cn, storageGet, storageSet } from '@/lib/utils';
import { DeleteProjectDialog } from './delete-project-dialog';

export function ProjectList({ renaming, setRenaming }: { renaming: string | null; setRenaming: (id: string | null) => void }) {
  const { state, projectId, setProjectId, run } = useSmuse();
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  // ids whose open/closed state differs from the default (projects open, campaigns closed); kept per browser
  const [flipped, setFlipped] = useState(() => new Set<string>(JSON.parse(storageGet('smuse.tree') || '[]')));
  const toggle = (id: string) => setFlipped(s => {
    const n = new Set(s);
    if (!n.delete(id)) n.add(id);
    storageSet('smuse.tree', JSON.stringify([...n]));
    return n;
  });

  const projects = state?.projects ?? [];
  const exists = (id?: string | null) => !!id && projects.some(p => p.id === id);
  const roots = projects.filter(p => !exists(p.parentId));
  const selected = projects.find(p => p.id === projectId);
  // the branch holding the selected project is always shown open
  const isOpen = (id: string, kind: 'project' | 'campaign') =>
    (kind === 'campaign' ? flipped.has(id) : !flipped.has(id)) || id === selected?.parentId || id === selected?.campaignId;

  const counts = (id: string) => {
    const js = state?.jobs.filter(j => j.projectId === id) ?? [];
    return { total: js.length, active: js.filter(j => j.status === 'pending' || j.status === 'running').length };
  };

  async function create() {
    const name = newName.trim();
    setCreating(false);
    setNewName('');
    if (!name) return;
    // saved in <output folder from Settings>/<name>; "Đổi thư mục lưu…" in the menu picks another one
    const p = await run(() => api.createProject(name), 'Đã tạo dự án');
    if (p) setProjectId(p.id);
  }

  async function changeDir(p: Project) {
    const picked = await run(() => api.pickFolder());
    if (picked?.path) await run(() => api.setProjectDir(p.id, picked.path), 'Đã đổi thư mục lưu');
  }

  async function rename(p: Project, name: string) {
    setRenaming(null);
    if (name.trim() && name.trim() !== p.name) await run(() => api.renameProject(p.id, name.trim()), 'Đã đổi tên');
  }

  /** One project line; `open` = chevron state (null = no children). */
  function row(p: Project, depth: number, open: boolean | null = null) {
          const { total, active } = counts(p.id);
          const selected = p.id === projectId;
          if (renaming === p.id) {
            return (
              <Input
                key={p.id}
                autoFocus
                defaultValue={p.name}
                maxLength={60}
                aria-label="Tên dự án"
                className="h-8"
                onFocus={e => e.target.select()}
                onBlur={e => rename(p, e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setRenaming(null);
                }}
              />
            );
          }
          const Icon = selected ? FolderOpen : Folder;
          return (
            <div
              key={p.id}
              className={cn(
                'group flex h-8 items-center gap-2 rounded-md pr-1 text-sm transition-colors',
                selected ? 'bg-accent font-medium text-accent-foreground' : 'text-foreground/80 hover:bg-muted hover:text-foreground',
              )}
              style={{ paddingLeft: 8 + depth * 14 }}
            >
              {open !== null && (
                <button className="-mr-1.5 -ml-1 grid size-5 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:text-foreground" onClick={() => toggle(p.id)} aria-label={open ? 'Thu gọn' : 'Mở rộng'} aria-expanded={open}>
                  <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
                </button>
              )}
              <button className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left" onClick={() => setProjectId(p.id)} onDoubleClick={() => setRenaming(p.id)}>
                <Icon className={cn('size-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')} />
                <span className="truncate">{p.name}</span>
              </button>
              {active > 0
                ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground group-hover:hidden">{active}</span>
                : <span className="text-xs text-muted-foreground tabular-nums group-hover:hidden">{total || ''}</span>}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Tuỳ chọn ${p.name}`} className="hidden group-hover:inline-flex data-[state=open]:inline-flex">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => setRenaming(p.id)}><Pencil /> Đổi tên</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => changeDir(p)} title={p.dir ?? undefined}><FolderInput /> Đổi thư mục lưu…</DropdownMenuItem>
                  {p.dir && <DropdownMenuItem onSelect={() => run(() => api.setProjectDir(p.id, null), 'Đã về thư mục mặc định')}><Folder /> Dùng thư mục mặc định</DropdownMenuItem>}
                  {p.id !== DEFAULT_PROJECT_ID && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(p)}><Trash2 /> Xoá dự án</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
  }

  function campaignRow(c: Campaign, items: Project[]) {
    const open = isOpen(c.id, 'campaign');
    return (
      <div key={c.id} className="flex flex-col gap-0.5">
        <button
          className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          style={{ paddingLeft: 20 }}
          onClick={() => toggle(c.id)}
          aria-expanded={open}
        >
          <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
          {c.kind === 'vlog' ? <Camera className="size-3.5 shrink-0" /> : <Megaphone className="size-3.5 shrink-0" />}
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
          <span className="tabular-nums">{items.length || ''}</span>
        </button>
        {open && items.map(p => row(p, 2))}
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between px-2 pb-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Dự án</span>
        <Button variant="ghost" size="icon-sm" aria-label="Tạo dự án" onClick={() => setCreating(true)}><Plus /></Button>
      </div>

      <nav className="flex flex-col gap-0.5">
        {roots.map(root => {
          const camps = (state?.campaigns ?? []).filter(c => campaignHome(projects, c) === root.id).sort((a, b) => b.created - a.created);
          const kids = projects.filter(p => p.parentId === root.id);
          const loose = kids.filter(p => !camps.some(c => c.id === p.campaignId)); // products of a deleted campaign
          const hasKids = camps.length > 0 || loose.length > 0;
          const open = isOpen(root.id, 'project');
          return (
            <div key={root.id} className="flex flex-col gap-0.5">
              {row(root, 0, hasKids ? open : null)}
              {hasKids && open && (
                <>
                  {camps.map(c => campaignRow(c, kids.filter(p => p.campaignId === c.id)))}
                  {loose.map(p => row(p, 1))}
                </>
              )}
            </div>
          );
        })}

        {creating && (
          <Input
            autoFocus
            value={newName}
            maxLength={60}
            placeholder="Tên dự án mới…"
            className="mt-1 h-8"
            onChange={e => setNewName(e.target.value)}
            onBlur={create}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') { setNewName(''); setCreating(false); }
            }}
          />
        )}
      </nav>

      <DeleteProjectDialog project={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
