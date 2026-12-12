import { useChatStore } from '@/features/chat/stores/chat.store';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase.client';
import { useAuthStore } from '../stores/auth.store';
import type { SupabaseAuthUser } from '../types/auth.types';

let unsubscribe: (() => void) | null = null;

function toSupabaseUser(user: User): SupabaseAuthUser {
  const metadata = user.user_metadata;
  return {
    id: user.id,
    email: user.email ?? null,
    fullName: metadata.full_name ?? metadata.name ?? null,
    avatarUrl: metadata.avatar_url ?? metadata.picture ?? null,
    provider: user.app_metadata.provider ?? 'google',
  };
}

function syncUser(session: Session | null): void {
  if (useAuthStore.getState().supabaseUser?.id !== session?.user.id) {
    useChatStore.getState().clearAll();
  }
  useAuthStore.getState().setSupabaseUser(session ? toSupabaseUser(session.user) : null, session?.access_token);
}

export const supabaseAuthService = {
  async initialize(): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const { data } = await supabase.auth.getSession();
      syncUser(data.session);
    } catch {
      // A broken browser storage/session must not block legacy authentication.
      syncUser(null);
    }

    if (!unsubscribe) {
      const { data: listener } = supabase.auth.onAuthStateChange(
        (_event: AuthChangeEvent, session) => {
          // Keep this callback synchronous; Supabase warns against awaiting SDK calls here.
          syncUser(session);
        },
      );
      unsubscribe = () => listener.subscription.unsubscribe();
    }
  },

  async signInWithGoogle(): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: 'openid email profile',
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
  },

  async completeCallback(): Promise<SupabaseAuthUser | null> {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    // detectSessionInUrl handles the PKCE exchange. Do not exchange the code again here.
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    syncUser(data.session);
    return data.session?.user ? toSupabaseUser(data.session.user) : null;
  },

  async logout(): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    syncUser(null);
  },

  dispose(): void {
    unsubscribe?.();
    unsubscribe = null;
  },
};
