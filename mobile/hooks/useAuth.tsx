import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';

import {
  fetchMyProfile,
  getCurrentSession,
  signInWithEmail,
  signOut as signOutService,
  subscribeToAuthChanges,
} from '@/services/auth';
import { isSupabaseConfigured } from '@/lib/env';
import type { ProfileRecord } from '@/types';

interface AuthContextValue {
  session: Session | null;
  profile: ProfileRecord | null;
  isLoading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const loadProfile = useCallback(async (userId: string) => {
    try {
      const nextProfile = await fetchMyProfile(userId);
      setProfile(nextProfile);
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      if (!isSupabaseConfigured) {
        if (active) {
          setIsLoading(false);
        }
        return;
      }

      try {
        const initialSession = await getCurrentSession();
        if (!active) return;

        setSession(initialSession);
        if (initialSession?.user.id) {
          await loadProfile(initialSession.user.id);
        }
      } catch {
        if (active) {
          setSession(null);
          setProfile(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    bootstrap();

    const subscription = subscribeToAuthChanges((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user.id) {
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const nextSession = await signInWithEmail(email, password);
      setSession(nextSession);
      await loadProfile(nextSession.user.id);
    },
    [loadProfile],
  );

  const signOut = useCallback(async () => {
    await signOutService();
    setSession(null);
    setProfile(null);
  }, []);

  const currentUserId = session?.user.id ?? null;

  const refreshProfile = useCallback(async () => {
    if (currentUserId) {
      await loadProfile(currentUserId);
    }
  }, [loadProfile, currentUserId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      isLoading,
      isConfigured: isSupabaseConfigured,
      signIn,
      signOut,
      refreshProfile,
    }),
    [session, profile, isLoading, signIn, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
