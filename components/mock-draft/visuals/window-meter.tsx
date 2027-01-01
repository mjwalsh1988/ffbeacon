import { WINDOW_WORDS, type TeamWindow } from "@/lib/mock-draft/team-window";

/**
 * A needle from win now to build, from the age of a team beside the room's (design spec 3,
 * part 3 item 5). The drawing says the lean in words and the two ages are text under it.
 */
export function WindowMeter({ window, className = "" }: { window: TeamWindow; className?: string }) {
  const { lean, age, roomAge, at, early } = window;
  return (
    <div className={className}>
      <div role="img" aria-label={`Win now or later: ${WINDOW_WORDS[lean].toLowerCase()}.`}>
        <div className="flex justify-between">
          <span className="ss-label text-ink-muted">Win now</span>
          <span className="ss-label text-ink-muted">Build</span>
        </div>
        <div className="relative mt-1 h-5 overflow-hidden border-b-2 border-line">
          <span className="absolute bottom-0 left-1/2 h-2 w-px bg-line" />
          {/* The box is as wide as the scale, so a move is a transform. */}
          <span
            className="absolute inset-0 duration-300 motion-safe:transition-transform"
            style={{ transform: `translateX(${(2 + at * 96).toFixed(1)}%)` }}
          >
            <span className="absolute bottom-0 left-0 h-5 w-1.5 -translate-x-1/2 bg-violet-ink" />
          </span>
        </div>
        {/* Inside the picture, whose name has these words, so they are read once. */}
        <p className="mt-1 text-sm font-bold text-ink">{`${WINDOW_WORDS[lean]}.`}</p>
      </div>
      <p className="text-sm text-ink">{`Team age ${age}, room average ${roomAge}.`}</p>
      <p className="text-xs text-ink-muted">
        {early
          ? "Players worth more count more. Early picks can still swing this."
          : "Players worth more count more."}
      </p>
    </div>
  );
}
