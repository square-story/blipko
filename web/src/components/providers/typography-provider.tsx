"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { saveTypography } from "@/lib/actions/typography";
import { toast } from "@/lib/toast";
import type { Typography } from "@/lib/typography";

const TypographyContext = createContext<{
  current: Typography;
  pending: Partial<Record<keyof Typography, boolean>>;
  change: <K extends keyof Typography>(key: K, value: Typography[K]) => void;
} | null>(null);

export function TypographyProvider({
  initial,
  children,
}: {
  initial: Typography;
  children: ReactNode;
}) {
  const [current, setCurrent] = useState(initial);
  const [pending, setPending] = useState<
    Partial<Record<keyof Typography, boolean>>
  >({});

  async function change<K extends keyof Typography>(
    key: K,
    value: Typography[K],
  ) {
    const before = current[key];
    if (pending[key] || value === before) return;
    setCurrent((prev) => ({ ...prev, [key]: value }));
    setPending((prev) => ({ ...prev, [key]: true }));
    try {
      await saveTypography(key, value);
    } catch {
      setCurrent((prev) => ({ ...prev, [key]: before }));
      toast.error("Couldn’t save the font setting. Please try again.");
    } finally {
      setPending((prev) => ({ ...prev, [key]: false }));
    }
  }

  return (
    <TypographyContext.Provider value={{ current, pending, change }}>
      <span
        hidden
        data-dashboard-size={current.dashboardFontSize}
        data-openmono={current.openMono}
      />
      {children}
    </TypographyContext.Provider>
  );
}

export function useTypography() {
  const context = useContext(TypographyContext);
  if (!context) throw new Error("Missing TypographyProvider");
  return context;
}
