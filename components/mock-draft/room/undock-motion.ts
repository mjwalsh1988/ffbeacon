/**
 * The motion of a room that is maximized or restored (design spec 4, 11.4). The page already has
 * its new layout when this runs, and only transform and clip-path move, so nothing is laid out
 * again while a draft is live.
 */

export const UNDOCK_MS = 320;
const MOTION = { duration: UNDOCK_MS, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
/** The thickness of the line around the room. */
const LINE = 4;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface UndockParts {
  /** The room's page column. */
  page: HTMLElement;
  /** Covers the site while the room goes back to its place. */
  sheet: HTMLElement;
  /** The line around the room. */
  line: HTMLElement;
}

const inset = (box: Box, screen: Box) =>
  `inset(${box.top}px ${screen.right - box.right}px ${screen.bottom - box.bottom}px ${box.left}px)`;

/** A frame around the box. Always the same ten points, so one can turn into another. */
export function ring({ left, top, right, bottom }: Box): string {
  const corners = (by: number) =>
    [
      [left + by, top + by],
      [right - by, top + by],
      [right - by, bottom - by],
      [left + by, bottom - by],
      [left + by, top + by],
    ].map(([x, y]) => `${x}px ${y}px`);
  return `polygon(evenodd, ${[...corners(0), ...corners(LINE)].join(", ")})`;
}

/** Plays it, and answers how to end it at once. */
export function playUndock(
  { page, sheet, line }: UndockParts,
  from: Box,
  to: Box,
  out: boolean,
  size: { width: number; height: number },
  onEnd: () => void,
): () => void {
  if (typeof page.animate !== "function") return () => {};
  const [room, full] = out ? [from, to] : [to, from];
  // A policy notice stays over a maximized room, so the outline starts under it.
  const screen: Box = { left: 0, top: Math.max(0, full.top), right: size.width, bottom: size.height };
  // An edge that is off the screen has its line off the screen too.
  const docked: Box = {
    left: room.left,
    right: room.right,
    top: Math.max(-LINE, room.top),
    bottom: Math.min(size.height + LINE, room.bottom),
  };
  const [first, last] = out ? [docked, screen] : [screen, docked];
  const shift = `translate(${from.left - to.left}px, ${from.top - to.top}px)`;

  const running = [
    page.animate(
      out
        ? [
            { transform: shift, clipPath: `inset(0px ${Math.max(0, to.right - to.left - (from.right - from.left))}px 0px 0px)` },
            { transform: "none", clipPath: "inset(0px 0px 0px 0px)" },
          ]
        : [{ transform: shift }, { transform: "none" }],
      MOTION,
    ),
    line.animate([{ clipPath: ring(first) }, { clipPath: ring(last) }], MOTION),
  ];
  if (!out) running.push(sheet.animate([{ clipPath: inset(first, screen) }, { clipPath: inset(last, screen) }], MOTION));

  // The moved room reaches past the right edge, which must not add a scrollbar. "clip" makes no
  // scroller, so what is sticky in the room stays where it is.
  const around = page.parentElement;
  if (around) around.style.overflowX = "clip";
  line.style.display = "block";
  if (!out) sheet.style.display = "block";
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    if (around) around.style.overflowX = "";
    line.style.display = "";
    sheet.style.display = "";
    for (const one of running) one.cancel();
    onEnd();
  };
  running[0].onfinish = end;
  return end;
}
