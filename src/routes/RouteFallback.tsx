import { EmptyState } from '@/components/feedback/EmptyState';

/** Shown while the first lazy route chunk is downloading. */
export function RouteFallback() {
  return <EmptyState tone="loading" title="Đang tải trang..." />;
}
