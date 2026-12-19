// Shapes returned by the SMUSE server (server/store/db.mjs).

export type JobStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
export type Kind = 'image' | 'video';
export type Ratio = '' | '1:1' | '9:16' | '16:9';

export interface Project {
  id: string;
  name: string;
  created: number;
  /** folder picked for this project; null = <output folder>/<name> */
  dir?: string | null;
  /** muse.ai side chat used by this project (created on its first job) */
  threadId?: string | null;
  threadName?: string | null;
  /** campaign product projects: the project the campaign lives in, and the campaign */
  parentId?: string | null;
  campaignId?: string | null;
  /** muse.ai account of a root project (null = main account); campaign sub-projects use their parent's */
  accountId?: string | null;
}

/** The root project a project belongs to (a campaign product project -> its parent). */
export const rootProjectId = (projects: Project[], id: string) => {
  const p = projects.find(x => x.id === id);
  return p?.parentId && projects.some(x => x.id === p.parentId) ? p.parentId : id;
};

/** The muse.ai account a project's jobs run on. */
export const accountOfProject = (projects: Project[], accounts: Account[], id: string) => {
  const root = projects.find(p => p.id === rootProjectId(projects, id));
  return accounts.find(a => a.id === root?.accountId) ?? accounts.find(a => a.id === DEFAULT_ACCOUNT_ID) ?? accounts[0];
};

/** The project a campaign lives in; campaigns of a deleted project (or older ones) show in the default project. */
export const campaignHome = (projects: Project[], c: { projectId?: string | null }) =>
  c.projectId && projects.some(p => p.id === c.projectId) ? c.projectId : DEFAULT_PROJECT_ID;

export const museThreadUrl = (id: string) => `https://muse.ai/thread/${id}`;

export interface Job {
  id: string;
  projectId: string;
  kind: Kind;
  ratio: Ratio;
  prompt: string;
  label?: string;
  images: string[];
  status: JobStatus;
  files: string[];
  error?: string | null;
  created: number;
  started?: number | null;
  finished?: number | null;
  storyboardId?: string;
  clipIndex?: number;
}

export interface Storyboard {
  id: string;
  projectId: string;
  title: string;
  lock: string;
  ratio: Ratio;
  images: string[];
  /** character face photos: face kept fixed, outfit follows each clip */
  faces?: string[];
  /** background music laid under the joined video */
  music?: StoryboardMusic | null;
  /** auto script made from a Product Offer row */
  source?: { kind: 'offer'; itemId: string; commissionRate: number | null } | null;
  chain: boolean;
  clips: string[];
  created: number;
  final: string | null;
  finalAt?: number;
  /** joined clips before the background music was added (only when music is on) */
  finalNoMusic?: string | null;
  /** link the user gave in affiliate mode; prefilled when posting via SUpload */
  affiliateUrl?: string | null;
  /** post text written by the AI; SUpload posts it when no message is set (else the title) */
  caption?: string;
  error?: string | null;
  /** auto-post via SUpload once joined */
  supload?: SUploadSync | null;
}

export interface SUploadOptions {
  message: string;
  pages: string[];
  videoKind: 'video' | 'reel';
  scheduledAt: string;
  affiliateLink: string;
  aiComment: boolean;
}

export interface SUploadSync extends SUploadOptions {
  enabled: true;
  status: 'waiting' | 'sending' | 'sent' | 'error';
  at?: number;
  count?: number;
  error?: string | null;
  /** campaign spacing: the time the post was scheduled for */
  postAt?: string;
  /** campaign only: minutes between two posts (0 = post right away) */
  spacingMin?: number;
}

export interface SUploadCheck {
  ok: boolean;
  url: string;
  pages: (SUploadPage & { errors: string[]; warnings: string[] })[];
  errors: string[];
  warnings: string[];
}

export type BrowserMode = 'local' | 'donut';

/** A muse.ai account: its own cookies, browser and queue. 'default' is the main account. */
export interface Account {
  id: string;
  name: string;
  /** local = Chrome on the account's profile folder; donut = a Donut Browser profile over CDP */
  browserMode: BrowserMode;
  donutProfileId: string;
  status: 'ok' | 'expired' | 'unknown';
  checked: number | null;
}

export const DEFAULT_ACCOUNT_ID = 'default';

