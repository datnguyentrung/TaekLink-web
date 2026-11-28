import { STORAGE_KEYS } from '@/constants/storage.constants';
import { queryClient } from '@/lib/query-client';
import { configureHttpClients } from '@/services/http/http.client';
import { localStorageService } from '@/services/storage/local-storage.service';
import { authApi } from '../api/auth.api';
import type {
  AuthResponseDto,
  MobileAuthResponseDto,
  SelectTenantRequestDto,
  SwitchContextRequestDto,
} from '../api/auth.dto';
import { useAuthStore } from '../stores/auth.store';
import { supabaseAuthService } from './supabase-auth.service';
import type { AuthSnapshot, AuthTokens, TenantInfo, UserContext } from '../types/auth.types';

const DEMO_TENANTS: TenantInfo[] = [
  {
    tenantId: 'vq-main-01',
    code: 'TKD_VAN_QUAN',
    name: 'CLB Taekwondo Văn Quán - Cơ sở Hà Đông',
    status: 'ACTIVE',
  },
  {
    tenantId: 'vq-branch-02',
    code: 'TKD_MO_LAO',
    name: 'CLB Taekwondo Văn Quán - Cơ sở Mỗ Lao',
    status: 'ACTIVE',
  },
];

const DEMO_CONTEXTS: UserContext[] = [
  {
    userPersonId: 'ctx-manager-01',
    personId: 'person-01',
    relationshipType: 'MANAGER',
    personCode: 'VQT_ADMIN_01',
    displayName: 'Đạt Nguyễn (Quản trị & HLV)',
    gender: true,
    faceImagePath: null,
  },
  {
    userPersonId: 'ctx-guardian-02',
    personId: 'person-02',
    relationshipType: 'GUARDIAN',
    personCode: 'VQ_PH_108',
    displayName: 'Phụ huynh bé Nguyễn Minh Khang',
    gender: true,
    faceImagePath: null,
  },
  {
    userPersonId: 'ctx-student-03',
    personId: 'person-03',
    relationshipType: 'OWNER',
    personCode: 'VQ_HV_205',
    displayName: 'Học viên Đai Đỏ - Nguyễn Minh Khang',
    gender: true,
    faceImagePath: null,
  },
];

let detachHttpInterceptors: (() => void) | null = null;
let bootstrapPromise: Promise<void> | null = null;

function toSnapshot(response: AuthResponseDto): AuthSnapshot {
  return {
    user: response.user,
    activeTenant: response.activeTenant ?? null,
    availableTenants: response.availableTenants ?? [],
    requiresTenantSelection: response.requiresTenantSelection ?? !response.activeTenant,
    activeContext: response.activeContext,
    availableContexts: response.availableContexts ?? [],
    requiresContextSelection: response.requiresContextSelection,
  };
}

function saveSessionToStorage(
  response: AuthResponseDto,
  tokens: AuthTokens,
  isDemo = false,
): void {
  localStorageService.set(STORAGE_KEYS.AUTH_TOKENS, { ...tokens, isDemo });
  localStorageService.set(STORAGE_KEYS.AUTH_SNAPSHOT, toSnapshot(response));
  useAuthStore.getState().applyResponse(response, tokens.accessToken, isDemo);
}

