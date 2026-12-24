import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ROUTES } from '@/constants/route.constants';
import { useAuthStore } from '@/features/auth';

export function AuthGuard({
  children,
  requireAuth = false,
  allowSupabase = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
  allowSupabase?: boolean;
}) {
  const authStatus = useAuthStore((state) => state.status);
  const provider = useAuthStore((state) => state.provider);

  // Cho phép vào thẳng giao diện không cần xác thực backend (tắt bằng VITE_SKIP_AUTH=false)
  if (!requireAuth || import.meta.env.VITE_SKIP_AUTH !== 'false') return <>{children}</>;

  if (authStatus === 'bootstrapping') {
    return <EmptyState tone="loading" title="Đang khôi phục phiên đăng nhập..." />;
  }

  if (allowSupabase && provider === 'supabase') {
    return <>{children}</>;
  }

  if (authStatus === 'selecting-tenant' || authStatus === 'selecting-context') {
    return <Navigate to={ROUTES.CONTEXT_SELECT} replace />;
  }

  if (authStatus !== 'authenticated') {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }

  return <>{children}</>;
}
