import { useAuthStore } from '@/features/auth/stores/auth.store';
import { javaHttpClient } from '@/services/http/http.client';

const GUEST_STORAGE_PREFIX = 'taeklink.web.chat.guest.';
const REFRESH_SKEW_MS = 120_000;

type StoredGuestSession = {
  tenantId: string;
  guestId: string;
  guestToken: string;
  expiresAt: string;
};

type CachedUserChatToken = {
  tenantId: string;
  userId: string;
  chatToken: string;
  expiresAtMs: number;
};

let cachedUserToken: CachedUserChatToken | null = null;
const inflightGuestPromises = new Map<string, Promise<StoredGuestSession>>();
let inflightUserPromise: Promise<CachedUserChatToken> | null = null;

function guestStorageKey(tenantId: string): string {
  return `${GUEST_STORAGE_PREFIX}${tenantId}`;
}

export function getStoredGuestSession(tenantId: string): StoredGuestSession | null {
  if (!tenantId) return null;
  try {
    const raw = window.localStorage.getItem(guestStorageKey(tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGuestSession;
    if (!parsed?.guestToken || !parsed?.expiresAt) return null;
    if (new Date(parsed.expiresAt).getTime() <= Date.now() + REFRESH_SKEW_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getStoredGuestToken(tenantId: string): string | null {
  return getStoredGuestSession(tenantId)?.guestToken ?? null;
}

export function clearStoredGuestToken(tenantId: string): void {
  if (!tenantId) return;
  try {
    window.localStorage.removeItem(guestStorageKey(tenantId));
  } catch {
    // ignore storage errors
  }
}

export function clearCachedUserChatToken(): void {
  cachedUserToken = null;
  inflightUserPromise = null;
}

export async function ensureGuestSession(
  tenantPath: string,
  tenantId: string,
): Promise<StoredGuestSession> {
  const existing = getStoredGuestSession(tenantId);
  if (existing) {
    return existing;
  }
  const inflight = inflightGuestPromises.get(tenantId);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    let previousToken: string | undefined;
    try {
      const raw = window.localStorage.getItem(guestStorageKey(tenantId));
      if (raw) {
        previousToken = (JSON.parse(raw) as StoredGuestSession).guestToken;
      }
    } catch {
      previousToken = undefined;
    }

    const response = await javaHttpClient.post<StoredGuestSession>(
      `/public/tenants/${encodeURIComponent(tenantPath)}/chat/guest-session`,
      previousToken ? { guestToken: previousToken } : {},
    );
    const data = response.data;
    try {
      window.localStorage.setItem(guestStorageKey(tenantId), JSON.stringify(data));
    } catch {
      // ignore storage errors
    }
    return data;
  })().finally(() => {
    inflightGuestPromises.delete(tenantId);
  });

  inflightGuestPromises.set(tenantId, promise);
  return promise;
}

export async function getUserChatToken(tenantId: string): Promise<string> {
  if (
    cachedUserToken &&
    cachedUserToken.tenantId === tenantId &&
    cachedUserToken.expiresAtMs > Date.now() + REFRESH_SKEW_MS
  ) {
    return cachedUserToken.chatToken;
  }
  if (inflightUserPromise) {
    const token = await inflightUserPromise;
    return token.chatToken;
  }

  inflightUserPromise = (async () => {
    const response = await javaHttpClient.post<{
      tenantId: string;
      userId: string;
      chatToken: string;
      expiresAt: string;
    }>('/chat/session-token');
    const record: CachedUserChatToken = {
      tenantId: response.data.tenantId,
      userId: response.data.userId,
      chatToken: response.data.chatToken,
      expiresAtMs: new Date(response.data.expiresAt).getTime(),
    };
    cachedUserToken = record;
    return record;
  })().finally(() => {
    inflightUserPromise = null;
  });

  const resolved = await inflightUserPromise;
  return resolved.chatToken;
}

export async function getChatAuthHeaders(params: {
  tenantId: string;
  tenantPath: string;
  isAuthenticated: boolean;
  accessToken?: string | null;
}): Promise<Record<string, string>> {
  const { tenantId, tenantPath, isAuthenticated, accessToken } = params;
  const headers: Record<string, string> = {
    'X-Tenant-Id': tenantId,
  };

  if (isAuthenticated && useAuthStore.getState().provider === 'supabase') {
    const token = useAuthStore.getState().supabaseAccessToken;
    if (!token) throw new Error('Phiên Google đã hết hạn. Vui lòng đăng nhập lại.');
    return { ...headers, Authorization: `Bearer ${token}`, 'X-Auth-Provider': 'supabase' };
  }
  if (isAuthenticated && accessToken) {
    const userToken = await getUserChatToken(tenantId);
    headers['X-Chat-User-Token'] = userToken;
    headers.Authorization = `Bearer ${accessToken}`;
    return headers;
  }

  if (tenantPath) {
    const guest = await ensureGuestSession(tenantPath, tenantId);
    headers['X-Tenant-Id'] = guest.tenantId;
    headers['X-Guest-Token'] = guest.guestToken;
  }
  return headers;
}
