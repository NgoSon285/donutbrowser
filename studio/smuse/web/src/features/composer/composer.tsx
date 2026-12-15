import { Clapperboard, Image as ImageIcon, Video } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SingleComposer } from './single-composer';
import { StoryboardComposer } from './storyboard-composer';

export type ComposerMode = 'image' | 'video' | 'storyboard';

export function Composer({ mode, onModeChange, onStoryboardCreated }: {
  mode: ComposerMode;
  onModeChange: (m: ComposerMode) => void;
  onStoryboardCreated: () => void;
}) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm ring-1 ring-primary/5">
      <Tabs value={mode} onValueChange={v => onModeChange(v as ComposerMode)} className="gap-3">
        <TabsList>
          <TabsTrigger value="image"><ImageIcon /> Ảnh</TabsTrigger>
          <TabsTrigger value="video"><Video /> Video</TabsTrigger>
          <TabsTrigger value="storyboard"><Clapperboard /> Kịch bản</TabsTrigger>
        </TabsList>
        {/* keyed so each mode keeps its own draft while switching tabs */}
        <TabsContent value="image" forceMount hidden={mode !== 'image'}><SingleComposer kind="image" /></TabsContent>
        <TabsContent value="video" forceMount hidden={mode !== 'video'}><SingleComposer kind="video" /></TabsContent>
        <TabsContent value="storyboard" forceMount hidden={mode !== 'storyboard'}><StoryboardComposer onCreated={onStoryboardCreated} /></TabsContent>
      </Tabs>
    </section>
  );
}
