"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatMoney } from "@/lib/budget";

const MoneyContext = createContext<(amount: number) => string>(formatMoney);

export function AccountMoney({
  currency,
  locale,
  children,
}: {
  currency: string;
  locale: string;
  children: ReactNode;
}) {
  const money = useMemo(
    () => (amount: number) => formatMoney(amount, currency, locale),
    [currency, locale],
  );
  return (
    <MoneyContext.Provider value={money}>{children}</MoneyContext.Provider>
  );
}

export function useMoney() {
  return useContext(MoneyContext);
}

export function MoneyAmount({ amount }: { amount: number }) {
  const money = useMoney();
  return <>{money(amount)}</>;
}
