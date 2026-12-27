"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function ActivityTracker() {
  const path = usePathname();
  const last = useRef(0);
  useEffect(() => {
    // Ignore prefetches and background tabs. Never transmit the path.
    const visit = () => {
      if (document.hidden || Date.now() - last.current < 60_000) return;
      last.current = Date.now();
      void fetch("/api/activity", {
        method: "POST",
        referrerPolicy: "no-referrer",
      }).catch(() => {});
    };
    visit();
    document.addEventListener("visibilitychange", visit);
    return () => document.removeEventListener("visibilitychange", visit);
  }, [path]);
  return null;
}
