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
  /** True only after the initial startup session check has reached a definitive state. */
  initialCheckCompleted: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAdminSession: () => Promise<void>;
  hasPermission: (permission: AdminPermission) => boolean;
}

const CurrentAdminContext = createContext<CurrentAdminContextValue | undefined>(undefined);

function isNetworkErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('econnrefused') ||
    lower.includes('offline') ||
    lower.includes('fetch') && lower.includes('error')
  );
}

function isExplicitSessionExpiredMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('bad_jwt') ||
    lower.includes('invalid refresh token') ||
    lower.includes('refresh_token_not_found') ||
    lower.includes('session_not_found') ||
    lower.includes('session expired')
  );
}

export function CurrentAdminProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AdminAuthState>(
    isSupabaseConfigured ? 'checking' : 'misconfigured',
  );
  const [authError, setAuthError] = useState<string | null>(supabaseConfigError);
  const [currentAdmin, setCurrentAdmin] = useState<AdminAccount | null>(null);
  const [initialCheckCompleted, setInitialCheckCompleted] = useState<boolean>(
    !isSupabaseConfigured,
  );

  const verificationSeqRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  const authStateRef = useRef<AdminAuthState>(
    isSupabaseConfigured ? 'checking' : 'misconfigured',
  );
  const bootStartedRef = useRef(false);

  const applyAuthState = useCallback((next: AdminAuthState) => {
    authStateRef.current = next;
    setAuthState(next);
  }, []);

  const verifySessionUser = useCallback(
    async (
      user: User | null,
      options: {
        pendingState?: 'checking' | 'authenticated';
        seq?: number;
        silentBackground?: boolean;
      } = {},
    ) => {
      const seq = options.seq ?? ++verificationSeqRef.current;
      const pendingState = options.pendingState ?? 'authenticated';
      const silentBackground = Boolean(options.silentBackground);

      if (!isSupabaseConfigured || !supabase) {
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthError(supabaseConfigError);
        applyAuthState('misconfigured');
        setInitialCheckCompleted(true);
        return;
      }

      if (!user) {
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthError(null);
        applyAuthState('unauthenticated');
        setInitialCheckCompleted(true);
        return;
      }

      const isSameActiveAdmin =
        silentBackground &&
        activeUserIdRef.current === user.id &&
        authStateRef.current === 'active_admin';

      // Clear any previous admin immediately when switching accounts or running a foreground check.
      if (activeUserIdRef.current !== user.id) {
        setCurrentAdmin(null);
      }
      activeUserIdRef.current = user.id;

      if (!isSameActiveAdmin) {
        applyAuthState(pendingState);
        setAuthError(null);
      }

      const result = await currentAdminService.getCurrentAccess(user);

      // Ignore stale responses from superseded verification runs or sign-outs.
      if (verificationSeqRef.current !== seq) {
        return;
      }

      switch (result.status) {
        case 'active_admin':
          setCurrentAdmin(result.admin);
          setAuthError(null);
          applyAuthState('active_admin');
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
          applyAuthState('unauthorized');
          break;
        case 'session_expired':
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // Best-effort local cleanup only when server explicitly reports session expiry.
          }
          if (verificationSeqRef.current !== seq) return;
          activeUserIdRef.current = null;
          setCurrentAdmin(null);
          setAuthError(result.message);
          applyAuthState('unauthenticated');
          break;
        case 'error':
          // Never sign out or clear stored session on network/transient verification errors.
          if (isSameActiveAdmin) {
            // Keep the already-verified admin session active during a transient background refresh outage.
            return;
          }
          setCurrentAdmin(null);
          setAuthError(result.message);
          applyAuthState('error');
          break;
      }

      setInitialCheckCompleted(true);
    },
    [applyAuthState],
  );

  const refreshAdminSession = useCallback(async () => {
    // Always advance sequence BEFORE calling getSession() so older in-flight checks cannot win.
    const seq = ++verificationSeqRef.current;

    if (!isSupabaseConfigured || !supabase) {
      activeUserIdRef.current = null;
      setCurrentAdmin(null);
      setAuthError(supabaseConfigError);
      applyAuthState('misconfigured');
      setInitialCheckCompleted(true);
      return;
    }

    applyAuthState('checking');
    setAuthError(null);

    try {
      const { data, error } = await supabase.auth.getSession();
      if (verificationSeqRef.current !== seq) return;

      if (error) {
        const message = error.message ?? 'Failed to check authentication session.';
        const isOfflineOrNetwork = isNetworkErrorMessage(message);
        const isExpired = !isOfflineOrNetwork && isExplicitSessionExpiredMessage(message);

        if (isExpired) {
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // Best-effort local cleanup on confirmed expired session.
          }
          if (verificationSeqRef.current !== seq) return;
          activeUserIdRef.current = null;
          setCurrentAdmin(null);
          setAuthError(message);
          applyAuthState('unauthenticated');
        } else {
          // Preserve stored session on offline/network/transient errors.
          setCurrentAdmin(null);
          setAuthError(message);
          applyAuthState('error');
        }
        setInitialCheckCompleted(true);
        return;
      }

      await verifySessionUser(data.session?.user ?? null, {
        pendingState: 'authenticated',
        seq,
      });
    } catch (err) {
      if (verificationSeqRef.current !== seq) return;
      // Preserve stored session on thrown network/runtime errors.
      setCurrentAdmin(null);
      setAuthError(err instanceof Error ? err.message : 'Failed to check authentication session.');
      applyAuthState('error');
      setInitialCheckCompleted(true);
    }
  }, [applyAuthState, verifySessionUser]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      activeUserIdRef.current = null;
      setCurrentAdmin(null);
      setAuthError(supabaseConfigError);
      applyAuthState('misconfigured');
      setInitialCheckCompleted(true);
      return;
    }

    // Single centralized boot session check (guards against React StrictMode duplicate invocations).
    if (!bootStartedRef.current) {
      bootStartedRef.current = true;
      void refreshAdminSession();
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      // INITIAL_SESSION is intentionally handled by our single centralized refreshAdminSession() call.
      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT') {
        ++verificationSeqRef.current;
        activeUserIdRef.current = null;
        setCurrentAdmin(null);
        setAuthError(null);
        applyAuthState('unauthenticated');
        setInitialCheckCompleted(true);
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void verifySessionUser(session?.user ?? null, {
          pendingState: 'authenticated',
          silentBackground: true,
        });
        return;
      }

      if (event === 'SIGNED_IN') {
        // Avoid duplicating verification when signIn() already started checking the same user.
        if (
          session?.user &&
          activeUserIdRef.current === session.user.id &&
          (authStateRef.current === 'authenticated' || authStateRef.current === 'active_admin')
        ) {
          return;
        }
        void verifySessionUser(session?.user ?? null, {
          pendingState: 'authenticated',
        });
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [applyAuthState, refreshAdminSession, verifySessionUser]);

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
    await verifySessionUser(data.user, { pendingState: 'authenticated' });
  };

  const signOut = async () => {
    ++verificationSeqRef.current;
    activeUserIdRef.current = null;
    setCurrentAdmin(null);
    setAuthError(null);
    applyAuthState('unauthenticated');
    setInitialCheckCompleted(true);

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
        initialCheckCompleted,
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
