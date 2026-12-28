/**
 * The sheet while it loads (plan 9.17, 10.3): the same letterhead shape and
 * the same ruled sections in the same order as the real sheet, each with a margin
 * column and a body column from lg, so nothing jumps when the report
 * arrives. The team name and season are already known, so the
 * letterhead prints them; only the figures pulse. aria-busy with one status
 * sentence; the pulse stops under reduced motion.
 */

const PULSE = "animate-pulse bg-wash motion-reduce:animate-none";

const SECTIONS: Array<[string, string]> = [
  ["120px", "Standing"],
  ["200px", "The plan"],
  ["640px", "Buy, sell, hold"],
  ["480px", "Trade strategy"],
  ["300px", "Grades by position"],
  ["520px", "Starting lineup"],
  ["420px", "Depth"],
  ["180px", "Share of the league"],
  ["300px", "Age by position"],
  ["260px", "Risers and fallers"],
  ["160px", "Spotlight"],
];

const CAPITAL_SECTION: [string, string] = ["220px", "Draft capital"];

export function SheetSkeleton({
  teamName,
  season,
  own = false,
  showCapital = true,
}: {
  teamName: string;
  season: string;
  /** The reader's own team. */
  own?: boolean;
  /** Draft capital is drawn in dynasty leagues only. */
  showCapital?: boolean;
}) {
  return (
    <div
      className="ss-sheet-contained mt-8"
      aria-busy="true"
    >
      <div className="pb-4 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/ff-beacon-mark-96.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0" />
            <span className="text-base font-bold text-ink">FF Beacon</span>
            <span aria-hidden="true" className="h-3.5 w-px bg-ink" />
            <span className="ss-kicker">{own ? "My Game Plan" : "Game Plan"}</span>
          </p>
          <p className="ss-label text-ink-subtle">{season} season report</p>
        </div>
        <div className="band mt-4 p-5 sm:p-8">
          <div className="grid gap-8 sheet-md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] sheet-md:items-center">
            <div className="min-w-0">
              <p className="ss-display break-words text-[clamp(34px,4.5vw,52px)] text-ink">{teamName}</p>
              <p role="status" className="mt-3 text-sm leading-relaxed text-ink-muted">
                Building the Game Plan: grades, calls and trade shapes from the league&apos;s own numbers.
              </p>
              <div className={`mt-6 h-28 ${PULSE}`} />
            </div>
            <div className={`mx-auto h-64 w-full max-w-[400px] ${PULSE}`} />
          </div>
          <div className={`mt-8 h-20 ${PULSE}`} />
        </div>
        {/* The share block. */}
        <div className={`mt-8 h-64 sm:h-40 ${PULSE}`} />
      </div>
      {(showCapital ? [...SECTIONS, CAPITAL_SECTION] : SECTIONS).map(([h, title]) => (
        <div key={title} className="ss-sheet-section border-t border-line py-8">
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-ink-subtle">{title}</p>
          <div className={PULSE} style={{ height: h }} />
        </div>
      ))}
    </div>
  );
}
