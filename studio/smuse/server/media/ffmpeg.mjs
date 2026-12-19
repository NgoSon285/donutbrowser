import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { FFMPEG, UPLOADS_DIR } from '../config.mjs';

export function ffmpeg(args) {
  return new Promise((resolve, reject) =>
    execFile(FFMPEG, ['-v', 'error', '-y', ...args], (err, _out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve())));
}

/** Grab the last frame of a video as a JPEG in uploads/ (used to chain storyboard clips). */
export async function lastFrame(videoAbs) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const out = path.join(UPLOADS_DIR, `${Date.now()}_lastframe.jpg`);
  await ffmpeg(['-sseof', '-0.2', '-i', videoAbs, '-frames:v', '1', '-q:v', '2', out]);
  return out;
}

// clips come out at uneven levels; loudnorm (single-pass, dynamic) evens them to -14 LUFS, the Reels/TikTok norm.
// loudnorm outputs 192 kHz, so resample back down.
const LOUDNORM = ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100', '-c:a', 'aac', '-b:a', '192k'];

/** Concatenate videos with normalized audio. Video stream copied when codecs match (muse clips do), re-encoded otherwise. */
export async function concatVideos(inputsAbs, outAbs) {
  const list = outAbs + '.txt';
  fs.writeFileSync(list, inputsAbs.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  try {
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'copy', ...LOUDNORM, '-movflags', '+faststart', outAbs]);
  } catch {
    // ponytail: re-encode fallback assumes every clip has an audio track; add anullsrc padding if muse ever ships silent clips
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', ...LOUDNORM, '-movflags', '+faststart', outAbs]);
  } finally {
    fs.rmSync(list, { force: true });
  }
}

/** ffmpeg's banner for an input -> { duration (s), hasAudio }. ponytail: parses `ffmpeg -i` stderr instead of needing ffprobe. */
export function probe(fileAbs) {
  return new Promise(resolve => execFile(FFMPEG, ['-hide_banner', '-i', fileAbs], (_err, _out, stderr) => {
    const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    resolve({ duration: m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0, hasAudio: /Stream #.*Audio:/.test(stderr), mono: /Stream #.*Audio:.*\bmono\b/.test(stderr) });
  }));
}

/**
 * Filter graph for background music (unit-tested): music looped by the caller (-stream_loop), volume 0-100,
 * 2 s fade-out at the end, mixed under the clips' own sound when kept, cut to the video length.
 */
export function musicFilter({ volume = 30, keepOriginal = true, hasAudio = true, mono = false, duration = 0 }) {
  const fade = duration > 3 ? `,afade=t=out:st=${(duration - 2).toFixed(2)}:d=2` : '';
  const music = `[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=${(Math.max(0, Math.min(100, volume)) / 100).toFixed(2)}${fade}`;
  // mono clips (muse ships 24 kHz mono) go to both channels at full level; ffmpeg's default upmix drops them 3 dB
  const orig = `[0:a]aresample=44100,${mono ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo'}`;
  return keepOriginal && hasAudio
    ? `${orig}[o];${music}[m];[o][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`
    : `${music},atrim=0:${duration.toFixed(2)}[a]`;
}

/** Lay background music under a finished video; the video stream is copied untouched. */
export async function addMusic(videoAbs, musicAbs, outAbs, { volume = 30, keepOriginal = true } = {}) {
  const { duration, hasAudio, mono } = await probe(videoAbs);
  await ffmpeg([
    '-i', videoAbs, '-stream_loop', '-1', '-i', musicAbs,
    '-filter_complex', musicFilter({ volume, keepOriginal, hasAudio, mono, duration }),
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', duration.toFixed(2),
    '-movflags', '+faststart', outAbs,
  ]);
}
