import { cn } from '@/lib/utils';
import type { Account } from '@/lib/types';

export const ACCOUNT_STATUS = {
  ok: { label: 'Đã đăng nhập muse.ai', short: 'Đã đăng nhập', dot: 'bg-success' },
  expired: { label: 'Cookie hết hạn', short: 'Cookie hết hạn', dot: 'bg-destructive' },
  unknown: { label: 'Chưa kiểm tra', short: 'Chưa kiểm tra', dot: 'bg-warning' },
} as const;

export const StatusDot = ({ status }: { status: Account['status'] }) => (
  <span className={cn('size-2 shrink-0 rounded-full', ACCOUNT_STATUS[status].dot, status === 'ok' && 'shadow-[0_0_0_3px] shadow-success/20')} />
);
