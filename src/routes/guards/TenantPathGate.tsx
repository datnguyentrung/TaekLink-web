import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet, useNavigate, useParams } from 'react-router-dom';
import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import { STORAGE_KEYS } from '@/constants/storage.constants';
import { localStorageService } from '@/services/storage/local-storage.service';
import { sessionStorageService } from '@/services/storage/session-storage.service';
import { routeAfterGoogleLogin } from '@/features/auth/utils/auth.utils';
import { authApi, authService, useAuthStore } from '@/features/auth';
import type { PublicTenantInfo } from '@/features/auth/types/auth.types';
import { Button } from '@/components/ui/Button';

export function RootRedirect() {
  const authStatus = useAuthStore((state) => state.status);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const supabaseUser = useAuthStore((state) => state.supabaseUser);

  if (authStatus === 'bootstrapping') {
    return (
      <div role="status" aria-live="polite" style={{ padding: 24, textAlign: 'center' }}>
        Đang khôi phục phiên đăng nhập...
      </div>
    );
  }

  if (activeTenant?.path) {
    return <Navigate to={tenantRoutes.root(activeTenant.path)} replace />;
  }

  const googleChatPath = supabaseUser ? routeAfterGoogleLogin() : ROUTES.ROOT;
  if (googleChatPath !== ROUTES.ROOT) return <Navigate to={googleChatPath} replace />;

  return <Navigate to={ROUTES.LOGIN} replace />;
}

export function TenantPathGate() {
  const { tenantPath } = useParams<{ tenantPath: string }>();
  const navigate = useNavigate();
  const authStatus = useAuthStore((state) => state.status);
  const activeTenant = useAuthStore((state) => state.activeTenant);
  const availableTenants = useAuthStore((state) => state.availableTenants);
  const [isSwitchingTenant, setIsSwitchingTenant] = useState(false);
  const attemptedSwitchRef = useRef<string | null>(null);

  const normalizedPath = (tenantPath ?? '').trim().toLowerCase();

  const skipAuth = import.meta.env.VITE_SKIP_AUTH !== 'false';

  const {
    data: publicTenant,
    isLoading,
    isError,
  } = useQuery<PublicTenantInfo>({
    queryKey: ['publicTenantByPath', normalizedPath],
    queryFn: () => authApi.getPublicTenantByPath(normalizedPath),
    enabled: Boolean(normalizedPath) && !skipAuth,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (publicTenant?.status === 'ACTIVE' && publicTenant.path) {
      sessionStorageService.set(STORAGE_KEYS.AUTH_TENANT_PATH, publicTenant.path);
      localStorageService.set(STORAGE_KEYS.AUTH_TENANT_PATH, publicTenant.path);
    }
  }, [publicTenant]);

  useEffect(() => {
    if (
      authStatus !== 'authenticated' ||
      !publicTenant ||
      publicTenant.status !== 'ACTIVE' ||
      activeTenant?.tenantId === publicTenant.tenantId
    ) {
      return;
    }

    const hasMembership = availableTenants.some(
      (tenant) => tenant.tenantId === publicTenant.tenantId,
    );
    if (!hasMembership || attemptedSwitchRef.current === publicTenant.tenantId) {
      return;
    }

    attemptedSwitchRef.current = publicTenant.tenantId;
    setIsSwitchingTenant(true);
    void authService
      .selectTenant({ tenantId: publicTenant.tenantId })
      .catch(() => {
        // Fallback to guest mode if tenant switch fails
      })
      .finally(() => {
        setIsSwitchingTenant(false);
      });
  }, [activeTenant?.tenantId, authStatus, availableTenants, publicTenant]);

  if (skipAuth) {
    const fallbackTenant: PublicTenantInfo = {
      tenantId: normalizedPath || 'default-tenant',
      name: normalizedPath || 'TaekLink Workspace',
      path: normalizedPath || 'default',
      status: 'ACTIVE',
    };
    return <Outlet context={{ publicTenant: publicTenant ?? fallbackTenant }} />;
  }

  if (authStatus === 'bootstrapping' || isLoading || isSwitchingTenant) {
    return (
      <div role="status" aria-live="polite" style={{ padding: 24, textAlign: 'center' }}>
        Đang kiểm tra đường dẫn trung tâm...
      </div>
    );
  }

  if (!normalizedPath || isError || !publicTenant || publicTenant.status !== 'ACTIVE') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
        }}
      >
        <p style={{ fontSize: 16, maxWidth: 460 }}>
          Không tồn tại cơ sở này, vui lòng nhập lại đường dẫn hoặc bổ sung mã trung tâm
        </p>
        <Button onClick={() => navigate(ROUTES.LOGIN)}>Đăng nhập</Button>
      </div>
    );
  }

  return <Outlet context={{ publicTenant }} />;
}
