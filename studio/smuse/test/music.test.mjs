import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addMusic, ffmpeg, musicFilter, probe } from '../server/media/ffmpeg.mjs';

test('musicFilter: mix under original sound, or replace it; fade-out near the end', () => {
  const mix = musicFilter({ volume: 30, keepOriginal: true, hasAudio: true, duration: 20 });
  assert.match(mix, /volume=0\.30,afade=t=out:st=18\.00:d=2\[m\];\[o\]\[m\]amix=inputs=2:duration=first/);
  assert.match(musicFilter({ hasAudio: true, mono: true, duration: 20 }), /\[0:a\]aresample=44100,pan=stereo\|c0=c0\|c1=c0\[o\]/);
  assert.match(mix, /normalize=0/); // keep the clips' voice at full level
  const only = musicFilter({ volume: 80, keepOriginal: false, hasAudio: true, duration: 10 });
  assert.equal(only, '[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.80,afade=t=out:st=8.00:d=2,atrim=0:10.00[a]');
  assert.doesNotMatch(musicFilter({ keepOriginal: true, hasAudio: false, duration: 10 }), /amix/); // silent clips: nothing to mix
});

test('addMusic with real ffmpeg: loops short music to the full video, keeps video length', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smuse-music-'));
  const v = path.join(dir, 'v.mp4'), silent = path.join(dir, 's.mp4'), m = path.join(dir, 'm.mp3'), out = path.join(dir, 'o.mp4'), out2 = path.join(dir, 'o2.mp4');
  try {
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', v]);
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10:duration=4', '-c:v', 'libx264', silent]);
    await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=880:duration=1', m]); // 1 s of music for a 4 s video
    await addMusic(v, m, out, { volume: 30, keepOriginal: true });
    const r = await probe(out);
    assert.ok(r.hasAudio);
    assert.ok(Math.abs(r.duration - 4) < 0.3, `duration ${r.duration}`);
    await addMusic(silent, m, out2, { volume: 50, keepOriginal: true }); // clip without audio track
    assert.ok((await probe(out2)).hasAudio);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('maybeConcat with music keeps both the music and the no-music version', async () => {
  const { db } = await import('../server/store/db.mjs');
  const { ROOT, UPLOADS_DIR } = await import('../server/config.mjs');
  const { maybeConcat } = await import('../server/services/storyboards.mjs');
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const tag = `t${Date.now()}`;
  const rel = n => path.relative(ROOT, path.join(UPLOADS_DIR, `${tag}_${n}`));
  for (const n of ['c1.mp4', 'c2.mp4']) {
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10:duration=2', '-f', 'lavfi', '-i', 'sine=duration=2', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', path.join(ROOT, rel(n))]);
  }
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=880:duration=1', path.join(ROOT, rel('m.mp3'))]);
  const saved = { jobs: db.jobs, projects: db.projects };
  const sb = { id: tag, projectId: 'default', title: `zz test ${tag}`, clips: ['a', 'b'], music: { path: rel('m.mp3'), volume: 30, keepOriginal: true } };
  db.projects = [{ id: 'default', name: `zz-music-${tag}` }];
  db.jobs = [0, 1].map(i => ({ storyboardId: tag, clipIndex: i, status: 'done', files: [rel(`c${i + 1}.mp4`)] }));
  try {
    assert.equal(await maybeConcat(sb), true);
    assert.match(sb.final, /_full_\d+\.mp4$/);
    assert.match(sb.finalNoMusic, /_khong-nhac\.mp4$/);
    for (const f of [sb.final, sb.finalNoMusic]) assert.ok(Math.abs((await probe(path.join(ROOT, f))).duration - 4) < 0.3, f);
  } finally {
    db.jobs = saved.jobs; db.projects = saved.projects;
    for (const f of fs.readdirSync(UPLOADS_DIR).filter(f => f.startsWith(tag))) fs.rmSync(path.join(UPLOADS_DIR, f));
    if (sb.final) fs.rmSync(path.dirname(path.join(ROOT, sb.final)), { recursive: true, force: true }); // out/zz-music-<tag>/
  }
});
