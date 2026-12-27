"use client";

import { Analytics } from "@vercel/analytics/next";

export function SiteAnalytics() {
  // Admin URLs may contain a user ID or a support search.
  return (
    <Analytics
      beforeSend={(event) =>
        new URL(event.url).pathname.startsWith("/admin") ? null : event
      }
    />
  );
}
