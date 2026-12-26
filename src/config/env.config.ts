export const envConfig = {
  appName: import.meta.env.VITE_APP_NAME ?? 'TaekLink AI Workspace',
  javaApiUrl: (import.meta.env.VITE_JAVA_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/+$/, ''),
  agentApiUrl: (import.meta.env.VITE_AGENT_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '').replace(/\/api\/v1$/, ''),
  defaultTenantId: import.meta.env.VITE_DEFAULT_TENANT_ID ?? 'default-tenant',
  apiTimeoutMs: Number(import.meta.env.VITE_API_TIMEOUT_MS ?? 30000),
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL?.trim() ?? '',
  supabasePublishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '',
  motionWsUrl: import.meta.env.VITE_MOTION_WS_URL?.trim() ?? '',
} as const;