export interface Settings {
  headless: boolean;
  autoRenameThread: boolean;
  threadPrefix: string;
  defaultImageRatio: Ratio;
  defaultVideoRatio: Ratio;
  defaultChain: boolean;
  jobTimeoutMin: number;
  quietSec: number;
  textOnlySec: number;
  uploadWaitSec: number;
  aiProvider: string;
  aiModel: string;
  aiBaseUrl: string;
  parallelProjects: number;
  /** failed storyboard clips are queued again automatically this many times */
  clipRetries: number;
  affiliateId: string;
  affiliateSubId: string;
  suploadEnabled: boolean;
  suploadUrl: string;
  donutUrl: string;
  outDir: string;
}

export interface HealthItem {
  id: string;
  label: string;
  level: 'ok' | 'warn' | 'error';
  detail: string;
  /** what to do about it ('' when ok) */
  fix: string;
}

export interface HealthReport {
  level: HealthItem['level'];
  at: number;
  items: HealthItem[];
}

export interface DonutProfile {
  id: string;
  name: string;
  browser: string;
  running: boolean;
}

export interface DonutStatus {
  url: string;
  hasToken: boolean;
  ok: boolean;
  error: string | null;
  profiles: DonutProfile[];
}

export interface SettingsInfo {
  root: string;
  outDir: string;
  defaultOutDir: string;
  profileDir: string;
  ffmpeg: string;
  node: string;
}

export interface AppState {
  projects: Project[];
  jobs: Job[];
  storyboards: Storyboard[];
  campaigns: Campaign[];
  accounts: Account[];
  settings: Settings;
  working: boolean;
  logs: string[];
}

export const DEFAULT_PROJECT_ID = 'default';

export interface AiProvider {
  id: string;
  label: string;
  /** default model; '' = must be entered */
  model: string;
  hasKey: boolean;
}

export type ScriptStyle = 'free' | 'affiliate' | 'vlog';

export interface AiScript {
  title: string;
  lock: string;
  clips: string[];
  /** post text with hashtags (missing if the provider skipped it) */
  caption?: string;
  /** affiliate mode only: scraped product and its downloaded images (upload paths) */
  product?: { name: string; price: string; url: string };
  images?: string[];
}

export interface SUploadPage {
  id: string;
  name: string;
  kind: string;
  default: boolean;
}

export interface CloudStatus {
  configured: boolean;
  url: string;
  state: 'off' | 'ok' | 'error';
  at: number | null;
  error: string | null;
  result?: 'pulled' | 'pushed';
}

export interface StoryboardMusic {
  path: string;
  name: string;
  /** 0-100 */
  volume: number;
  /** keep the clips' own sound under the music */
  keepOriginal: boolean;
}

export interface CampaignItem {
  itemId: string;
  /** product name, or the episode topic in a vlog campaign */
  name: string;
  /** product fields: affiliate campaigns only */
  link?: string;
  /** link used in the script/SUpload (an_redir with the campaign's affiliate ID) */
  affLink?: string;
  image?: string;
  price?: number;
  commissionRate?: number;
  sales?: number;
  status: 'pending' | 'writing' | 'created' | 'error';
  projectId: string | null;
  storyboardId: string | null;
  error: string | null;
}

export type CampaignKind = 'affiliate' | 'vlog';

export interface Campaign {
  id: string;
  /** missing on campaigns made before vlog campaigns existed = affiliate */
  kind?: CampaignKind;
  name: string;
  /** project the campaign lives in */
  projectId?: string;
  keyword: string;
  sortType: number;
  /** number of videos: products, or vlog episodes */
  maxProducts: number;
  minCommission: number;
  clips: number;
  chain: boolean;
  ratio: Ratio;
  note: string;
  affiliateId: string;
  subId: string;
  supload: { pages: string[]; videoKind: 'video' | 'reel'; aiComment: boolean; spacingMin?: number; hourFrom?: number; hourTo?: number } | null;
  music: StoryboardMusic | null;
  /** every day from hour `at`, add `perDay` more videos (new products / new episodes); null = one batch */
  daily?: { perDay: number; at: number } | null;
  /** internal: local day of the last daily batch */
  dailyDay?: string;
  /** vlog only: the channel / vlogger AI invents topics around */
  theme?: string;
  /** vlog only: episode topics typed by the user, used first */
  topics?: string[];
  /** vlog only: fixed vlogger description ('' = taken from the first episode's script) */
  lock?: string;
  faces?: string[];
  images?: string[];
  status: 'draft' | 'running' | 'stopped' | 'done' | 'error';
  items: CampaignItem[];
  created: number;
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
}

export type CampaignInput = Omit<Campaign, 'id' | 'status' | 'items' | 'created' | 'startedAt' | 'finishedAt' | 'error' | 'dailyDay'>;
