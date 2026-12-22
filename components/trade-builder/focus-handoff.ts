/**
 * Carries "focus this after the navigation" across the trade calculator's swap
 * between the league picker and league mode, where the pressed control does not
 * survive. A first page load has no request, so it moves no focus.
 */
export type FocusHandoffTarget = "league" | "picker";

const KEY = "ffb.trade-calculator.focus";
/** A request left behind by a navigation that never arrived goes stale. */
const MAX_AGE_MS = 60_000;

export function requestFocusHandoff(target: FocusHandoffTarget): void {
  try {
    window.sessionStorage.setItem(KEY, `${target} ${Date.now()}`);
  } catch {
    // Storage can be blocked. Focus then stays where the browser puts it.
  }
}

/** True once, for the component the last request named. */
export function takeFocusHandoff(target: FocusHandoffTarget): boolean {
  try {
    const [wanted, at] = (window.sessionStorage.getItem(KEY) ?? "").split(" ");
    if (wanted !== target) return false;
    window.sessionStorage.removeItem(KEY);
    return Date.now() - Number(at) < MAX_AGE_MS;
  } catch {
    return false;
  }
}
