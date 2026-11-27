import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { useAuthStore } from '@/features/auth';

export function AuthGuard({
  children,
  requireAuth = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const authStatus = useAuthStore((state) => state.status);

  if (!requireAuth) return <>{children}</>;

  if (authStatus === 'bootstrapping') {
    return <div role="status" aria-live="polite">Đang khôi phục phiên đăng nhập...</div>;
  }

  if (authStatus === 'selecting-tenant' || authStatus === 'selecting-context') {
    return <Navigate to={ROUTES.CONTEXT_SELECT} replace />;
  }

  if (authStatus !== 'authenticated') {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }

  return <>{children}</>;
}
