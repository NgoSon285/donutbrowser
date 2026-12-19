// "Kiểm tra hệ thống": everything a night of campaigns depends on, each with what to do about it.
// Checks only read state; nothing opens a browser or posts anything.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { FFMPEG } from '../config.mjs';
import { db } from '../store/db.mjs';
import { getSettings } from './settings.mjs';
import { providerList } from './ai.mjs';
import { checkSUpload } from './supload.mjs';
import { cookieFilesOf } from './accounts.mjs';
import { donutStatus } from '../donut/client.mjs';

/** One line of the report. level: ok | warn | error. */
const item = (id, label, level, detail, fix = '') => ({ id, label, level, detail, fix });

/** Account checks from local state and the Donut profile list (unit-tested). */
export function accountChecks(accounts, donut) {
  const many = accounts.length > 1;
  return accounts.map(a => {
    const label = many ? `muse.ai: ${a.name}` : 'muse.ai';
    if (!cookieFilesOf(a).some(f => fs.existsSync(f))) return item(`acc-${a.id}`, label, 'error', 'Chưa có cookie', 'Dán cookie của tài khoản (Cookie-Editor → Export JSON)');
    if (a.status === 'expired') return item(`acc-${a.id}`, label, 'error', 'Cookie hết hạn', 'Cập nhật cookie, job của tài khoản này đang chờ');
    if (a.browserMode === 'donut') {
      if (!donut?.hasToken) return item(`acc-${a.id}`, label, 'error', 'Dùng Donut Browser nhưng chưa có token Donut', 'Cài đặt → muse.ai → Token API Donut');
      if (!donut.ok) return item(`acc-${a.id}`, label, 'error', donut.error ?? 'Không kết nối được Donut', 'Mở Donut Browser và bật API');
      const p = donut.profiles.find(x => x.id === a.donutProfileId);
      if (!p) return item(`acc-${a.id}`, label, 'error', 'Profile Donut của tài khoản không còn trong Donut', 'Quản lý tài khoản → chọn lại profile');
      if (a.status === 'unknown') return item(`acc-${a.id}`, label, 'warn', `Profile Donut "${p.name}", chưa kiểm tra đăng nhập`, 'Sẽ kiểm tra khi chạy job đầu tiên');
      return item(`acc-${a.id}`, label, 'ok', `Đã đăng nhập · Donut "${p.name}"`);
    }
    if (a.status === 'unknown') return item(`acc-${a.id}`, label, 'warn', 'Chưa kiểm tra đăng nhập', 'Sẽ kiểm tra khi chạy job đầu tiên');
    return item(`acc-${a.id}`, label, 'ok', 'Đã đăng nhập · Chrome trên máy');
  });
}

/** AI writer check from the provider list and settings (unit-tested). */
export function aiCheck(providers, s) {
  const p = providers.find(x => x.id === s.aiProvider);
  if (!p) return item('ai', 'AI viết kịch bản', 'error', 'Nhà cung cấp không hợp lệ', 'Cài đặt → AI viết kịch bản');
  if (s.aiProvider === 'custom' && !s.aiBaseUrl) return item('ai', 'AI viết kịch bản', 'error', 'Chưa nhập Base URL', 'Cài đặt → AI viết kịch bản');
  if (!p.hasKey && s.aiProvider !== 'custom') return item('ai', 'AI viết kịch bản', 'warn', `${p.label}: chưa có API key`, 'Cần cho AI viết kịch bản và chiến dịch; tạo ảnh/video thường vẫn chạy');
  return item('ai', 'AI viết kịch bản', 'ok', `${p.label}${s.aiModel ? ` · ${s.aiModel}` : ''}`);
}

const ffmpegVersion = () => new Promise(resolve =>
  execFile(FFMPEG, ['-version'], { timeout: 10_000 }, (err, out) => resolve(err ? null : String(out).split('\n')[0])));

export async function systemCheck() {
  const s = getSettings();
  const usesDonut = db.accounts.some(a => a.browserMode === 'donut');
  const [donut, ff, sup] = await Promise.all([
    usesDonut ? donutStatus() : null,
    ffmpegVersion(),
    s.suploadEnabled ? checkSUpload() : null,
  ]);
  const items = [
    ...accountChecks(db.accounts, donut),
    ff ? item('ffmpeg', 'ffmpeg', 'ok', ff.replace(/ Copyright.*/, ''))
      : item('ffmpeg', 'ffmpeg', 'error', `Không chạy được ${FFMPEG}`, 'Cài ffmpeg (brew install ffmpeg / apt install ffmpeg) hoặc đặt biến FFMPEG; cần để ghép video và nối clip'),
    aiCheck(providerList(), s),
  ];
  if (!s.suploadEnabled) items.push(item('supload', 'SUpload', 'ok', 'Đang tắt (không tự đăng bài)'));
  else if (sup.ok) items.push(item('supload', 'SUpload', sup.warnings.length ? 'warn' : 'ok', `${sup.pages.length} Page${sup.warnings.length ? ` · ${sup.warnings.join('; ')}` : ''}`));
  else items.push(item('supload', 'SUpload', 'error', sup.errors.join('; '), `Mở SUpload ở ${sup.url} và kiểm tra Page`));
  const level = items.some(i => i.level === 'error') ? 'error' : items.some(i => i.level === 'warn') ? 'warn' : 'ok';
  return { level, at: Date.now(), items };
}
