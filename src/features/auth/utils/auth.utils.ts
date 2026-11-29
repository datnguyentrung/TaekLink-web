import { ROUTES, tenantRoutes } from '@/constants/route.constants';
import type { AuthResponseDto } from '../api/auth.dto';
import type { AuthStatus, AuthUser, TenantInfo, UserContext } from '../types/auth.types';

export function deriveAuthStatus(
  accessToken: string | null,
  user: AuthUser | null,
  activeContext: UserContext | null,
  requiresContextSelection: boolean,
  activeTenant: TenantInfo | null = null,
  requiresTenantSelection = false,
): Exclude<AuthStatus, 'bootstrapping' | 'recoverable-error'> {
  if (!accessToken || !user) return 'anonymous';
  if (requiresTenantSelection || !activeTenant) return 'selecting-tenant';
  if (requiresContextSelection || !activeContext) return 'selecting-context';
  return 'authenticated';
}

export function routeAfterAuthResponse(response: AuthResponseDto): string {
  if (response.requiresTenantSelection || !response.activeTenant?.path) {
    return ROUTES.CONTEXT_SELECT;
  }
  if (response.requiresContextSelection || !response.activeContext) {
    return ROUTES.CONTEXT_SELECT;
  }
  return tenantRoutes.root(response.activeTenant.path);
}

export function contextRoleLabel(context: UserContext | null): string {
  if (!context) return 'Khách truy cập';
  if (context.personCode?.startsWith('VQ_')) return 'Học viên';
  if (context.personCode?.startsWith('VQT_')) return 'Nhân viên / HLV';
  return 'Quản lý Trung tâm';
}

export function relationshipLabel(context: UserContext | null): string | null {
  if (!context?.relationshipType) return null;
  if (context.relationshipType === 'OWNER') return 'Chính chủ';
  if (context.relationshipType === 'GUARDIAN') return 'Giám hộ';
  if (context.relationshipType === 'MANAGER') return 'Quản lý';
  return context.relationshipType;
}
