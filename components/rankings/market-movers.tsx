/**
 * Who the market bought and who it sold, over a week and over a month.
 *
 * The board has carried a 7-day column since it shipped, but a reader has to
 * sort 500 rows by it to find out who moved, and the 30-day figures were
 * fetched and thrown away. This is the panel every rankings site has and this
 * one did not.
 *
 * BOTH WINDOWS, SIDE BY SIDE, ON PURPOSE. A week is usually one piece of news
 * and reverses as often as not; a month is a direction. A player who is down
 * on the week and up on the month is the buy the week alone would have talked
 * a reader out of, so hiding either window behind a toggle would hide exactly
 * the disagreement worth seeing. Both render at every width: on a phone the
 * four lists stack, and no list is dropped.
 *
 * Presentational server component. A ruled section: each window is a 3 px
 * rule over its lists, and each mover is a row with a 1 px rule under it.
 * Everything comes from `lib/rankings/insights.ts topMovers`, which reads the
 * rows the table is already rendering, so there is no extra query and no way
 * for this panel to contradict the board under it. Direction is written in
 * words and signs, never by color alone.
 */

import Link from "next/link";
import { PlayerHeadshot } from "@/components/player-headshot";
import type { Mover, Movers } from "@/lib/rankings/insights";

function MoverList({
  movers,
  direction,
  headingId,
  heading,
}: {
  movers: Mover[];
  direction: "up" | "down";
  headingId: string;
  heading: string;
}) {
  const up = direction === "up";
  const tone = up ? "ss-up" : "ss-down";

  return (
    <div className="min-w-0">
      <h4 id={headingId} className="ss-label font-semibold text-ink-muted">
        {heading}
      </h4>
      {movers.length === 0 ? (
        <p className="mt-2 text-base text-ink-muted">
          Nothing moved {up ? "up" : "down"} enough to list.
        </p>
      ) : (
        <ol aria-labelledby={headingId} role="list" className="mt-2">
          {movers.map((mover) => (
            <li key={mover.slug} className="border-b border-line">
              <Link
                href={`/players/${mover.slug}`}
                className="group flex min-h-11 items-center gap-2.5 py-2 hover:bg-wash"
              >
                <PlayerHeadshot
                  sleeperId={mover.sleeper_id}
                  position={mover.position}
                  name={mover.name}
                  size={28}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold text-ink group-hover:underline">
                    {mover.name}
                  </span>
                  <span className="block text-sm leading-tight text-ink-muted">
                    {mover.position}
                    {mover.team ? `, ${mover.team}` : ""}
                    {mover.rankChange !== null && mover.rankChange !== 0
                      ? `, ${mover.rankChange > 0 ? "up" : "down"} ${Math.abs(mover.rankChange)} ${Math.abs(mover.rankChange) === 1 ? "place" : "places"}`
                      : ""}
                  </span>
                </span>
                <span
                  className={`ss-fig shrink-0 text-base font-semibold ${tone}`}
                >
                  {mover.pct > 0 ? "+" : ""}
                  {mover.pct.toFixed(1)}%
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function WindowColumn({
  movers,
  windowLabel,
  idPrefix,
  note,
}: {
  movers: Movers;
  windowLabel: string;
  idPrefix: string;
  note: string;
}) {
  return (
    <section
      aria-labelledby={`${idPrefix}-heading`}
      className="ss-rule-section min-w-0 pt-3"
    >
      <h3
        id={`${idPrefix}-heading`}
        className="ss-display text-[34px] text-ink"
      >
        {windowLabel}
      </h3>
      <p className="mt-2 text-base leading-snug text-ink-muted">{note}</p>
      <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-1 lg:gap-4">
        <MoverList
          movers={movers.risers}
          direction="up"
          headingId={`${idPrefix}-risers`}
          heading="Bought"
        />
        <MoverList
          movers={movers.fallers}
          direction="down"
          headingId={`${idPrefix}-fallers`}
          heading="Sold"
        />
      </div>
    </section>
  );
}

export function MarketMovers({
  week,
  month,
  cadence,
}: {
  week: Movers;
  month: Movers;
  cadence: "daily" | "weekly" | undefined;
}) {
  // Nothing to say with no readable history either way. Rendering two empty
  // columns would imply a flat market rather than a short one.
  if (week.considered === 0 && month.considered === 0) return null;

  const weekly = cadence === "weekly";

  return (
    <section aria-labelledby="market-movers-heading" className="mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="market-movers-heading"
          className="ss-display text-[clamp(32px,4vw,44px)] text-ink"
        >
          Market movers
        </h2>
        <p className="text-sm text-ink-muted">
          The deepest part of the board is left out, where a four-point week
          reads as twelve percent.
        </p>
      </div>

      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        {week.considered > 0 && (
          <WindowColumn
            movers={week}
            idPrefix="movers-week"
            windowLabel="Last 7 days"
            note={
              weekly
                ? "One publishing cycle. Usually a single piece of news."
                : "Usually a single piece of news, and it reverses about as often as it holds."
            }
          />
        )}
        {month.considered > 0 && (
          <WindowColumn
            movers={month}
            idPrefix="movers-month"
            windowLabel="Last 30 days"
            note="The direction rather than the headline. This is the window to trust when you are deciding whether to buy."
          />
        )}
      </div>
    </section>
  );
}
