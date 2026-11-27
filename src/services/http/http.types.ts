export type AuthInterceptorHooks = {
  getAccessToken: () => string | null;
  getTenantId?: () => string | null;
  getUserId?: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
  onSessionInvalid: () => void;
};
