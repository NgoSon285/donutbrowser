import { useState } from 'react';
import { Loader2, Music } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import type { StoryboardMusic } from '@/lib/types';
import { fileUrl } from '@/lib/utils';

/** "Nhạc nền" checkbox + audio upload, volume and keep-original options (storyboards and campaigns). */
export function MusicPicker({ on, onToggle, value, onChange }: {
  on: boolean;
  onToggle: (on: boolean) => void;
  value: StoryboardMusic | null;
  onChange: (m: StoryboardMusic | null) => void;
}) {
  const { run } = useSmuse();
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const r = await run(() => api.upload(file));
    setBusy(false);
    if (r) onChange({ volume: value?.volume ?? 30, keepOriginal: value?.keepOriginal ?? true, path: r.path, name: file.name });
  }

  return (
    <div className="grid gap-2">
      <Label className="cursor-pointer font-normal">
        <Checkbox checked={on} onCheckedChange={v => onToggle(v === true)} />
        Nhạc nền: ghép nhạc vào video cuối sau khi nối các clip
      </Label>
      {on && (
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild disabled={busy}>
              <label className="cursor-pointer">
                {busy ? <Loader2 className="animate-spin" /> : <Music />} {value ? 'Đổi nhạc' : 'Chọn file nhạc'}
                <input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </Button>
            {value ? <span className="min-w-0 truncate text-sm">{value.name}</span> : <span className="text-xs text-muted-foreground">mp3, m4a, aac, wav, ogg. Nhạc ngắn hơn video sẽ tự lặp.</span>}
          </div>
          {value && (
            <>
              <audio src={fileUrl(value.path)} controls preload="none" className="h-8 w-full" />
              <div className="flex flex-wrap items-center gap-4">
                <Label className="font-normal">
                  Âm lượng nhạc
                  <input type="range" min={0} max={100} step={5} value={value.volume} onChange={e => onChange({ ...value, volume: Number(e.target.value) })} className="w-36 accent-primary" aria-label="Âm lượng nhạc" />
                  <span className="w-9 text-xs tabular-nums text-muted-foreground">{value.volume}%</span>
                </Label>
                <Label className="cursor-pointer font-normal">
                  <Checkbox checked={value.keepOriginal} onCheckedChange={v => onChange({ ...value, keepOriginal: v === true })} />
                  Giữ âm thanh gốc của clip (lời thoại, tiếng động)
                </Label>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
