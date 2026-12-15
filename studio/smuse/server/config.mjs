// Paths and constants shared by the server, the worker and the CLI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Project root: data.json, profile/, out/, uploads/ and cookies live here. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PORT = Number(process.env.PORT) || 7788;
export const HOST = '127.0.0.1'; // local only: this server holds your muse.ai session

// node --test sets NODE_TEST_CONTEXT in test processes: give them a throwaway store so tests never touch real data
export const DATA_FILE = process.env.NODE_TEST_CONTEXT ? path.join(os.tmpdir(), `smuse-test-${process.pid}.json`) : path.join(ROOT, 'data.json');
export const PROFILE_DIR = path.join(ROOT, 'profile');
export const OUT_DIR = path.join(ROOT, 'out');
export const UPLOADS_DIR = path.join(ROOT, 'uploads');
export const BACKUP_DIR = path.join(ROOT, 'backups'); // daily data.json copies (services/backup.mjs)
/** Extra muse.ai accounts: accounts/<id>/cookies.json and accounts/<id>/profile (the main account keeps cookies.json, profile/). */
export const ACCOUNTS_DIR = process.env.NODE_TEST_CONTEXT ? fs.mkdtempSync(path.join(os.tmpdir(), 'smuse-acc-')) : path.join(ROOT, 'accounts');
// local secrets (gitignored); mirrored to Supabase when cloud sync is on (services/cloud.mjs).
// Test processes get their own throwaway copies, like DATA_FILE.
const SECRETS_DIR = process.env.NODE_TEST_CONTEXT ? fs.mkdtempSync(path.join(os.tmpdir(), 'smuse-test-')) : ROOT;
export const AI_KEYS_FILE = path.join(SECRETS_DIR, 'ai-keys.json');
export const ADDLIVETAG_KEY_FILE = path.join(SECRETS_DIR, 'addlivetag-key.txt');
export const SUPABASE_FILE = path.join(SECRETS_DIR, 'supabase.json');
export const DONUT_KEY_FILE = path.join(SECRETS_DIR, 'donut-key.txt'); // Donut Browser API token, this machine only
export const DIST_DIR = path.join(ROOT, 'web', 'dist');
export const COOKIE_FILES = ['cookies.json', 'cookies.txt'].map(f => path.join(ROOT, f));

export const MUSE_URL = 'https://muse.ai/';
/** Defaults for the muse driver; the server overrides them from user settings (services/settings.mjs). */
export const TIMING = {
  jobTimeoutMs: 20 * 60_000, // video jobs can take 2–15 min
  quietMs: 30_000, // chat silent this long after new media => job done
  textOnlyMs: 300_000, // no media and chat silent this long => agent only replied with text
  uploadWaitMs: 2_000, // extra wait per attached image
  pollMs: 5_000,
};

export const FFMPEG = process.env.FFMPEG
  || ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/Applications/SuperVeo.app/Contents/MacOS/ffmpeg'].find(p => fs.existsSync(p))
  || 'ffmpeg';

export const MAX_BODY_BYTES = 50e6;
export const CLIP_LIMITS = { min: 2, max: 12 };

/** id -> label, default model, OpenAI-compatible base URL (null = Anthropic SDK), env var for the key */
export const PROVIDERS = {
  claude: { label: 'Claude (Anthropic)', model: 'claude-opus-5-5', baseUrl: null, env: 'ANTHROPIC_API_KEY' },
  openai: { label: 'ChatGPT (OpenAI)', model: 'gpt-5', baseUrl: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY' },
  gemini: { label: 'Gemini (Google)', model: 'gemini-2.5-flash', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', env: 'GEMINI_API_KEY' },
  deepseek: { label: 'DeepSeek', model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', env: 'DEEPSEEK_API_KEY' },
  openrouter: { label: 'OpenRouter', model: 'openai/gpt-5', baseUrl: 'https://openrouter.ai/api/v1', env: 'OPENROUTER_API_KEY' },
  custom: { label: 'Tuỳ chỉnh (tương thích OpenAI)', model: '', baseUrl: '', env: 'AI_API_KEY' },
};
