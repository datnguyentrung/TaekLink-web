import type { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import type { AuthInterceptorHooks } from './http.types';

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshPromise: Promise<string | null> | null = null;

export function attachJavaInterceptors(
  client: AxiosInstance,
  hooks: AuthInterceptorHooks,
): () => void {
  const reqId = client.interceptors.request.use((config) => {
    const token = hooks.getAccessToken();
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const tenantId = hooks.getTenantId?.();
    if (tenantId && !config.headers['X-Tenant-Id']) {
      config.headers['X-Tenant-Id'] = tenantId;
    }
    return config;
  });

  const resId = client.interceptors.response.use(
    (res) => res,
    async (error: AxiosError) => {
      const original = error.config as RetriableConfig | undefined;
      if (!original || error.response?.status !== 401 || original._retry) {
        return Promise.reject(error);
      }

      const url = original.url ?? '';
      if (url.includes('/auth/mobile/login') || url.includes('/auth/mobile/refresh')) {
        return Promise.reject(error);
      }

      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = hooks.refreshAccessToken().finally(() => {
            refreshPromise = null;
          });
        }
        const nextToken = await refreshPromise;
        if (!nextToken) {
          hooks.onSessionInvalid();
          return Promise.reject(error);
        }
        original.headers.Authorization = `Bearer ${nextToken}`;
        return client(original);
      } catch (refreshErr) {
        hooks.onSessionInvalid();
        return Promise.reject(refreshErr);
      }
    },
  );

  return () => {
    client.interceptors.request.eject(reqId);
    client.interceptors.response.eject(resId);
  };
}

