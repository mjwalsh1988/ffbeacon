import type { CSSProperties } from "react";
import { ordinal } from "./format";

/**
 * A team's reachable places: the range as text, then one cell per league place.
 * Fill follows `places`, which can have gaps. A null label draws the cells
 * alone. Server component.
 */
export function PlaceTrack({
  places,
  best,
  worst,
  count,
  lamp = false,
  label,
}: {
  places: number[];
  best: number;
  worst: number;
  count: number;
  lamp?: boolean;
  /** Heads the range. Null draws no text. */
  label: string | null;
}) {
  return (
    <div>
      {label !== null && (
        <>
          <p className="ss-label mb-1 text-ink-subtle">{label}</p>
          <p className="ss-display mb-1.5 text-[32px] text-ink sm:text-[44px]">
            {ordinal(best)}
            {worst !== best && (
              <>
                {" "}
                <span className="ss-label">to</span> {ordinal(worst)}
              </>
            )}
          </p>
        </>
      )}
      <div className="ss-track" style={{ "--places": count } as CSSProperties}>
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`ss-track-cell ${places.includes(i + 1) ? `ss-track-on ${lamp ? "ss-track-lamp" : ""}` : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
