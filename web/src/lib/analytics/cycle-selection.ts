/** Resolve URL state against available account cycles, never arbitrary dates. */
export function selectCategoryCycle<T extends { key: string }>(
  cycles: readonly T[],
  key?: string,
): T {
  const current = cycles[cycles.length - 1];
  if (!current) throw new Error("At least one category cycle is required");
  return cycles.find((cycle) => cycle.key === key) ?? current;
}
