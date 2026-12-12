/**
 * The state of the week, said four ways at once.
 *
 * A reader arriving on this page has to know, before they read a single
 * number, whether they are looking at a forecast or a result. Getting that
 * across is not a chip in a corner: the same fact is carried by the icon, the
 * word, the border down the left edge and the sentence underneath, so no single
 * channel is load bearing.
 *
 * COLOR IS NEVER THE SIGNAL. The tint reinforces a word that is already there,
 * which is the rule every other League Pulse surface follows. Remove the color
 * and the panel still says "Final" beside a tick.
 *
 * THE EDGE MATCHES THE SCHEDULES BOARD. Purple for a week still to come, cyan
 * for one in progress, flat gray for one that is done, exactly as
 * `stateEdgeClass` in components/league-schedule/format.ts paints a matchup
 * card. Two pages in the same section using two color languages for the same
 * three states is the kind of thing nobody reports and everybody feels.
 *
 * Server component. Presentational only.
 */

import { CalendarClock, CheckCircle2, CircleDashed, Radio } from "lucide-react";
import type { WeekPhase, WeekStatus } from "@/lib/league-lineups/status";

type Tone = {
  icon: React.ReactNode;
  /** The phase tag. The word inside it carries the meaning; the fill only tells phases apart. */
  chip: string;
};

const TONES: Record<WeekPhase, Tone> = {
  upcoming: {
    icon: <CalendarClock aria-hidden="true" className="h-5 w-5" />,
    chip: "ss-tag ss-tag-violet",
  },
  live: {
    icon: <Radio aria-hidden="true" className="h-5 w-5" />,
    chip: "ss-tag ss-tag-lamp",
  },
  final: {
    icon: <CheckCircle2 aria-hidden="true" className="h-5 w-5" />,
    chip: "ss-tag ss-tag-ink",
  },
  unsettled: {
    icon: <CircleDashed aria-hidden="true" className="h-5 w-5" />,
    chip: "ss-tag ss-tag-dashed",
  },
};

/**
 * The banner over the whole page.
 *
 * The week number is a REAL `h2`, and the section is labeled by it. It was a
 * styled span first, which meant heading navigation skipped the page's whole
 * orienting statement: a reader pressing H went from "Lineups" straight to the
 * team name, past the one element that says whether these are forecasts or
 * results.
 */
export function WeekStatusBanner({
  status,
  week,
  season,
  headingId = "lineup-week-status",
}: {
  status: WeekStatus;
  week: number;
  season: number;
  headingId?: string;
}) {
  const tone = TONES[status.phase];

  return (
    <section
      aria-labelledby={headingId}
      className="ss-rule-section pt-4"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 border-2 border-line p-2">{tone.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* A HEADING, not a span. This is the page's orienting statement,
                and a reader pressing H went straight past it from "Lineups" to
                the team name, missing the one element that says whether these
                are forecasts or results. */}
            <h2
              id={headingId}
              className="ss-label font-bold text-ink"
            >
              Week {week}
              <span className="sr-only">, {season} season</span>
            </h2>
            <span
              className={tone.chip}
            >
              {status.label}
            </span>
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{status.blurb}</p>
        </div>
      </div>
    </section>
  );
}
