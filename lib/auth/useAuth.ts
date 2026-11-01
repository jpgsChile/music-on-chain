"use client";

import { useCallback, useSyncExternalStore } from "react";
import { usePrivy } from "@privy-io/react-auth";
import {
  getAuthLoggingOut,
  mocLogoutRevocationConfirmed,
  setAuthLoggingOut,
  subscribeAuthLoggingOut,
  summarizeLogoutResults,
} from "@/lib/auth/authLifecycle";

export function useAuth() {
  const { ready, authenticated, login, logout: privyLogout, user } = usePrivy();
  const loggingOut = useSyncExternalStore(
    subscribeAuthLoggingOut,
    getAuthLoggingOut,
    () => false,
  );

  const logout = useCallback(async () => {
    if (getAuthLoggingOut()) return summarizeLogoutResults(false, false);
    setAuthLoggingOut(true);
    let mocRevoked = false;
    let privyCleared = false;
    try {
      try {
        const res = await fetch("/api/identity/session", {
          method: "DELETE",
          credentials: "include",
          signal: AbortSignal.timeout(8000),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: unknown;
          mocSessionsRevoked?: unknown;
        };
        mocRevoked = mocLogoutRevocationConfirmed(res.status, body);
      } catch {
        mocRevoked = false;
      }
      try {
        await privyLogout();
        privyCleared = true;
      } catch {
        privyCleared = false;
      }
      return summarizeLogoutResults(mocRevoked, privyCleared);
    } finally {
      setAuthLoggingOut(false);
    }
  }, [privyLogout]);

  return {
    ready,
    authenticated,
    login,
    logout,
    user,
    loggingOut,
  };
}
