import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuLoaderCircle, LuRefreshCw } from "react-icons/lu";
import {
  AnimatedTabs,
  AnimatedTabsList,
  AnimatedTabsTrigger,
} from "@/components/ui/animated-tabs";
import { Button } from "@/components/ui/button";
import { CodeSnippet } from "@/components/ui/code-snippet";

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

type Status = "checking" | "up" | "down";

/** Whether a studio app answers; never throws. */
export async function probeStudioApp(app: StudioApp): Promise<boolean> {
  const { url, probe } = STUDIO_APPS[app];
  try {
    const res = await fetch(url + probe, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export function StudioPage() {
  const { t } = useTranslation();
  const [app, setApp] = useState<StudioApp>("smuse");
  const [status, setStatus] = useState<Record<StudioApp, Status>>({
    smuse: "checking",
    supload: "checking",
  });

  const check = useCallback(async (which: StudioApp) => {
    setStatus((s) => ({ ...s, [which]: "checking" }));
    const up = await probeStudioApp(which);
    setStatus((s) => ({ ...s, [which]: up ? "up" : "down" }));
  }, []);

  useEffect(() => {
    void check("smuse");
    void check("supload");
  }, [check]);

  const current = STUDIO_APPS[app];
  const state = status[app];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
      <div className="flex items-center gap-2">
        <AnimatedTabs value={app} onValueChange={(v) => setApp(v as StudioApp)}>
          <AnimatedTabsList>
            {(Object.keys(STUDIO_APPS) as StudioApp[]).map((id) => (
              <AnimatedTabsTrigger key={id} value={id}>
                {STUDIO_APPS[id].name}
              </AnimatedTabsTrigger>
            ))}
          </AnimatedTabsList>
        </AnimatedTabs>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="subtle"
            size="sm"
            onClick={() => void check(app)}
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

      {state === "up" ? (
        <iframe
          key={app}
          title={current.name}
          src={current.url}
          className="min-h-0 w-full flex-1 rounded-lg border border-border bg-background"
          data-testid={`studio-frame-${app}`}
        />
      ) : state === "checking" ? (
        <div className="grid flex-1 place-items-center text-muted-foreground">
          <LuLoaderCircle className="size-5 animate-spin" />
        </div>
      ) : (
        <div
          className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-3"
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
  );
}
