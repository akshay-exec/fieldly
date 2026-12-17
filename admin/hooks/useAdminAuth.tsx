'use client';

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

import { isSupabaseConfigured } from '@/lib/env';
import {
  fetchMyProfile,
  getCurrentSession,
  signInWithEmail,
  signOut as signOutService,
  subscribeToAuthChanges,
} from '@/services/auth';
import type { ProfileRecord } from '@/types';

interface AdminAuthContextValue {
  session: Session | null;
  profile: ProfileRecord | null;
  profileError: string | null;
  isLoading: boolean;
  isConfigured: boolean;
  isAdmin: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    try {
      const next = await fetchMyProfile(userId);
      setProfile(next);
      setProfileError(next ? null : `No row found in public.profiles for user ID ${userId}.`);
    } catch (err) {
      setProfile(null);
      setProfileError(err instanceof Error ? err.message : 'Unable to load profile.');
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      if (!isSupabaseConfigured) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        const initial = await getCurrentSession();
        if (!active) return;
        setSession(initial);
        if (initial?.user.id) {
          await loadProfile(initial.user.id);
        }
      } catch (err) {
        if (active) {
          setSession(null);
          setProfile(null);
          setProfileError(err instanceof Error ? err.message : 'Unable to read session.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void bootstrap();

    const subscription = subscribeToAuthChanges((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user.id) {
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setProfileError(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setProfileError(null);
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
    setProfileError(null);
  }, []);

  const currentUserId = session?.user.id ?? null;

  const refreshProfile = useCallback(async () => {
    if (currentUserId) {
      await loadProfile(currentUserId);
    }
  }, [loadProfile, currentUserId]);

  const isAdmin = Boolean(profile?.is_active && profile?.role === 'admin');

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      session,
      profile,
      profileError,
      isLoading,
      isConfigured: isSupabaseConfigured,
      isAdmin,
      signIn,
      signOut,
      refreshProfile,
    }),
    [session, profile, profileError, isLoading, isAdmin, signIn, signOut, refreshProfile],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider.');
  return ctx;
}
