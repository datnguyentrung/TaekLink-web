import { create } from 'zustand';
import type { AuthResponseDto } from '../api/auth.dto';
import type {
  AuthSnapshot,
  AuthMethod,
  AuthProvider,
  AuthStatus,
  AuthUser,
  SupabaseAuthUser,
  TenantInfo,
  UserContext,
} from '../types/auth.types';
import { deriveAuthStatus } from '../utils/auth.utils';

export type AuthState = {
  accessToken: string | null;
  user: AuthUser | null;
  activeTenant: TenantInfo | null;
  availableTenants: TenantInfo[];
  requiresTenantSelection: boolean;
  activeContext: UserContext | null;
  availableContexts: UserContext[];
  requiresContextSelection: boolean;
  status: AuthStatus;
  recoveryMessage: string | null;
  isDemoSession: boolean;
  provider: AuthProvider;
  method: AuthMethod;
  supabaseUser: SupabaseAuthUser | null;
  supabaseAccessToken: string | null;
  applyResponse: (response: AuthResponseDto, nextAccessToken?: string, isDemo?: boolean) => void;
  hydrate: (accessToken: string, snapshot: AuthSnapshot, isDemo?: boolean) => void;
  setAnonymous: () => void;
  setBootstrapping: () => void;
  setRecoverableError: (message: string) => void;
  setSupabaseUser: (user: SupabaseAuthUser | null, accessToken?: string | null) => void;
};

const EMPTY_AUTH = {
  accessToken: null,
  user: null,
  activeTenant: null,
  availableTenants: [] as TenantInfo[],
  requiresTenantSelection: false,
  activeContext: null,
  availableContexts: [] as UserContext[],
  requiresContextSelection: false,
  recoveryMessage: null,
  isDemoSession: false,
  provider: 'guest' as AuthProvider,
  method: 'guest' as AuthMethod,
  supabaseUser: null as SupabaseAuthUser | null,
  supabaseAccessToken: null as string | null,
};

export const useAuthStore = create<AuthState>()((set, get) => ({
  ...EMPTY_AUTH,
  status: 'anonymous',

  applyResponse: (response, nextAccessToken, isDemo = false) => {
    const accessToken = nextAccessToken ?? response.accessToken ?? get().accessToken;
    const activeTenant = response.activeTenant ?? null;
    const requiresTenantSelection = response.requiresTenantSelection ?? !activeTenant;
    const status = deriveAuthStatus(
      accessToken,
      response.user,
      response.activeContext,
      response.requiresContextSelection,
      activeTenant,
      requiresTenantSelection,
    );
    set({
      accessToken,
      user: response.user,
      activeTenant,
      availableTenants: response.availableTenants ?? [],
      requiresTenantSelection,
      activeContext: response.activeContext,
      availableContexts: response.availableContexts ?? [],
      requiresContextSelection: response.requiresContextSelection,
      status,
      recoveryMessage: null,
      isDemoSession: isDemo,
      provider: 'legacy',
      method: 'password',
    });
  },

  hydrate: (accessToken, snapshot, isDemo = false) => {
    const activeTenant = snapshot.activeTenant ?? null;
    const requiresTenantSelection = snapshot.requiresTenantSelection ?? !activeTenant;
    set({
      accessToken,
      user: snapshot.user,
      activeTenant,
      availableTenants: snapshot.availableTenants ?? [],
      requiresTenantSelection,
      activeContext: snapshot.activeContext,
      availableContexts: snapshot.availableContexts ?? [],
      requiresContextSelection: snapshot.requiresContextSelection,
      status: deriveAuthStatus(
        accessToken,
        snapshot.user,
        snapshot.activeContext,
        snapshot.requiresContextSelection,
        activeTenant,
        requiresTenantSelection,
      ),
      recoveryMessage: null,
      isDemoSession: isDemo,
      provider: 'legacy',
      method: 'password',
    });
  },

  setAnonymous: () =>
    set((state) => ({
      ...EMPTY_AUTH,
      status: 'anonymous',
      supabaseUser: state.supabaseUser,
      supabaseAccessToken: state.supabaseAccessToken,
      provider: state.supabaseUser ? 'supabase' : 'guest',
      method: state.supabaseUser ? 'google' : 'guest',
    })),
  setBootstrapping: () => set({ status: 'bootstrapping', recoveryMessage: null }),
  setRecoverableError: (recoveryMessage) =>
    set({ status: 'recoverable-error', recoveryMessage }),
  setSupabaseUser: (supabaseUser, supabaseAccessToken = null) =>
    set((state) => ({
      supabaseUser,
      supabaseAccessToken: supabaseUser ? supabaseAccessToken : null,
      provider: state.accessToken ? 'legacy' : supabaseUser ? 'supabase' : 'guest',
      method: state.accessToken ? 'password' : supabaseUser ? 'google' : 'guest',
    })),
}));

export const selectIsAuthenticated = (state: AuthState) =>
  state.status === 'authenticated' ||
  state.status === 'selecting-context' ||
  state.status === 'selecting-tenant';

export const selectCurrentTenantId = (state: AuthState) =>
  state.activeTenant?.tenantId ?? 'van-quan-tenant-01';

export const selectCurrentUserId = (state: AuthState) =>
  state.user?.userId ?? state.supabaseUser?.id ?? 'guest_user';

export const selectDisplayUserName = (state: AuthState) =>
  state.activeContext?.displayName ??
  state.user?.phoneNumber ??
  state.supabaseUser?.fullName ??
  state.supabaseUser?.email ??
  'Khách';

export const selectIsChatAuthenticated = (state: AuthState) =>
  selectIsAuthenticated(state) || Boolean(state.supabaseUser && state.supabaseAccessToken);

export const selectChatAccessToken = (state: AuthState) =>
  state.accessToken ?? state.supabaseAccessToken;
