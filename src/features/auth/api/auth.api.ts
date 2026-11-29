import { javaHttpClient } from '@/services/http/http.client';
import type { PublicTenantInfo, TenantInfo, UserContext } from '../types/auth.types';
import type {
  AuthResponseDto,
  LoginRequestDto,
  LogoutRequestDto,
  MobileAuthResponseDto,
  RefreshRequestDto,
  SelectTenantRequestDto,
  SwitchContextRequestDto,
} from './auth.dto';

export const authApi = {
  async login(request: LoginRequestDto): Promise<MobileAuthResponseDto> {
    const response = await javaHttpClient.post<MobileAuthResponseDto>(
      '/auth/mobile/login',
      request,
    );
    return response.data;
  },

  async logout(request: LogoutRequestDto): Promise<void> {
    await javaHttpClient.post('/auth/mobile/logout', request);
  },

  async refresh(request: RefreshRequestDto): Promise<MobileAuthResponseDto> {
    const response = await javaHttpClient.post<MobileAuthResponseDto>(
      '/auth/mobile/refresh',
      request,
    );
    return response.data;
  },

  async getAccount(): Promise<AuthResponseDto> {
    const response = await javaHttpClient.get<AuthResponseDto>('/auth/account');
    return response.data;
  },

  async getTenants(): Promise<TenantInfo[]> {
    const response = await javaHttpClient.get<TenantInfo[]>('/auth/tenants');
    return response.data;
  },

  async getPublicTenantByPath(path: string): Promise<PublicTenantInfo> {
    const response = await javaHttpClient.get<PublicTenantInfo>(
      `/public/tenants/by-path/${encodeURIComponent(path)}`,
    );
    return response.data;
  },

  async selectTenant(request: SelectTenantRequestDto): Promise<AuthResponseDto> {
    const response = await javaHttpClient.post<AuthResponseDto>(
      '/auth/mobile/tenants/select',
      request,
    );
    return response.data;
  },

  async getContexts(): Promise<UserContext[]> {
    const response = await javaHttpClient.get<UserContext[]>('/auth/contexts');
    return response.data;
  },

  async switchContext(request: SwitchContextRequestDto): Promise<AuthResponseDto> {
    const response = await javaHttpClient.post<AuthResponseDto>(
      '/auth/switch-context',
      request,
    );
    return response.data;
  },
};
