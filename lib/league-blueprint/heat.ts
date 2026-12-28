/**
 * The heat scale and the speedometer that draws it, shared by the Game Plan
 * page and its share pictures so a grade is never one color on the page and
 * another in the picture. Pure.
 *
 * The scale runs cool to hot: blue under 3, green to 5, yellow to 7, orange to
 * 9, red to 10 (owner's request, 2026-12-27). The arc blends between them. The
 * color only repeats what the printed number says.
 */

export type HeatLevel = 1 | 2 | 3 | 4 | 5;

/** Where each section starts, out of 10, after the first. */
export const HEAT_BREAKS = [3, 5, 7, 9] as const;

/** Where each color is at its purest, out of 10: the middle of its section. */
const HEAT_PEAKS: Array<{ level: HeatLevel; at: number }> = [
  { level: 1, at: 1.5 },
  { level: 2, at: 4 },
  { level: 3, at: 6 },
  { level: 4, at: 8 },
  { level: 5, at: 9.6 },
];

/** The night values of --c-heat-1 to 5 (app/globals.css), for satori, which cannot read a CSS variable. */
export const HEAT_HEX: Record<HeatLevel, string> = {
  1: "#4A95FF",
  2: "#2FC8A2",
  3: "#F5D332",
  4: "#FF8E24",
  5: "#FF4133",
};

export function heatLevel(grade: number, max = 10): HeatLevel {
  const g = (grade / max) * 10;
  return (1 + HEAT_BREAKS.filter((b) => g >= b).length) as HeatLevel;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Gradient stops along the x axis. A left to right gradient over a half circle
 * is not even along the arc, so each stop goes to the x its score sits at.
 */
export function heatStops(): Array<{ level: HeatLevel; offset: number }> {
  return HEAT_PEAKS.map(({ level, at }) => ({
    level,
    offset: r2((1 - Math.cos((Math.PI * at) / 10)) / 2),
  }));
}

export type MeterTick = { at: number; label: string };

export type Meter = {
  width: number;
  height: number;
  cx: number;
  cy: number;
  stroke: number;
  /** x where the gradient starts and ends. */
  x1: number;
  x2: number;
  track: string;
  /** Empty at zero. */
  fill: string;
  /** The gaps that cut the arc into sections. */
  gaps: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  labels: Array<{ x: number; y: number; text: string }>;
  /** The needle, a blade across the arc at the figure. */
  needle: string;
};

/**
 * A half circle from nine to three o'clock. `fraction` and every tick's `at`
 * run 0 to 1. Drawn in a 400 by 226 box; scale it by its width.
 */
export function meterGeometry(fraction: number, ticks: MeterTick[]): Meter {
  const width = 400;
  const stroke = 36;
  const cx = width / 2;
  const cy = 198;
  const r = 148;
  const outer = r + stroke / 2;
  const inner = r - stroke / 2;
  const t = Math.min(1, Math.max(0, fraction));
  const at = (f: number, radius: number, side = 0): [number, number] => {
    const a = Math.PI * (1 - f);
    // `side` moves the point along the tangent, for the blade's two corners.
    return [r2(cx + radius * Math.cos(a) + side * Math.sin(a)), r2(cy - radius * Math.sin(a) + side * Math.cos(a))];
  };
  const arc = (to: number) => {
    const [x1, y1] = at(0, r);
    const [x2, y2] = at(to, r);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const inside = ticks.filter((k) => k.at > 0 && k.at < 1);
  const [tipX, tipY] = at(t, outer + 8);
  const [aX, aY] = at(t, inner - 13, -11);
  const [bX, bY] = at(t, inner - 13, 11);
  return {
    width,
    height: 226,
    cx,
    cy,
    stroke,
    x1: cx - r,
    x2: cx + r,
    track: arc(1),
    fill: t > 0 ? arc(t) : "",
    gaps: inside.map((k) => {
      const [x1, y1] = at(k.at, inner - 1);
      const [x2, y2] = at(k.at, outer + 1);
      return { x1, y1, x2, y2 };
    }),
    labels: ticks.map((k) => {
      // The two ends are printed under the arc, the rest around it.
      if (k.at <= 0 || k.at >= 1) return { x: at(k.at, r)[0], y: cy + 22, text: k.label };
      const [x, y] = at(k.at, outer + 18);
      return { x, y: r2(y + 5), text: k.label };
    }),
    needle: `${aX},${aY} ${tipX},${tipY} ${bX},${bY}`,
  };
}

export const GRADE_TICKS: MeterTick[] = [0, ...HEAT_BREAKS, 10].map((n) => ({ at: n / 10, label: String(n) }));

export function activityTicks([low, high]: [number, number]): MeterTick[] {
  return [0, low, high, 100].map((n) => ({ at: n / 100, label: String(n) }));
}

/** The meter as an SVG string for the share pictures. The labels are drawn by the caller, whose fonts an SVG image cannot see. */
export function meterSvg(m: Meter, o: { width: number; ground: string; ink: string }): string {
  const height = r2((o.width * m.height) / m.width);
  const stops = heatStops()
    .map((s) => `<stop offset="${s.offset}" stop-color="${HEAT_HEX[s.level]}"/>`)
    .join("");
  const line = (d: string, opacity: number) =>
    d ? `<path d="${d}" fill="none" stroke="url(#heat)" stroke-width="${m.stroke}" stroke-opacity="${opacity}"/>` : "";
  const gaps = m.gaps
    .map((g) => `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="${o.ground}" stroke-width="4"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${height}" viewBox="0 0 ${m.width} ${m.height}"><defs><linearGradient id="heat" gradientUnits="userSpaceOnUse" x1="${m.x1}" y1="0" x2="${m.x2}" y2="0">${stops}</linearGradient></defs>${line(m.track, 0.26)}${line(m.fill, 1)}${gaps}<polygon points="${m.needle}" fill="${o.ink}" stroke="${o.ground}" stroke-width="3"/></svg>`;
}
