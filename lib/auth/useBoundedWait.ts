"use client";

import { useEffect, useState } from "react";

export function useBoundedWait(active: boolean, ms = 8000, resetKey = 0): boolean {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    setExpired(false);
    if (!active) {
      return;
    }
    const handle = window.setTimeout(() => setExpired(true), ms);
    return () => window.clearTimeout(handle);
  }, [active, ms, resetKey]);

  return expired;
}