export const authService = {
  initInterceptors(): () => void {
    if (detachHttpInterceptors) {
      return detachHttpInterceptors;
    }

    detachHttpInterceptors = configureHttpClients({
      getAccessToken: () => useAuthStore.getState().accessToken,
      getTenantId: () => useAuthStore.getState().activeTenant?.tenantId ?? null,
      getUserId: () => useAuthStore.getState().user?.userId ?? null,
      refreshAccessToken: async () => {
        const stored = localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
          STORAGE_KEYS.AUTH_TOKENS,
          null,
        );
        if (!stored?.refreshToken) return null;
        if (stored.isDemo) return stored.accessToken;
        const refreshed = await authApi.refresh({ refreshToken: stored.refreshToken });
        saveSessionToStorage(refreshed, {
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken,
        });
        return refreshed.accessToken;
      },
      onSessionInvalid: () => {
        this.clearLocalSession();
      },
    });
    return detachHttpInterceptors;
  },

  /**
   * Initialise auth exactly once before routes are rendered.  This prevents
   * route components from sending their first request before Axios can attach
   * the current access token or handle a 401 refresh.
   */
  initialize(): Promise<void> {
    this.initInterceptors();
    bootstrapPromise ??= Promise.all([this.bootstrap(), supabaseAuthService.initialize()]).then(() => undefined);
    return bootstrapPromise;
  },

  clearLocalSession(): void {
    localStorageService.remove(STORAGE_KEYS.AUTH_TOKENS);
    localStorageService.remove(STORAGE_KEYS.AUTH_SNAPSHOT);
    queryClient.clear();
    useAuthStore.getState().setAnonymous();
  },

  async bootstrap(): Promise<void> {
    const tokens = localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
      STORAGE_KEYS.AUTH_TOKENS,
      null,
    );
    const snapshot = localStorageService.get<AuthSnapshot | null>(
      STORAGE_KEYS.AUTH_SNAPSHOT,
      null,
    );

    if (!tokens || !snapshot) {
      useAuthStore.getState().setAnonymous();
      return;
    }

    useAuthStore.getState().hydrate(tokens.accessToken, snapshot, Boolean(tokens.isDemo));

    if (tokens.isDemo) {
      return;
    }

    try {
      const account = await authApi.getAccount();
      const latestTokens =
        localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
          STORAGE_KEYS.AUTH_TOKENS,
          tokens,
        ) ?? tokens;
      saveSessionToStorage(account, latestTokens, false);
    } catch {
      // Keep hydrated local snapshot if offline
    }
  },

  async login(input: { phoneNumber: string; password: string }): Promise<AuthResponseDto> {
    const idDevice = localStorageService.getOrCreateDeviceId();
    const response: MobileAuthResponseDto = await authApi.login({
      phoneNumber: input.phoneNumber.trim(),
      password: input.password,
      idDevice,
      platform: 'WEB',
    });
    saveSessionToStorage(
      response,
      {
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
      },
      false,
    );
    return response;
  },

  /**
   * Luồng đăng nhập trải nghiệm nhanh (khi chưa bật Java Backend cục bộ)
   * vẫn mô phỏng đầy đủ 2 bước: Chọn Trung tâm (Tenant) -> Chọn Hồ sơ (Context).
   */
  loginDemoAccount(phoneNumber = '0900000001'): AuthResponseDto {
    const demoResponse: MobileAuthResponseDto = {
      accessToken: `demo-jwt-token-${Date.now()}`,
      refreshToken: `demo-refresh-token-${Date.now()}`,
      user: {
        userId: 'user-vq-admin-01',
        phoneNumber,
        status: 'ACTIVE',
        roles: ['SUPER_ADMIN', 'ROLE_HEAD_COACH', 'ROLE_MANAGER_SENIOR'],
        permissions: ['KNOWLEDGE_WRITE', 'KNOWLEDGE_READ', 'KNOWLEDGE_REVIEW', 'KNOWLEDGE_PUBLISH'],
      },
      activeTenant: DEMO_TENANTS[0],
      availableTenants: DEMO_TENANTS,
      requiresTenantSelection: false,
      activeContext: null,
      availableContexts: DEMO_CONTEXTS,
      requiresContextSelection: true,
    };

    saveSessionToStorage(
      demoResponse,
      {
        accessToken: demoResponse.accessToken,
        refreshToken: demoResponse.refreshToken,
      },
      true,
    );
    return demoResponse;
  },

  async selectTenant(request: SelectTenantRequestDto): Promise<AuthResponseDto> {
    const state = useAuthStore.getState();
    const storedTokens = localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
      STORAGE_KEYS.AUTH_TOKENS,
      null,
    );

    if (state.isDemoSession || storedTokens?.isDemo) {
      const picked =
        state.availableTenants.find((t) => t.tenantId === request.tenantId) ??
        DEMO_TENANTS[0];
      const nextResponse: AuthResponseDto = {
        accessToken: state.accessToken ?? `demo-jwt-${Date.now()}`,
        user: state.user!,
        activeTenant: picked,
        availableTenants: state.availableTenants,
        requiresTenantSelection: false,
        activeContext: state.activeContext,
        availableContexts: state.availableContexts.length > 0 ? state.availableContexts : DEMO_CONTEXTS,
        requiresContextSelection: !state.activeContext,
      };
      saveSessionToStorage(
        nextResponse,
        {
          accessToken: nextResponse.accessToken!,
          refreshToken: storedTokens?.refreshToken ?? 'demo-refresh',
        },
        true,
      );
      return nextResponse;
    }

    const response = await authApi.selectTenant(request);
    const nextAccessToken = response.accessToken ?? state.accessToken ?? '';
    saveSessionToStorage(
      response,
      {
        accessToken: nextAccessToken,
        refreshToken: storedTokens?.refreshToken ?? '',
      },
      false,
    );
    return response;
  },

  async switchContext(request: SwitchContextRequestDto): Promise<AuthResponseDto> {
    const state = useAuthStore.getState();
    const storedTokens = localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
      STORAGE_KEYS.AUTH_TOKENS,
      null,
    );

    if (state.isDemoSession || storedTokens?.isDemo) {
      const picked =
        state.availableContexts.find((c) => c.userPersonId === request.userPersonId) ??
        DEMO_CONTEXTS[0];
      const nextResponse: AuthResponseDto = {
        accessToken: state.accessToken ?? `demo-jwt-${Date.now()}`,
        user: state.user!,
        activeTenant: state.activeTenant ?? DEMO_TENANTS[0],
        availableTenants: state.availableTenants.length > 0 ? state.availableTenants : DEMO_TENANTS,
        requiresTenantSelection: false,
        activeContext: picked,
        availableContexts: state.availableContexts.length > 0 ? state.availableContexts : DEMO_CONTEXTS,
        requiresContextSelection: false,
      };
      saveSessionToStorage(
        nextResponse,
        {
          accessToken: nextResponse.accessToken!,
          refreshToken: storedTokens?.refreshToken ?? 'demo-refresh',
        },
        true,
      );
      return nextResponse;
    }

    const response = await authApi.switchContext(request);
    const nextAccessToken = response.accessToken ?? state.accessToken ?? '';
    saveSessionToStorage(
      response,
      {
        accessToken: nextAccessToken,
        refreshToken: storedTokens?.refreshToken ?? '',
      },
      false,
    );
    return response;
  },

  async logout(): Promise<void> {
    if (useAuthStore.getState().provider === 'supabase') {
      try {
        await supabaseAuthService.logout();
      } finally {
        queryClient.clear();
      }
      return;
    }

    const storedTokens = localStorageService.get<(AuthTokens & { isDemo?: boolean }) | null>(
      STORAGE_KEYS.AUTH_TOKENS,
      null,
    );
    try {
      if (storedTokens?.refreshToken && !storedTokens.isDemo) {
        await authApi.logout({ refreshToken: storedTokens.refreshToken });
      }
    } catch {
      // Ignore network error on logout
    } finally {
      this.clearLocalSession();
    }
  },
};
