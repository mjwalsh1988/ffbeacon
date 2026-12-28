/**
 * The speedometer: a half circle that runs from cool to hot, cut into the
 * sections of its scale, with a needle at the figure. The arc, needle and scale
 * are decoration; the figure under the arc is real text, drawn once, and the
 * whole thing reads as one phrase ("Overall grade: 7.4 out of 10").
 *
 * The figure is sized from the meter's own width, so it stays large on a phone
 * and never touches the arc.
 */

import { useId } from "react";
import { heatStops, meterGeometry, type MeterTick } from "@/lib/league-blueprint/heat";

export function HeatMeter({
  fraction,
  ticks,
  label,
  figure,
  unit,
  word = false,
}: {
  /** 0 to 1. */
  fraction: number;
  ticks: MeterTick[];
  /** "Overall grade" */
  label: string;
  /** "7.4", or a word such as "Moderate". */
  figure: string;
  /** "out of 10" */
  unit: string;
  /** The figure is a word, so it is set smaller to fit inside the arc. */
  word?: boolean;
}) {
  const id = useId();
  const m = meterGeometry(fraction, ticks);
  return (
    <p className="mx-auto w-full max-w-[400px] text-center [container-type:inline-size]">
      <span className="block font-mono text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {label}
        <span className="sr-only">: </span>
      </span>
      <span className="relative mt-2 block">
        <svg viewBox={`0 0 ${m.width} ${m.height}`} className="block h-auto w-full" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={m.x1} y1={0} x2={m.x2} y2={0}>
              {heatStops().map((s) => (
                <stop key={s.level} offset={s.offset} stopColor={`rgb(var(--c-heat-${s.level}))`} />
              ))}
            </linearGradient>
          </defs>
          <path d={m.track} fill="none" stroke={`url(#${id})`} strokeWidth={m.stroke} strokeOpacity={0.26} />
          {m.fill && <path d={m.fill} fill="none" stroke={`url(#${id})`} strokeWidth={m.stroke} />}
          {m.gaps.map((g) => (
            <line key={`${g.x1}-${g.y1}`} {...g} stroke="rgb(var(--meter-ground, var(--c-ground)))" strokeWidth={4} />
          ))}
          <polygon points={m.needle} fill="rgb(var(--c-ink))" stroke="rgb(var(--meter-ground, var(--c-ground)))" strokeWidth={3} />
          {m.labels.map((l) => (
            <text key={l.text} x={l.x} y={l.y} textAnchor="middle" className="font-mono" fontSize={16} fontWeight={600} fill="rgb(var(--c-ink-muted))">
              {l.text}
            </text>
          ))}
        </svg>
        <span
          className={`ss-display absolute inset-x-0 bottom-[10%] !leading-[0.8] text-ink ${word ? "text-[14cqw]" : "text-[29cqw]"}`}
        >
          {figure}
        </span>
      </span>
      <span className="mt-1 block font-mono text-sm font-semibold text-ink-muted"> {unit}</span>
    </p>
  );
}
