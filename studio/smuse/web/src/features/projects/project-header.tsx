import { useState } from 'react';
import { Check, ChevronDown, ExternalLink, MessageSquarePlus, MessagesSquare, MoreHorizontal, Pencil, Trash2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useProjectData, useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { DEFAULT_PROJECT_ID, accountOfProject, museThreadUrl, type Project } from '@/lib/types';
import { StatusDot } from '../account/account-status';
import { DeleteProjectDialog } from './delete-project-dialog';

/** Which muse.ai account the project runs on: a menu on root projects, a label on campaign sub-projects. */
function AccountBadge({ project, busy }: { project: Project; busy: boolean }) {
  const { state, run } = useSmuse();
  const accounts = state?.accounts ?? [];
  if (!state || accounts.length < 2) return null;
  const current = accountOfProject(state.projects, accounts, project.id);
  const badge = (
    <Badge variant="outline">
      <UserRound /> {current?.name}{current && <StatusDot status={current.status} />}{!project.parentId && <ChevronDown />}
    </Badge>
  );
  if (project.parentId) return <Tooltip content="Dự án con của chiến dịch dùng tài khoản của dự án gốc">{badge}</Tooltip>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={busy}>
        <button type="button" title={busy ? 'Đang có job chạy' : 'Đổi tài khoản muse.ai của dự án'} className="disabled:opacity-60">{badge}</button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {accounts.map(a => (
          <DropdownMenuItem key={a.id} onSelect={() => a.id !== current?.id && run(() => api.setProjectAccount(project.id, a.id), `Dự án chạy trên tài khoản "${a.name}" (side chat mới)`)}>
            {a.id === current?.id ? <Check /> : <span className="size-4" />} {a.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ProjectHeader({ onRename }: { onRename: (id: string) => void }) {
  const { project, jobs, storyboards } = useProjectData();
  const { run } = useSmuse();
  const [deleting, setDeleting] = useState(false);
  if (!project) return null;

  const images = jobs.reduce((n, j) => n + j.files.filter(f => !f.endsWith('.mp4')).length, 0);
  const videos = jobs.reduce((n, j) => n + j.files.filter(f => f.endsWith('.mp4')).length, 0);
  const active = jobs.filter(j => j.status === 'pending' || j.status === 'running').length;
  const busy = jobs.some(j => j.status === 'running');
  const stats = [`${images} ảnh`, `${videos} video`, `${storyboards.length} kịch bản`, active ? `${active} đang chờ` : null].filter(Boolean);

  return (
    <header className="flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-semibold tracking-tight">{project.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{stats.join(' · ')}</span>
          <AccountBadge project={project} busy={busy} />
          {project.threadId ? (
            <Tooltip content="Mở side chat của dự án này trên muse.ai">
              <a href={museThreadUrl(project.threadId)} target="_blank" rel="noreferrer">
                <Badge variant="info" className="hover:bg-primary/25"><MessagesSquare /> Side chat riêng <ExternalLink /></Badge>
              </a>
            </Tooltip>
          ) : (
            <Tooltip content="Side chat riêng sẽ được tạo trên muse.ai khi chạy job đầu tiên">
              <Badge variant="outline"><MessagesSquare /> Chưa có side chat</Badge>
            </Tooltip>
          )}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Tuỳ chọn dự án"><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onRename(project.id)}><Pencil /> Đổi tên</DropdownMenuItem>
          {project.threadId && (
            <DropdownMenuItem asChild><a href={museThreadUrl(project.threadId)} target="_blank" rel="noreferrer"><ExternalLink /> Mở side chat trên muse.ai</a></DropdownMenuItem>
          )}
          {project.threadId && (
            <DropdownMenuItem disabled={busy} onSelect={() => run(() => api.resetProjectThread(project.id), 'Job tiếp theo sẽ dùng một side chat mới')}>
              <MessageSquarePlus /> Bắt đầu side chat mới
            </DropdownMenuItem>
          )}
          {project.id !== DEFAULT_PROJECT_ID && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}><Trash2 /> Xoá dự án</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteProjectDialog project={deleting ? project : null} onClose={() => setDeleting(false)} />
    </header>
  );
}
