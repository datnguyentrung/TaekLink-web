import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { envConfig } from '@/config/env.config';

let client: SupabaseClient | null | undefined;

function hasValidSupabaseConfiguration(): boolean {
  if (!envConfig.supabaseUrl || !envConfig.supabasePublishableKey) return false;

  try {
    const url = new URL(envConfig.supabaseUrl);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * A single optional client keeps Supabase's persisted session separate from the
 * Java API tokens. Missing local configuration simply disables social sign-in.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  if (!hasValidSupabaseConfiguration()) {
    client = null;
    return client;
  }

  try {
    client = createClient(envConfig.supabaseUrl, envConfig.supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  } catch {
    client = null;
  }
  return client;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
}
