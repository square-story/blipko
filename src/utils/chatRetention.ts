// Apply the same boundary on reads even if a scheduled cleanup is delayed.
export function chatCutoff(now = new Date()): Date {
  return new Date(now.getTime() - 7 * 86_400_000);
}
