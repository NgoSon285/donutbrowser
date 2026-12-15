import { Ban, CheckCircle2, CircleDashed, Loader2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { JobStatus } from '@/lib/types';

const MAP = {
  pending: { label: 'Chờ', variant: 'outline', Icon: CircleDashed },
  running: { label: 'Đang chạy', variant: 'info', Icon: Loader2 },
  done: { label: 'Xong', variant: 'success', Icon: CheckCircle2 },
  failed: { label: 'Lỗi', variant: 'destructive', Icon: XCircle },
  cancelled: { label: 'Đã huỷ', variant: 'warning', Icon: Ban },
} as const;

export function StatusBadge({ status }: { status: JobStatus }) {
  const { label, variant, Icon } = MAP[status];
  return (
    <Badge variant={variant}>
      <Icon className={status === 'running' ? 'animate-spin' : ''} />
      {label}
    </Badge>
  );
}
