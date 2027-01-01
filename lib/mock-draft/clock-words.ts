/**
 * The words for a time per pick (design spec 0.5) and for the time left.
 *
 * Owns the one wording of a pick timer that setup, the room panel, the turn
 * message, room controls and chat lines all use, and the time left that the turn
 * message and Read the room use. Pure and safe in the browser.
 */

function count(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? "" : "s"}`;
}

/** "No timer", "30 seconds", "1 minute", "90 seconds", "2 minutes", "5 minutes". */
export function pickTimerWords(seconds: number | null): string {
  if (seconds === null) return "No timer";
  if (seconds >= 60 && seconds % 60 === 0) return count(seconds / 60, "minute");
  return count(seconds, "second");
}

/** "42 seconds left." or "1 minute 5 seconds left." */
export function timeLeftWords(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return `${count(seconds, "second")} left.`;
  const rest = seconds === 0 ? "" : ` ${count(seconds, "second")}`;
  return `${count(minutes, "minute")}${rest} left.`;
}
