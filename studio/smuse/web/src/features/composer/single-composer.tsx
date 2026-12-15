import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ImageDrop } from '@/components/image-drop';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import type { Kind, Ratio } from '@/lib/types';
import { RatioPicker } from './ratio-picker';

const PLACEHOLDER: Record<Kind, string> = {
  image: 'Mô tả ảnh muốn tạo… Mỗi dòng là một ảnh riêng.\nVD: Ly cà phê sữa đá trên bàn gỗ quán cóc, nắng sáng',
  video: 'Mô tả video 10 giây… Mỗi dòng là một video riêng.\nVD: Chàng trai áo polo navy xoay người khoe form áo, studio nền trắng',
};

export function SingleComposer({ kind }: { kind: Kind }) {
  const { projectId, run, state } = useSmuse();
  const [prompts, setPrompts] = useState('');
  const [picked, setRatio] = useState<Ratio | null>(null); // null = follow the default from Settings
  const ratio: Ratio = picked ?? (kind === 'video' ? state?.settings.defaultVideoRatio : state?.settings.defaultImageRatio) ?? (kind === 'video' ? '9:16' : '1:1');
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const count = prompts.split('\n').filter(s => s.trim()).length;

  async function submit() {
    if (!count || busy) return;
    setBusy(true);
    const r = await run(() => api.createJobs({ projectId, kind, ratio, prompts, images }), jobs => `Đã thêm ${jobs.length} job vào hàng đợi`);
    setBusy(false);
    if (r) { setPrompts(''); setImages([]); }
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={prompts}
        onChange={e => setPrompts(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }}
        placeholder={PLACEHOLDER[kind]}
        className="min-h-28 resize-y border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
        aria-label="Prompt"
      />
      <ImageDrop value={images} onChange={setImages} hint="Ảnh tham chiếu (tuỳ chọn)" />
      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <RatioPicker value={ratio} onChange={setRatio} />
        <span className="ml-auto text-xs text-muted-foreground">
          {count ? `${count} ${kind === 'video' ? 'video' : 'ảnh'}` : 'Mỗi dòng một job'} · <kbd className="font-sans">⌘↵</kbd>
        </span>
        <Button variant="brand" onClick={submit} disabled={!count || busy}>
          <Sparkles /> Tạo{count > 1 ? ` ${count}` : ''}
        </Button>
      </div>
    </div>
  );
}
