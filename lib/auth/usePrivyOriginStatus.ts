"use client";

import { useEffect, useState } from "react";
import { assessPrivyBrowserOrigin, loadPrivyAllowedDomains } from "@/lib/auth/privyOrigin";
import {
  readPrivyOriginDecisionCache,
  writePrivyOriginDecisionCache,
  type PrivyOriginUiStatus,
} from "@/lib/auth/authLifecycle";

export type PrivyOriginStatus = PrivyOriginUiStatus;

export function usePrivyOriginStatus(attempt = 0): PrivyOriginStatus {
  const [status, setStatus] = useState<PrivyOriginStatus>(() => {
    if (typeof window === "undefined") return "checking";
    return readPrivyOriginDecisionCache(window.location.href) ?? "checking";
  });

  useEffect(() => {
    const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";
    if (!appId || typeof window === "undefined") {
      setStatus("unknown");
      return;
    }
    let cancelled = false;
    const href = window.location.href;
    const cached = readPrivyOriginDecisionCache(href);
    // After logout the connect selector remounts; reuse a fresh allow decision
    // so a flaky re-fetch cannot permanently block reconnect without F5.
    if (cached) {
      setStatus(cached);
    } else {
      setStatus("checking");
    }
    void loadPrivyAllowedDomains(appId)
      .catch(() => null)
      .then((domains) => (domains ? domains : loadPrivyAllowedDomains(appId)))
      .then((domains) => {
        if (cancelled) return;
        if (!domains) {
          if (!cached) setStatus("unknown");
          return;
        }
        const decision = assessPrivyBrowserOrigin(window.location.origin, domains);
        const next: Exclude<PrivyOriginStatus, "checking"> =
          decision === "ALLOWED" ? "allowed" : "blocked";
        writePrivyOriginDecisionCache(href, next);
        setStatus(next);
      })
      .catch(() => {
        if (!cancelled && !cached) setStatus("unknown");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return status;
}
