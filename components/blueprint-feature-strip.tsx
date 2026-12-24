/**
 * The homepage feature strip for the Team Blueprint (plan 20.2), under the
 * hero. One control, into League Pulse; a reader with a saved Sleeper handle
 * lands on their own leagues there. It reads nothing and renders the same for
 * everyone, so the homepage stays static. Switchable at /admin/site-layout.
 *
 * The flat preview beside the copy is DECORATIVE (aria-hidden): a picture of the
 * shape of the page, not a claim about any team, with no team, player or
 * league name in it. The text beside it says everything the picture does.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const PRIMARY = "ss-btn ss-btn-violet";

/** A flat preview of the page: a big grade and six plain bars. Decorative. */
export function BlueprintPreview({
  grades = [8, 6, 7, 4, 5, 9],
  overall = "7.4",
}: {
  grades?: number[];
  overall?: string;
}) {
  const codes = ["QB", "RB", "WR", "TE", "BN", "DC"];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 200"
      className="pointer-events-none h-auto w-full max-w-full text-ink lg:w-[360px]"
    >
      <rect x="1.5" y="1.5" width="357" height="197" fill="none" stroke="currentColor" strokeWidth="3" />
      <text x="24" y="44" fontSize="11" fontWeight="600" letterSpacing="1.5" fill="currentColor">
        OVERALL
      </text>
      <text x="22" y="108" fontSize="64" fontWeight="900" fill="currentColor">
        {overall}
      </text>
      {grades.map((g, i) => {
        const y = 30 + i * 22;
        return (
          <g key={codes[i]}>
            <text x="340" y={y + 11} fontSize="11" fontWeight="700" textAnchor="end" fill="currentColor">
              {g}
            </text>
            <text x="190" y={y + 11} fontSize="11" fontWeight="700" fill="currentColor">
              {codes[i]}
            </text>
            <rect x="220" y={y} width="100" height="14" fill="none" stroke="currentColor" strokeWidth="2" />
            <rect x="220" y={y} width={g * 10} height="14" fill="currentColor" />
          </g>
        );
      })}
      <rect x="24" y="150" width="52" height="20" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="50" y="164" fontSize="10" fontWeight="700" textAnchor="middle" fill="currentColor">
        SELL
      </text>
      <rect x="84" y="150" width="56" height="20" fill="currentColor" />
      <text x="112" y="164" fontSize="10" fontWeight="700" textAnchor="middle" className="fill-ground">
        BUILD
      </text>
    </svg>
  );
}
export function BlueprintFeatureStrip({ eyebrow }: { eyebrow: ReactNode }) {
  return (
    <section aria-labelledby="blueprint-strip-heading" className="border-b border-line-soft">
      <div className="ss-page relative py-8 sm:py-12">
        <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            {eyebrow}
            <h2 id="blueprint-strip-heading" className="ss-display mt-2 text-[clamp(36px,5vw,56px)]">
              Get your team&apos;s Game Plan.
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted">
              Pick any team in your Sleeper league and get a one-page plan: grades by position, who to buy and sell,
              three trade shapes with a grade on each, and the two managers most likely to deal. Share it as a picture.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href="/tools/league-pulse" className={PRIMARY}>
                Open League Pulse
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
              <span className="text-sm text-ink-muted">Free with an account. Works for every Sleeper league.</span>
            </div>
          </div>
          <BlueprintPreview />
        </div>
      </div>
    </section>
  );
}
