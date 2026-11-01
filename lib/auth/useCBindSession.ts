"use client";

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { C_BIND_PROFILE } from "@/lib/c-bind/contract";
import type { BindingView } from "@/lib/c-bind/types";
import {
  disconnectedSessionState,
  shouldRetrySessionPost,
} from "@/lib/auth/authLifecycle";

type SessionState = {
  loading: boolean;
  binding: BindingView | null;
  error: string | null;
};

export function useCBindSession(authenticated: boolean, attempt = 0) {
  const { getAccessToken, user } = usePrivy();
  const [state, setState] = useState<SessionState>(() =>
    authenticated
      ? { loading: true, binding: null, error: null }
      : disconnectedSessionState(),
  );

  useEffect(() => {
    if (!authenticated) {
      setState(disconnectedSessionState());
      return;
    }

    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    void (async () => {
      try {
        const postSession = async () => {
          const accessToken = await getAccessToken();
          if (!accessToken) {
            return {
              ok: false as const,
              error: "UNAUTHENTICATED" as string | null,
              status: 401,
              hasBinding: false,
              hasAccessToken: false,
              value: undefined as BindingView | undefined,
            };
          }
          const res = await fetch("/api/identity/session", {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              profileVersion: C_BIND_PROFILE,
              walletAddress: user?.wallet?.address ?? null,
            }),
          });
          const data = await res.json().catch(() => ({}));
          const value = data?.value as BindingView | undefined;
          return {
            ok: Boolean(data?.ok),
            error: (typeof data.error === "string" ? data.error : "UNAUTHENTICATED") as
              | string
              | null,
            status: res.status,
            hasBinding: Boolean(value),
            hasAccessToken: true,
            value,
          };
        };

        let result = await postSession();
        if (shouldRetrySessionPost(result, false)) {
          await new Promise((resolve) => window.setTimeout(resolve, 400));
          if (cancelled) return;
          result = await postSession();
        }
        if (cancelled) return;
        if (!result.ok || !result.value) {
          setState({
            loading: false,
            binding: null,
            error: result.error,
          });
          return;
        }
        setState({ loading: false, binding: result.value, error: null });
      } catch {
        if (!cancelled) {
          setState({ loading: false, binding: null, error: "UNAUTHENTICATED" });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authenticated, attempt, getAccessToken, user?.id, user?.wallet?.address]);

  return state;
}
