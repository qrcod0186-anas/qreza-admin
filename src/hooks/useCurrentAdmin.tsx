import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase, supabaseConfigError } from '@/src/lib/supabase';
import { currentAdminService } from '@/src/services/currentAdminService';
import type { AdminAccount, AdminPermission } from '@/src/types';

export type AdminAuthState =
  | 'checking'
  | 'unauthenticated'
  | 'authenticated'
  | 'active_admin'
  | 'unauthorized'
  | 'error'
  | 'misconfigured';

interface CurrentAdminContextValue {
  authState: AdminAuthState;
  authError: string | null;
  currentAdmin: AdminAccount | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAdminSession: () => Promise<void>;
  hasPermission: (permission: AdminPermission) => boolean;
}

const CurrentAdminContext = createContext<CurrentAdminContextValue | undefined>(undefined);

export function CurrentAdminProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AdminAuthState>(
    isSupabaseConfigured ? 'checking' : 'misconfigured',
  );
  const [authError, setAuthError] = useState<string | null>(supabaseConfigError);
  const [currentAdmin, setCurrentAdmin] = useState<AdminAccount | null>(null);

  const verificationSeqRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);

  const verifySessionUser = useCallback(
    async (user: User | null, pendingState: 'checking' | 'authenticated' = 'authenticated') => {
      const seq = ++verificationSeqRef.current;

      if (!isSupabaseConfigured || !supabase) {
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthState('misconfigured');
        setAuthError(supabaseConfigError);
        return;
      }

      if (!user) {
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthState('unauthenticated');
        setAuthError(null);
        return;
      }

      // Clear any previous admin immediately when switching accounts or re-verifying a different user.
      if (activeUserIdRef.current !== user.id) {
        setCurrentAdmin(null);
      }
      activeUserIdRef.current = user.id;
      setAuthState(pendingState);
      setAuthError(null);

      const result = await currentAdminService.getCurrentAccess(user);

      // Ignore stale responses from superseded verification runs or sign-outs.
      if (verificationSeqRef.current !== seq) {
        return;
      }

      switch (result.status) {
        case 'active_admin':
          setCurrentAdmin(result.admin);
          setAuthError(null);
          setAuthState('active_admin');
          break;
        case 'unauthorized':
          setCurrentAdmin(null);
          setAuthError(
            result.reason === 'no_active_admin' ||
              result.reason === 'inactive_admin' ||
              result.reason === 'missing_role' ||
              result.reason === 'user_mismatch'
              ? null
              : result.reason,
          );
          setAuthState('unauthorized');
          break;
        case 'session_expired':
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // Best-effort local cleanup when session has expired.
          }
          if (verificationSeqRef.current !== seq) return;
          activeUserIdRef.current = null;
          setCurrentAdmin(null);
          setAuthError(result.message);
          setAuthState('unauthenticated');
          break;
        case 'error':
          setCurrentAdmin(null);
          setAuthError(result.message);
          setAuthState('error');
          break;
      }
    },
    [],
  );

  const refreshAdminSession = useCallback(async () => {
    const seq = verificationSeqRef.current;
    if (!isSupabaseConfigured || !supabase) {
      activeUserIdRef.current = null;
      setCurrentAdmin(null);
      setAuthState('misconfigured');
      setAuthError(supabaseConfigError);
      return;
    }

    setAuthState('checking');
    setAuthError(null);

    try {
      const { data, error } = await supabase.auth.getSession();
      if (verificationSeqRef.current !== seq) return;

      if (error) {
        const lower = error.message.toLowerCase();
        const isExpired =
          lower.includes('expired') ||
          lower.includes('invalid') ||
          lower.includes('refresh_token');
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthError(error.message);
        setAuthState(isExpired ? 'unauthenticated' : 'error');
        return;
      }

      await verifySessionUser(data.session?.user ?? null, 'authenticated');
    } catch (err) {
      if (verificationSeqRef.current !== seq) return;
      activeUserIdRef.current = null;
      setCurrentAdmin(null);
      setAuthError(err instanceof Error ? err.message : 'Failed to check authentication session.');
      setAuthState('error');
    }
  }, [verifySessionUser]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      activeUserIdRef.current = null;
      setCurrentAdmin(null);
      setAuthState('misconfigured');
      setAuthError(supabaseConfigError);
      return;
    }

    void refreshAdminSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT') {
        ++verificationSeqRef.current;
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthError(null);
        setAuthState('unauthenticated');
        return;
      }

      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        void verifySessionUser(session?.user ?? null, 'authenticated');
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshAdminSession, verifySessionUser]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
    await verifySessionUser(data.user, 'authenticated');
  };

  const signOut = async () => {
    ++verificationSeqRef.current;
    activeUserIdRef.current = null;
    setCurrentAdmin(null);
    setAuthError(null);
    setAuthState('unauthenticated');

    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  const hasPermission = (permission: AdminPermission): boolean => {
    if (authState !== 'active_admin' || !currentAdmin || !currentAdmin.isActive) {
      return false;
    }
    return currentAdmin.permissions.includes(permission);
  };

  return (
    <CurrentAdminContext.Provider
      value={{
        authState,
        authError,
        currentAdmin,
        signIn,
        signOut,
        refreshAdminSession,
        hasPermission,
      }}
    >
      {children}
    </CurrentAdminContext.Provider>
  );
}

export function useCurrentAdmin(): CurrentAdminContextValue {
  const ctx = useContext(CurrentAdminContext);
  if (!ctx) throw new Error('useCurrentAdmin must be used within CurrentAdminProvider');
  return ctx;
}
