import Link from "next/link";
import { Clock } from "lucide-react";

/** Shown where the draft room would be while On The Clock is switched off. */
export function FeatureOffNotice() {
  return (
    <div className="max-w-2xl py-12">
      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center text-ink">
        <Clock className="h-7 w-7" />
      </span>
      <h2 className="ss-display mt-2 text-[clamp(32px,4vw,44px)] text-ink">
        On The Clock is switched off right now.
      </h2>
      <p className="mt-4 text-base leading-relaxed text-ink-muted">
        The live draft room is closed for the moment. Sleeper League Pulse reads the
        same leagues, so you can still go through your rosters and your draft picks
        there.
      </p>
      <Link
        href="/tools/league-pulse"
        className="ss-btn ss-btn-violet mt-6"
      >
        Open Sleeper League Pulse
      </Link>
    </div>
  );
}
