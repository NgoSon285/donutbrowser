import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuLoaderCircle, LuRefreshCw } from "react-icons/lu";
import {
  AnimatedTabs,
  AnimatedTabsList,
  AnimatedTabsTrigger,
} from "@/components/ui/animated-tabs";
import { Button } from "@/components/ui/button";
import { CodeSnippet } from "@/components/ui/code-snippet";
import { cn } from "@/lib/utils";

/**
 * The studio apps in studio/ (SMUSE, SUpload) run as local servers; this page
 * shows their own UI. The addresses are allowed in `frame-src` of the app's CSP
 * (tauri.conf.json), so keep the two in step.
 */
export const STUDIO_APPS = {
  smuse: { name: "SMUSE", url: "http://127.0.0.1:7788", probe: "/api/state" },
  supload: {
    name: "SUpload",
    url: "http://127.0.0.1:5050",
    probe: "/api/state",
  },
} as const;

export type StudioApp = keyof typeof STUDIO_APPS;
const APPS = Object.keys(STUDIO_APPS) as StudioApp[];

type Status = "checking" | "up" | "down";
type Mode = "light" | "dark";

/**
 * Whether a studio app answers; never throws. The apps send no CORS headers
 * and Donut's page is another origin, so the response stays opaque: a fetch
 * that resolves at all means the server is up.
 */
export async function probeStudioApp(app: StudioApp): Promise<boolean> {
  const { url, probe } = STUDIO_APPS[app];
  try {
    await fetch(url + probe, {
      mode: "no-cors",
      signal: AbortSignal.timeout(3000),
    });
    return true;
  } catch {
    return false;
  }
}

/** Donut's light/dark mode: every theme, custom ones too, sets one of the two classes. */
const currentMode = (): Mode =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

/**
 * The address a studio app is framed at. `embed=donut` makes it drop its own
 * logo and theme switch; `theme` is the mode it paints its first frame in.
 */
export function studioFrameUrl(app: StudioApp, mode: Mode): string {
  return `${STUDIO_APPS[app].url}/?embed=donut&theme=${mode}`;
}

/** Follows Donut's mode as the theme provider changes the root classes. */
function useMode(): Mode {
  const [mode, setMode] = useState(currentMode);
  useEffect(() => {
    const observer = new MutationObserver(() => setMode(currentMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);
  return mode;
}

export function StudioPage() {
  const { t } = useTranslation();
  const mode = useMode();
  const [app, setApp] = useState<StudioApp>("smuse");
  const [status, setStatus] = useState<Record<StudioApp, Status>>({
    smuse: "checking",
    supload: "checking",
  });
  // Bumped by Reload: a new key loads the app again from its server.
  const [loads, setLoads] = useState<Record<StudioApp, number>>({
    smuse: 0,
    supload: 0,
  });
  const frames = useRef<Partial<Record<StudioApp, HTMLIFrameElement | null>>>(
    {},
  );
  // The mode a frame was first loaded in; later changes reach it by message,
  // so a theme switch never reloads the app (and loses what is typed there).
  const [firstMode] = useState(mode);

  const check = useCallback(async (which: StudioApp) => {
    setStatus((s) => ({ ...s, [which]: "checking" }));
    const up = await probeStudioApp(which);
    setStatus((s) => ({ ...s, [which]: up ? "up" : "down" }));
  }, []);

  useEffect(() => {
    for (const id of APPS) void check(id);
  }, [check]);

  useEffect(() => {
    for (const id of APPS) {
      frames.current[id]?.contentWindow?.postMessage(
        { source: "donut", type: "theme", mode },
        STUDIO_APPS[id].url,
      );
    }
  }, [mode]);

  const reload = (which: StudioApp) => {
    setLoads((l) => ({ ...l, [which]: l[which] + 1 }));
    void check(which);
  };

  const current = STUDIO_APPS[app];
  const state = status[app];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 pb-2">
        <AnimatedTabs value={app} onValueChange={(v) => setApp(v as StudioApp)}>
          <AnimatedTabsList>
            {APPS.map((id) => (
              <AnimatedTabsTrigger key={id} value={id}>
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    status[id] === "up"
                      ? "bg-success"
                      : "bg-muted-foreground/40",
                  )}
                  aria-hidden
                />
                {STUDIO_APPS[id].name}
                <span className="sr-only">
                  {status[id] === "up"
                    ? t("studio.running")
                    : t("studio.stopped")}
                </span>
              </AnimatedTabsTrigger>
            ))}
          </AnimatedTabsList>
        </AnimatedTabs>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="subtle"
            size="sm"
            onClick={() => reload(app)}
            disabled={state === "checking"}
          >
            <LuRefreshCw
              className={state === "checking" ? "animate-spin" : ""}
            />
            {t("studio.reload")}
          </Button>
          <Button
            variant="subtle"
            size="sm"
            onClick={() => void openUrl(current.url)}
            disabled={state !== "up"}
          >
            <LuExternalLink />
            {t("studio.openInBrowser")}
          </Button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {/* Both apps stay loaded once up, so switching tabs keeps their state. */}
        {APPS.map(
          (id) =>
            status[id] === "up" && (
              <iframe
                key={`${id}-${loads[id]}`}
                ref={(el) => {
                  frames.current[id] = el;
                }}
                title={STUDIO_APPS[id].name}
                src={studioFrameUrl(id, firstMode)}
                className={cn(
                  "absolute inset-0 size-full border-0 bg-background",
                  id !== app && "invisible",
                )}
                data-testid={`studio-frame-${id}`}
              />
            ),
        )}

        {state === "checking" && (
          <div className="absolute inset-0 grid place-items-center text-muted-foreground">
            <LuLoaderCircle className="size-5 animate-spin" />
          </div>
        )}

        {state === "down" && (
          <div
            className="mx-auto flex h-full w-full max-w-lg flex-col justify-center gap-3 px-4"
            data-testid="studio-down"
          >
            <div className="text-sm font-medium">
              {t("studio.notRunning", { app: current.name, url: current.url })}
            </div>
            <p className="text-sm text-muted-foreground">
              {t("studio.howToStart")}
            </p>
            <CodeSnippet code="pnpm studio" prompt />
            <div>
              <Button size="sm" onClick={() => void check(app)}>
                <LuRefreshCw />
                {t("studio.retry")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
