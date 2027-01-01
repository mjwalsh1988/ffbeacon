/** Whether a key pressed in this element belongs to it. The room's own shortcuts leave it alone. */

/** Inputs that take no typing, so the shortcuts still work from them. */
const NO_TYPING = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

export function takesTyping(target: Element | null): boolean {
  const tag = target?.tagName?.toLowerCase();
  if (tag === "input") return !NO_TYPING.has((target as HTMLInputElement).type);
  return tag === "textarea" || tag === "select" || Boolean((target as HTMLElement | null)?.isContentEditable);
}
