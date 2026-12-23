/** Whether a lens press is recent enough to have caused this page load. */
export function pressedRecently(stored: string | null, nowMs: number): boolean {
  const pressedAt = Number(stored);
  return pressedAt > 0 && nowMs - pressedAt <= 60_000;
}
