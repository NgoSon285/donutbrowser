import { FolderInput, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import type { Project } from '@/lib/types';

export function DeleteProjectDialog({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const { state, run } = useSmuse();
  if (!project || !state) return <Dialog open={false} />;

  const jobs = state.jobs.filter(j => j.projectId === project.id);
  const sbs = state.storyboards.filter(s => s.projectId === project.id);
  const files = jobs.reduce((n, j) => n + j.files.length, 0) + sbs.filter(s => s.final).length;
  const busy = jobs.some(j => j.status === 'running');

  const remove = async (purge: boolean) => {
    onClose();
    await run(() => api.deleteProject(project.id, purge), r => (purge ? `Đã xoá dự án và ${r.removed} file` : 'Đã xoá dự án, kết quả chuyển sang "Chung"'));
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Xoá dự án “{project.name}”?</DialogTitle>
          <DialogDescription>{jobs.length} job · {sbs.length} kịch bản · {files} file kết quả</DialogDescription>
        </DialogHeader>
        {busy && <p className="rounded-md bg-warning/15 px-3 py-2 text-sm text-warning">Dự án đang có job chạy — chờ xong rồi xoá.</p>}
        <div className="grid gap-2">
          <Button variant="outline" className="h-auto justify-start py-3 text-left" disabled={busy} onClick={() => remove(false)}>
            <FolderInput className="text-muted-foreground" />
            <span><span className="block font-medium">Xoá dự án, giữ kết quả</span><span className="block text-xs font-normal text-muted-foreground">Job, kịch bản và file chuyển sang dự án “Chung”</span></span>
          </Button>
          <Button variant="outline" className="h-auto justify-start border-destructive/40 py-3 text-left text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy || (!jobs.length && !sbs.length)} onClick={() => remove(true)}>
            <Trash2 />
            <span><span className="block font-medium">Xoá luôn kết quả</span><span className="block text-xs font-normal opacity-80">Xoá job, kịch bản và file ảnh/video trên ổ đĩa — không hoàn tác được</span></span>
          </Button>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
