// What changed between two server states that is worth telling the user (unit-tested in test/notify.test.mjs).
// Shown as a toast and, when allowed, as a desktop notification from this browser; nothing leaves the machine.
import type { AppState } from './types';

export interface Notice {
  /** stable id: the same event never notifies twice */
  id: string;
  title: string;
  body: string;
  level: 'success' | 'error' | 'info';
}

type Snap = Pick<AppState, 'campaigns' | 'storyboards' | 'accounts'>;

export function diffNotices(prev: Snap | null, next: Snap): Notice[] {
  if (!prev) return []; // first load: only changes from now on
  const out: Notice[] = [];

  const oldAccs = new Map((prev.accounts ?? []).map(a => [a.id, a]));
  const many = (next.accounts ?? []).length > 1;
  for (const a of next.accounts ?? []) {
    if (a.status === 'expired' && oldAccs.get(a.id)?.status !== 'expired')
      out.push({
        id: `cookie-${a.id}-${a.checked}`, level: 'error',
        title: many ? `Cookie muse.ai hết hạn: ${a.name}` : 'Cookie muse.ai hết hạn',
        body: many ? 'Job của tài khoản này đang chờ. Bấm Cập nhật cookie để chạy tiếp.' : 'Hàng đợi đã dừng. Bấm Cập nhật cookie để chạy tiếp.',
      });
  }

  const oldCamps = new Map((prev.campaigns ?? []).map(c => [c.id, c]));
  for (const c of next.campaigns ?? []) {
    const was = oldCamps.get(c.id)?.status;
    if (was === c.status || !was) continue;
    const made = c.items.filter(i => i.status === 'created').length;
    if (c.status === 'done')
      out.push({ id: `camp-done-${c.id}-${c.finishedAt}`, level: 'success', title: `Chiến dịch “${c.name}” đã viết xong`, body: `${made}/${c.items.length} kịch bản đã tạo, video đang render trong hàng đợi.` });
    if (c.status === 'error')
      out.push({ id: `camp-err-${c.id}-${c.finishedAt}`, level: 'error', title: `Chiến dịch “${c.name}” lỗi`, body: c.error ?? '' });
  }

  const oldSbs = new Map((prev.storyboards ?? []).map(s => [s.id, s]));
  for (const s of next.storyboards ?? []) {
    const o = oldSbs.get(s.id);
    if (!o) continue;
    if (s.final && s.final !== o.final)
      out.push({ id: `final-${s.id}-${s.final}`, level: 'success', title: 'Video đã ghép xong', body: s.title });
    if (s.supload?.status === 'error' && o.supload?.status !== 'error')
      out.push({ id: `sup-${s.id}-${s.supload.at}`, level: 'error', title: 'Đăng SUpload lỗi', body: `${s.title}: ${s.supload.error ?? ''}` });
    if (s.supload?.status === 'sent' && o.supload?.status !== 'sent')
      out.push({ id: `sent-${s.id}-${s.supload.at}`, level: 'info', title: s.supload.postAt ? `Đã hẹn đăng ${s.supload.postAt.replace('T', ' ')}` : 'Đã đăng qua SUpload', body: s.title });
  }
  return out;
}
