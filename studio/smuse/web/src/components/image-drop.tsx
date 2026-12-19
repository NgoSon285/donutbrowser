import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn, fileUrl } from '@/lib/utils';

/** Reference-image picker: drag & drop or click, uploads to the server, shows removable thumbnails. */
export function ImageDrop({ value, onChange, hint = 'Ảnh tham chiếu', className, max = Infinity }: {
  value: string[];
  onChange: (paths: string[]) => void;
  hint?: string;
  className?: string;
  max?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(0);

  async function add(files: FileList | null) {
    const imgs = [...(files ?? [])].filter(f => f.type.startsWith('image/')).slice(0, Math.max(0, max - value.length));
    if (!imgs.length) return;
    setBusy(n => n + imgs.length);
    const added: string[] = [];
    for (const f of imgs) {
      try { added.push((await api.upload(f)).path); } catch (e) { toast.error(`${f.name}: ${(e as Error).message}`); }
      setBusy(n => n - 1);
    }
    onChange([...value, ...added]);
  }

  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
    >
      {value.map((p, i) => (
        <div key={p} className="group relative size-14 overflow-hidden rounded-lg border bg-muted">
          <img src={fileUrl(p)} alt="" className="size-full object-cover" />
          <button
            type="button"
            aria-label="Bỏ ảnh"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="absolute top-0.5 right-0.5 grid size-5 cursor-pointer place-items-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
          >
            <X className="size-3" />
          </button>
        </div>
      ))}
      {Array.from({ length: busy }, (_, i) => (
        <div key={'b' + i} className="grid size-14 place-items-center rounded-lg border bg-muted"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>
      ))}
      {value.length + busy < max && <button
        type="button"
        onClick={() => input.current?.click()}
        className={cn(
          'flex h-14 cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground',
          over && 'border-primary bg-primary/10 text-foreground',
        )}
      >
        <ImagePlus className="size-4" />
        {value.length ? 'Thêm ảnh' : hint}
      </button>}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
    </div>
  );
}
