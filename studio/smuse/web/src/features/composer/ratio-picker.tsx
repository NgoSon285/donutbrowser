import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { Ratio } from '@/lib/types';

const SHAPES: Record<Exclude<Ratio, ''>, string> = { '1:1': 'h-3 w-3', '9:16': 'h-3.5 w-2', '16:9': 'h-2 w-3.5' };

export function RatioPicker({ value, onChange, allowFree = true }: { value: Ratio; onChange: (r: Ratio) => void; allowFree?: boolean }) {
  return (
    <ToggleGroup type="single" value={value || 'free'} onValueChange={v => v && onChange((v === 'free' ? '' : v) as Ratio)} aria-label="Tỉ lệ khung hình">
      {allowFree && <ToggleGroupItem value="free">Tự do</ToggleGroupItem>}
      {(Object.keys(SHAPES) as Exclude<Ratio, ''>[]).map(r => (
        <ToggleGroupItem key={r} value={r}>
          <span className={`${SHAPES[r]} rounded-[2px] border-[1.5px] border-current`} aria-hidden />
          {r}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
