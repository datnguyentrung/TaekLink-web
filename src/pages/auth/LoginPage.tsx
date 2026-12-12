import { Navigate } from 'react-router-dom';
import { LoginForm, selectIsChatAuthenticated, useAuthStore } from '@/features/auth';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { routeAfterGoogleLogin } from '@/features/auth/utils/auth.utils';

export default function LoginPage() {
  const isAuthenticated = useAuthStore(selectIsChatAuthenticated);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const provider = useAuthStore((state) => state.provider);
  const target = activeTenant?.path ? tenantRoutes.root(activeTenant.path)
    : provider === 'legacy' ? ROUTES.CONTEXT_SELECT : routeAfterGoogleLogin();
  if (isAuthenticated && target !== ROUTES.ROOT) return <Navigate to={target} replace />;
  return <LoginForm />;
}
