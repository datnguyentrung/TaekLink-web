import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';

/** Covers a page chunk that no longer loads, for example after a new deployment. */
export function RouteError() {
  return (
    <EmptyState
      tone="error"
      title="Không tải được trang"
      description="Ứng dụng có thể vừa được cập nhật. Hãy tải lại trang."
      action={<Button onClick={() => window.location.reload()}>Tải lại</Button>}
    />
  );
}
