/**
 * Whether the reader's place is gone: the element that had focus was taken off
 * the page, which leaves focus on the body. Asked before placing focus after a
 * change the reader did not make on that control, so it never pulls somebody
 * away from where they are.
 */
export function focusLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || !document.contains(active);
}
