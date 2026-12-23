export type TransactionParams = Record<string, string | string[] | undefined>;

export function transactionLink(
  params: TransactionParams,
  overrides: Record<string, string | undefined> = {},
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (typeof value === "string" && value) query.set(key, value);
  }
  const encoded = query.toString();
  return encoded
    ? `/dashboard/transactions?${encoded}`
    : "/dashboard/transactions";
}
