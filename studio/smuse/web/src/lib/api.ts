import type { Account, AiProvider, AiScript, AppState, Campaign, CampaignInput, CloudStatus, DonutStatus, HealthReport, StoryboardMusic, SUploadCheck, SUploadOptions, SUploadPage, Job, Kind, Project, Ratio, ScriptStyle, Settings, SettingsInfo, Storyboard } from './types';

async function request<T>(method: string, url: string, init: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: init.json !== undefined ? { 'Content-Type': 'application/json' } : init.headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || res.statusText);
  return data as T;
}

type ShopeeStatus = { addlivetag: boolean };

export const api = {
  state: () => request<AppState>('GET', '/api/state'),

  createProject: (name: string, dir?: string | null) => request<Project>('POST', '/api/projects', { json: { name, dir } }),
  setProjectDir: (id: string, dir: string | null) => request<Project>('PATCH', `/api/projects/${id}`, { json: { dir } }),
  renameProject: (id: string, name: string) => request<Project>('PATCH', `/api/projects/${id}`, { json: { name } }),
  resetProjectThread: (id: string) => request<Project>('PATCH', `/api/projects/${id}`, { json: { resetThread: true } }),
  deleteProject: (id: string, purgeFiles: boolean) =>
    request<{ ok: true; removed: number }>('DELETE', `/api/projects/${id}${purgeFiles ? '?files=1' : ''}`),

  createJobs: (input: { projectId: string; kind: Kind; ratio: Ratio; prompts: string; images: string[] }) =>
    request<Job[]>('POST', '/api/jobs', { json: input }),
  retryJob: (id: string) => request<Job>('POST', `/api/jobs/${id}/retry`),
  cancelJob: (id: string) => request<{ cancelled: number }>('POST', `/api/jobs/${id}/cancel`),
  cancelQueue: (projectId?: string) => request<{ cancelled: number }>('POST', '/api/queue/cancel', { json: { projectId } }),
  deleteJob: (id: string) => request<{ ok: true }>('DELETE', `/api/jobs/${id}`),

  createStoryboard: (input: { projectId: string; title: string; lock: string; ratio: Ratio; images: string[]; faces?: string[]; music?: StoryboardMusic | null; chain: boolean; clips: string[]; affiliateUrl?: string | null; caption?: string; supload?: (SUploadOptions & { enabled: true }) | null }) =>
    request<Storyboard>('POST', '/api/storyboards', { json: input }),
  concatStoryboard: (id: string) => request<Storyboard>('POST', `/api/storyboards/${id}/concat`),
  deleteStoryboard: (id: string) => request<{ ok: true }>('DELETE', `/api/storyboards/${id}`),

  upload: (file: File) =>
    request<{ path: string }>('POST', '/api/upload', { body: file, headers: { 'x-filename': encodeURIComponent(file.name) } }),
  reveal: (path: string) => request<{ ok: true }>('POST', '/api/reveal', { json: { path } }),
  settings: () => request<{ settings: Settings; defaults: Settings; info: SettingsInfo }>('GET', '/api/settings'),
  updateSettings: (patch: Partial<Settings>) => request<Settings>('PATCH', '/api/settings', { json: patch }),
  resetSettings: () => request<Settings>('POST', '/api/settings/reset'),
  pickFolder: () => request<{ path: string | null }>('POST', '/api/pick-folder'),
  openResultsFolder: () => request<{ ok: true }>('POST', '/api/reveal', { json: { path: 'out' } }),

  aiProviders: () => request<AiProvider[]>('GET', '/api/ai/providers'),
  saveAiKey: (provider: string, key: string) => request<AiProvider[]>('POST', '/api/ai/key', { json: { provider, key } }),
  aiModels: (provider: string, baseUrl = '') => request<string[]>('GET', `/api/ai/models?${new URLSearchParams({ provider, baseUrl })}`),
  shopeeStatus: () => request<ShopeeStatus>('GET', '/api/shopee/status'),
  saveAddlivetag: (key: string) => request<ShopeeStatus>('POST', '/api/shopee/addlivetag', { json: { key } }),
  createCampaign: (c: CampaignInput, start: boolean) => request<Campaign>('POST', `/api/campaigns${start ? '?start=1' : ''}`, { json: c }),
  updateCampaign: (id: string, c: CampaignInput) => request<Campaign>('PATCH', `/api/campaigns/${id}`, { json: c }),
  checkShortLink: (affiliateId: string, subId: string, link?: string) =>
    request<{ ok: boolean; error: string | null }>('POST', '/api/campaigns/shortlink-check', { json: { affiliateId, subId, link } }),
  setCampaignMusic: (id: string, music: StoryboardMusic | null) =>
    request<{ campaign: Campaign; updated: number }>('PATCH', `/api/campaigns/${id}/music`, { json: { music } }),
  startCampaign: (id: string) => request<Campaign>('POST', `/api/campaigns/${id}/start`),
  stopCampaign: (id: string) => request<Campaign>('POST', `/api/campaigns/${id}/stop`),
  deleteCampaign: (id: string) => request<{ ok: true }>('DELETE', `/api/campaigns/${id}`),
  writeScript: (body: { idea: string; clips: number; lock: string; hasImages: boolean; hasFace?: boolean; affiliateUrl?: string; pageText?: string; style?: ScriptStyle }) => request<AiScript>('POST', '/api/ai/script', { json: body }),

  suploadPages: () => request<SUploadPage[]>('GET', '/api/supload/pages'),
  suploadCheck: (opts: Partial<SUploadOptions>) => request<SUploadCheck>('POST', '/api/supload/check', { json: opts }),
  suploadRetry: (id: string) => request<Storyboard>('POST', `/api/storyboards/${id}/supload/retry`),
  suploadPost: (body: { path: string; message: string; pages: string[]; videoKind: 'video' | 'reel'; scheduledAt: string; affiliateLink: string; aiComment: boolean }) =>
    request<{ count: number; scheduledAt: string | null }>('POST', '/api/supload/post', { json: body }),

  cloud: () => request<CloudStatus>('GET', '/api/cloud'),
  connectCloud: (url: string, key: string) => request<CloudStatus>('POST', '/api/cloud', { json: { url, key } }),
  pushCloud: () => request<CloudStatus>('POST', '/api/cloud/push'),
  pullCloud: () => request<CloudStatus>('POST', '/api/cloud/pull'),

  health: () => request<HealthReport>('GET', '/api/health'),
  donut: () => request<DonutStatus>('GET', '/api/donut'),
  saveDonutToken: (token: string) => request<DonutStatus>('POST', '/api/donut/token', { json: { token } }),

  saveCookies: (text: string, accountId?: string) =>
    request<{ count: number }>('POST', `/api/cookies${accountId ? `?account=${encodeURIComponent(accountId)}` : ''}`, { body: text, headers: { 'Content-Type': 'text/plain' } }),
  createAccount: (a: Pick<Account, 'name' | 'browserMode' | 'donutProfileId'>) => request<Account>('POST', '/api/accounts', { json: a }),
  updateAccount: (id: string, a: Partial<Pick<Account, 'name' | 'browserMode' | 'donutProfileId'>>) => request<Account>('PATCH', `/api/accounts/${id}`, { json: a }),
  deleteAccount: (id: string) => request<{ ok: true }>('DELETE', `/api/accounts/${id}`),
  setProjectAccount: (id: string, accountId: string) => request<Project>('PATCH', `/api/projects/${id}`, { json: { accountId } }),
};
