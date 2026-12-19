import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Download, FolderOpen } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useSmuse } from '@/hooks/use-smuse';
import { api } from '@/lib/api';
import { fileUrl, isVideo } from '@/lib/utils';

type Item = { path: string; caption?: string };
const Ctx = createContext<(item: Item) => void>(() => {});

/** Full-screen preview for any generated image/video. useMediaViewer()({ path, caption }) opens it. */
export function MediaViewerProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Item | null>(null);
  const { run } = useSmuse();
  const open = useCallback((i: Item) => setItem(i), []);

  return (
    <Ctx.Provider value={open}>
      {children}
      <Dialog open={!!item} onOpenChange={o => !o && setItem(null)}>
        <DialogContent className="max-h-[92vh] gap-3 p-3 max-sm:p-3 sm:max-w-4xl">
          <DialogTitle className="sr-only">Xem media</DialogTitle>
          <DialogDescription className="sr-only">{item?.caption}</DialogDescription>
          {item && (
            <>
              <div className="grid max-h-[74vh] place-items-center overflow-hidden rounded-lg bg-black">
                {isVideo(item.path)
                  ? <video src={fileUrl(item.path)} controls autoPlay className="max-h-[74vh] w-auto" />
                  : <img src={fileUrl(item.path)} alt={item.caption ?? ''} className="max-h-[74vh] w-auto object-contain" />}
              </div>
              <div className="flex flex-wrap items-center gap-2 px-1">
                <p className="line-clamp-2 min-w-0 flex-1 text-sm text-muted-foreground max-sm:basis-full">{item.caption}</p>
                <Button variant="outline" size="sm" onClick={() => run(() => api.reveal(item.path))}><FolderOpen /> Finder</Button>
                <Button variant="outline" size="sm" asChild><a href={fileUrl(item.path)} download><Download /> Tải về</a></Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

export const useMediaViewer = () => useContext(Ctx);
