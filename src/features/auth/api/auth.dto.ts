import type { AuthUser, TenantInfo, UserContext } from '../types/auth.types';

export type DevicePlatform = 'WEB' | 'ANDROID' | 'IOS';

export type LoginRequestDto = {
  phoneNumber: string;
  password: string;
  idDevice: string;
  fcmToken?: string | null;
  platform: DevicePlatform;
};

export type RefreshRequestDto = {
  refreshToken: string;
};

export type LogoutRequestDto = {
  refreshToken: string;
};

export type SelectTenantRequestDto = {
  tenantId: string;
};

export type SwitchContextRequestDto = {
  userPersonId: string;
};

export type AuthResponseDto = {
  accessToken?: string;
  refreshToken?: string;
  user: AuthUser;
  activeTenant: TenantInfo | null;
  availableTenants: TenantInfo[];
  requiresTenantSelection: boolean;
  activeContext: UserContext | null;
  availableContexts: UserContext[];
  requiresContextSelection: boolean;
};

export type MobileAuthResponseDto = AuthResponseDto & {
  accessToken: string;
  refreshToken: string;
};
