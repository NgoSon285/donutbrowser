// Storyboard = N video clips generated in order, then concatenated into one MP4.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ROOT } from '../config.mjs';
import { db, commit, findProject, DEFAULT_PROJECT_ID } from '../store/db.mjs';
import { addMusic, concatVideos } from '../media/ffmpeg.mjs';
import { projectDir, safePath, slug, toRel } from '../lib/paths.mjs';
import { HttpError } from '../lib/http.mjs';
import { log } from '../lib/log.mjs';
import { clipPrompt, storyboardImages } from './prompts.mjs';
import { syncStoryboard } from './supload.mjs';

/** Background music laid under the joined video: an uploaded audio file only. null/{} -> null; throws HttpError. */
export function cleanMusic(music) {
  if (!music?.path) return null;
  const abs = safePath(music.path);
  if (!abs || !/\.(mp3|m4a|aac|wav|ogg)$/i.test(abs) || !fs.existsSync(abs)) throw new HttpError(400, 'File nhạc nền không hợp lệ');
  const volume = Math.round(Number(music.volume ?? 30));
  if (!(volume >= 0 && volume <= 100)) throw new HttpError(400, 'Âm lượng nhạc 0–100');
  return { path: toRel(abs), name: String(music.name || path.basename(abs)).slice(0, 120), volume, keepOriginal: music.keepOriginal !== false };
}

/** Latest job per clip index (a retry creates a newer job for the same index). */
export const clipJobs = sb =>
  sb.clips.map((_, i) => db.jobs.filter(j => j.storyboardId === sb.id && j.clipIndex === i).sort((a, b) => b.created - a.created)[0]);

/** Create the storyboard record and one pending video job per clip. */
export function createStoryboard({ projectId, title, lock, ratio, images, faces = [], chain, clips, affiliateUrl = null, supload = null, music = null, source = null, caption = '' }) {
  const sb = { id: randomUUID(), projectId, title, lock, ratio, images, faces, chain, clips, affiliateUrl, supload, music, source, caption: String(caption ?? '').trim().slice(0, 2000), created: Date.now(), final: null };
  db.storyboards.push(sb);
  const t = Date.now();
  db.jobs.push(...clips.map((c, i) => ({
    id: randomUUID(), projectId, kind: 'video', ratio, prompt: clipPrompt(sb, i), label: `${title} · Clip ${i + 1}/${clips.length}: ${c}`,
    images: storyboardImages(sb), status: 'pending', files: [], created: t + i, storyboardId: sb.id, clipIndex: i,
  })));
  commit();
  return sb;
}

/** Concatenate when every clip is done. Skips if the current clip set was already joined (unless forced). */
export async function maybeConcat(sb, { force = false } = {}) {
  const jobs = clipJobs(sb);
  if (jobs.some(j => j?.status !== 'done' || !j.files.length)) return false;
  const clips = jobs.map(j => j.files.find(f => f.endsWith('.mp4')) || j.files[0]);
  const sig = clips.join('|');
  if (!force && sb.finalSig === sig && sb.final && fs.existsSync(path.join(ROOT, sb.final))) return false;

  const dir = projectDir(findProject(sb.projectId) || findProject(DEFAULT_PROJECT_ID));
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${slug(sb.title)}_full_${Date.now()}.mp4`);
  log(`Ghép ${clips.length} clip của "${sb.title}"…`);
  try {
    let noMusic = null;
    if (sb.music) { // join first (kept as the no-music version), then lay the music under it as the final video
      noMusic = out.replace(/\.mp4$/, '_khong-nhac.mp4');
      await concatVideos(clips.map(c => path.join(ROOT, c)), noMusic);
      sb.finalNoMusic = toRel(noMusic); // usable even if adding the music fails
      log(`Thêm nhạc nền vào "${sb.title}"…`);
      await addMusic(noMusic, path.join(ROOT, sb.music.path), out, sb.music);
    } else {
      await concatVideos(clips.map(c => path.join(ROOT, c)), out);
    }
    if (!noMusic) sb.finalNoMusic = null;
    Object.assign(sb, { final: toRel(out), finalSig: sig, finalAt: Date.now(), error: null });
    log('Đã ghép:', sb.final);
    syncStoryboard(sb); // background: the upload can take minutes, don't hold the worker
  } catch (e) {
    sb.error = 'Ghép lỗi: ' + e.message.slice(0, 300);
    log(sb.error);
  }
  commit();
  return !sb.error;
}

/** Delete a storyboard: cancel its pending clips, keep finished clips as normal results. */
export function deleteStoryboard(sb) {
  db.jobs = db.jobs.filter(j => !(j.storyboardId === sb.id && j.status === 'pending'));
  for (const j of db.jobs) if (j.storyboardId === sb.id) { delete j.storyboardId; delete j.clipIndex; }
  db.storyboards = db.storyboards.filter(s => s.id !== sb.id);
  commit();
}
