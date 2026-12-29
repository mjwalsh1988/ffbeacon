/**
 * The Who Should I Start result: the verdict, the card row, the confidence
 * bar, the reasons and the copy buttons.
 *
 * Plan: docs/seo/who-should-i-start-and-site-seo-plan.md section 2.5 items 1
 * through 5 (the loading, error, not-found, live-week and mobile states are
 * in the same section), section 2.9 (the file list), section 2.10 (the share
 * image URL) and section 2.14 (the accessibility contract). Server
 * component; the only client code this file needs is the "Show as a list"
 * toggle, factored out to ./card-row-toggle.tsx so this file stays server
 * only.
 *
 * READING ORDER, WHICH IS ALSO THE DOM ORDER.
 *   1. The not-found / refused-player alert (role="alert"), when the request
 *      named a slug this board could not evaluate. Told first, so a reader
 *      hears about missing data before a verdict that may not be using every
 *      player they asked for.
 *   2. The verdict panel. Its "The verdict" eyebrow is static text; the
 *      sentence under it, with the condition it rests on when a player's
 *      status is not confirmed, is role="status", THE ONLY LIVE ANNOUNCEMENT OF THE
 *      RESULT on this board: every other message on the page is a static
 *      sentence, never a second live region repeating the call.
 *   3. The "no projections yet" note, when nothing has synced for this
 *      source and week at all (board.updatedAt is null).
 *   4. The live-week note, when at least one candidate's own game has kicked
 *      off. Those players are out of the verdict (lib/start-sit/engine.ts).
 *   5. The "Show as a list" toggle, then the card row: starters first, then
 *      the bench, each group in descending projected points, matching
 *      verdict.starters and verdict.bench (already ordered by
 *      lib/start-sit/rank.ts).
 *   6. The notes under the card row: that every range bar shares one scale,
 *      and (only when the page supplied a market map) that value is a trade
 *      price rather than this week's points.
 *   7. The confidence meter (a WinProbBar) or its null-confidence sentence,
 *      beside the reasons on a wide screen and above them on a narrow one.
 *   8. The reasons list.
 *   9. Copy link and Copy as image.
 *
 * THE CARD ROW IS RENDERED TWICE, NOT CONDITIONALLY. CardRowToggle needs both
 * the scroll-row tree and the stacked-list tree mounted so it can toggle
 * `hidden` on whichever is inactive; see that file's header for why. Nothing
 * here reads which one is visible, so both use the exact same card data in
 * the exact same order.
 *
 * THE ROW FILLS THE WIDTH IT HAS. From lg up each card grows to share the
 * row (never past 26rem, never under 300px) and the row centers itself with
 * `justify-content: safe center`, so two cards sit side by side across the
 * board instead of hugging the left edge, and eight still scroll. "safe"
 * matters: plain centering pushes the first card past the scroll origin of an
 * overflowing row, where no scroll can reach it.
 *
 * SHARE LINKS CARRY format AND source EXPLICITLY, even though the reader's
 * own header format and source drive the page by default. A shared link has
 * to reproduce the SAME verdict for whoever opens it next, not whatever
 * verdict their own site-header format happens to compute, so both the copy
 * link and the OG image URL pin format and source the way the plan's own OG
 * URL does (section 2.10): ?p=&start=&week=&format=&source=, source being
 * the VALUE source only (board.sourceSlug), never the projection source. In
 * league mode both also carry league= and roster=, because the league's own
 * scoring is what produced the figures.
 */

import { positionNoun } from "@/lib/site";
import type { ReactNode } from "react";
import { Gauge, ListChecks } from "lucide-react";
import { StartSitCard, type StartSitCardMarket } from "./start-sit-card";
import type { RecentForm } from "./recent-form-chart";
import { CardRowToggle } from "./card-row-toggle";
import { WinProbBar } from "@/components/league-schedule/win-prob-bar";
import { CopyLinkButton } from "@/components/copy-link-button";
import { CopyImageButton } from "@/components/copy-image-button";
import { START_SIT_CALL_LABEL_TEXT } from "@/lib/start-sit/copy";
import type { StartSitBoard as StartSitBoardData } from "@/lib/start-sit/load";
import type { StartSitCandidate, StartSitProjection, StartSitVerdict } from "@/lib/start-sit/types";
import { lastMissedWeek } from "@/lib/start-sit/week-status";

/** Market context for the header value source, keyed by players.id. Omitted entirely when the page has none to show. */
export type StartSitBoardMarketMap = Record<string, StartSitCardMarket>;

/** Recent graded weeks per player, keyed by players.id. A null entry renders the card's no-data sentence. */
export type StartSitBoardFormMap = Record<string, RecentForm | null>;

/**
 * The route the copy-link and copy-image URLs are built against. A prop, not
 * a hardcoded path, kept so this file needs no further change if the route
 * ever moves again. Defaults to the plan's decided final slug (section 2.3);
 * the page still passes its own TOOL_PATH from page-helpers.ts explicitly.
 */
const DEFAULT_BASE_PATH = "/tools/who-should-i-start";

export function StartSitBoard({
  board,
  verdict,
  market,
  recentForm,
  league,
  basePath = DEFAULT_BASE_PATH,
}: {
  board: StartSitBoardData;
  verdict: StartSitVerdict;
  /** Value-source context per player, supplied by the page from the Beacon Breakdown group load. */
  market?: StartSitBoardMarketMap;
  /** Recent graded weeks per player, from the same group load. */
  recentForm?: StartSitBoardFormMap;
  /** The connected league and roster, in league mode only. */
  league?: { leagueId: string; rosterId: number | null } | null;
  basePath?: string;
}) {
  const candidateById = new Map<string, StartSitCandidate>(board.candidates.map((c) => [c.playerId, c]));
  const projectionById = new Map<string, StartSitProjection>(board.projections.map((p) => [p.playerId, p]));

  const missingAlert = buildMissingPlayersAlert(board);
  const noProjectionsYet = board.updatedAt === null;
  const anyStarted = board.projections.some((p) => p.gameState);

  const shareParams = buildShareParams(board, verdict, league);
  const copyLinkHref = `${basePath}?${shareParams.toString()}`;
  const copyImageHref = `/api/og/start-sit?${shareParams.toString()}`;

  const orderedIds = [...verdict.starters, ...verdict.bench];
  const hasCards = orderedIds.length > 0;

  const scaleMax = rangeScaleMax(board.projections);
  const anyRange = board.projections.some(
    (p) => !p.onBye && p.points != null && p.floor != null && p.ceiling != null,
  );
  const hasReasons = verdict.reasons.length > 0;

  return (
    <div className="space-y-6">
      {missingAlert && (
        <p
          role="alert"
          className="text-sm font-medium text-ink"
        >
          {missingAlert}
        </p>
      )}

      {/* The answer: set large in the display face on a band. */}
      <div className="band p-6 sm:p-8">
        <p className="ss-kicker">The verdict</p>
        {/* One live region, so the condition is announced with the call it qualifies. */}
        <div role="status">
          <p className="ss-display mt-2 text-[clamp(34px,5.5vw,72px)] text-ink">{verdict.verdictLine}</p>
          {verdict.conditionLine && (
            <p className="mt-3 text-base leading-relaxed text-ink sm:text-lg">{verdict.conditionLine}</p>
          )}
        </div>
      </div>

      {noProjectionsYet && (
        <p className="text-sm leading-relaxed text-ink-muted">
          No projections for Week {board.week} yet. Projections refresh every day until the NFL regular season ends, so check back soon.
        </p>
      )}

      {anyStarted && (
        <p className="text-sm leading-relaxed text-ink-muted">
          A player whose game has started is left out of this verdict. That card shows what was projected before
          kickoff.
        </p>
      )}

      {hasCards && board.candidates.length > 0 && (
        <>
          <CardRowToggle
            rowView={
              <CardRow
                orderedIds={orderedIds}
                verdict={verdict}
                candidateById={candidateById}
                projectionById={projectionById}
                formatLabel={board.scoringLabel}
                season={board.season}
                market={market}
                recentForm={recentForm}
                scaleMax={scaleMax}
                layout="row"
                lineUnread={board.scheduleUnread}
              />
            }
            listView={
              <CardRow
                orderedIds={orderedIds}
                verdict={verdict}
                candidateById={candidateById}
                projectionById={projectionById}
                formatLabel={board.scoringLabel}
                season={board.season}
                market={market}
                recentForm={recentForm}
                scaleMax={scaleMax}
                layout="stack"
                lineUnread={board.scheduleUnread}
              />
            }
          />

          <div className="space-y-1 text-xs leading-relaxed text-ink-subtle">
            {anyRange && (
              <p>
                Each range bar runs from floor to ceiling on one shared scale, 0 to {scaleMax} points, so the bars
                compare across cards.
              </p>
            )}
            {market && Object.keys(market).length > 0 && (
              <p>Value is the player&apos;s trade price. This week&apos;s points are the projection above.</p>
            )}
          </div>
        </>
      )}

      <div className={`grid gap-4 ${hasReasons ? "lg:grid-cols-2" : ""}`}>
        <ConfidenceMeter verdict={verdict} candidateById={candidateById} projections={board.projections} />

        {hasReasons && (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <ListChecks aria-hidden="true" className="h-5 w-5 text-ink" />
              <h3 className="ss-display text-[22px] text-ink sm:text-[24px]">Why</h3>
            </div>
            <ul role="list">
              {verdict.reasons.map((reason) => (
                <li
                  key={reason}
                  className="flex gap-3 border-b border-line-soft py-3 text-[15px] leading-normal text-ink-muted"
                >
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-ink" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <CopyLinkButton href={copyLinkHref} ariaLabel="Copy link to this start/sit verdict" />
        <CopyImageButton
          imageHref={copyImageHref}
          ariaLabel="Copy this start/sit verdict as an image"
          description={[verdict.verdictLine, verdict.conditionLine].filter(Boolean).join(" ")}
        />
      </div>
    </div>
  );
}

/**
 * Starters first, then the bench, each group already in descending projected
 * points (lib/start-sit/rank.ts). One `<ul role="list">` either way; only the
 * card `layout` prop and the wrapping classes change between the scroll row
 * and the stacked list.
 */
function CardRow({
  orderedIds,
  verdict,
  candidateById,
  projectionById,
  formatLabel,
  season,
  market,
  recentForm,
  scaleMax,
  layout,
  lineUnread,
}: {
  orderedIds: string[];
  verdict: StartSitVerdict;
  candidateById: Map<string, StartSitCandidate>;
  projectionById: Map<string, StartSitProjection>;
  formatLabel: string;
  season: number | null;
  market: StartSitBoardMarketMap | undefined;
  recentForm: StartSitBoardFormMap | undefined;
  scaleMax: number;
  layout: "row" | "stack";
  lineUnread?: boolean;
}) {
  const totalStarters = verdict.starters.length;

  const items: ReactNode[] = orderedIds.map((playerId) => {
    const candidate = candidateById.get(playerId);
    const projection = projectionById.get(playerId);
    if (!candidate || !projection) return null;

    const starterRank = verdict.starters.indexOf(playerId);
    const isStarter = starterRank !== -1;

    return (
      <li
        key={playerId}
        className={
          layout === "row"
            ? "w-[288px] shrink-0 snap-start sm:w-[320px] lg:w-auto lg:min-w-[300px] lg:max-w-[26rem] lg:flex-1"
            : undefined
        }
      >
        <StartSitCard
          candidate={candidate}
          projection={projection}
          call={isStarter ? "start" : "sit"}
          rank={isStarter ? starterRank + 1 : undefined}
          total={isStarter ? totalStarters : undefined}
          reason={isStarter ? undefined : sitReasonFor(projection)}
          formatLabel={formatLabel}
          market={market?.[playerId] ?? null}
          recentForm={recentForm?.[playerId] ?? null}
          missedWeek={lastMissedWeek(recentForm?.[playerId], season)}
          scaleMax={scaleMax}
          layout={layout}
          lineUnread={lineUnread}
        />
      </li>
    );
  });

  if (layout === "stack") {
    return (
      <ul role="list" className="max-w-2xl space-y-6">
        {items}
      </ul>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Start/sit player cards"
      className="ss-scroll overflow-x-auto"
    >
      <p className="sr-only">
        A horizontally scrolling row of {orderedIds.length} player cards, starters first. Use the &quot;Show as a
        list&quot; button above to read them stacked instead.
      </p>
      <ul role="list" className="flex snap-x snap-mandatory gap-4 p-3 [justify-content:safe_center]">
        {items}
      </ul>
    </div>
  );
}

/**
 * The shared top of every card's range strip: the highest ceiling on the
 * board (or projection, where a card has no ceiling), rounded up to a clean
 * multiple of five and never below five.
 */
function rangeScaleMax(projections: StartSitProjection[]): number {
  let peak = 0;
  for (const p of projections) {
    const top = p.ceiling ?? p.points;
    if (top != null && top > peak) peak = top;
  }
  return Math.max(5, Math.ceil(peak / 5) * 5);
}

/** "Bye week" for onBye, "Ruled out" for an "out" availability, undefined otherwise (a plain "Sit"). */
function sitReasonFor(projection: StartSitProjection): string | undefined {
  if (projection.onBye) return "Bye week";
  if (projection.availability === "out") return "Ruled out";
  return undefined;
}

/**
 * The confidence meter: a WinProbBar for the last starter against the first
 * benched player, or a plain sentence when confidence is null. Section 2.5
 * item 3.
 */
function ConfidenceMeter({
  verdict,
  candidateById,
  projections,
}: {
  verdict: StartSitVerdict;
  candidateById: Map<string, StartSitCandidate>;
  projections: StartSitProjection[];
}) {
  const lastStarterId = verdict.starters[verdict.starters.length - 1];
  const firstBenchId = verdict.bench[0];
  const lastStarter = lastStarterId ? candidateById.get(lastStarterId) : null;
  const firstBench = firstBenchId ? candidateById.get(firstBenchId) : null;
  const measured = verdict.confidence != null && lastStarter && firstBench;
  // Kickoffs, not thin history, are why there is no pair left to measure.
  const tooFewLeft =
    projections.some((p) => p.gameState) &&
    projections.filter((p) => !p.gameState && p.points != null && p.availability !== "out").length < 2;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Gauge aria-hidden="true" className="h-5 w-5 text-ink" />
          <h3 className="ss-display text-[22px] text-ink sm:text-[24px]">Confidence</h3>
        </div>
        {measured && (
          <span className="ss-tag ss-tag-ink uppercase">
            {START_SIT_CALL_LABEL_TEXT[verdict.callLabel]}
          </span>
        )}
      </div>
      {measured ? (
        <>
          <p className="mb-3 text-sm leading-relaxed text-ink-muted">
            {`Each player's chance to outscore the other in Week ${verdict.week}.`}
          </p>
          <WinProbBar
            homeName={(lastStarter as StartSitCandidate).name}
            awayName={(firstBench as StartSitCandidate).name}
            homeProb={verdict.confidence as number}
          />
        </>
      ) : tooFewLeft ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          Nothing to measure: fewer than two of these players can still be started this week.
        </p>
      ) : (
        <p className="text-sm leading-relaxed text-ink-muted">
          {START_SIT_CALL_LABEL_TEXT.unmeasured}: not enough graded history to put a probability on this call.
        </p>
      )}
    </div>
  );
}

/**
 * "We couldn't find X and Y. ..." plus "A and B play a position this tool
 * does not evaluate." plus, when the reader mixed sides of the ball, which
 * players were left off and why, combined into one alert. Null when every
 * requested slug resolved to a player on the board.
 */
export function buildMissingPlayersAlert(board: StartSitBoardData): string | null {
  const parts: string[] = [];

  if (board.notFoundSlugs.length > 0) {
    const count = board.notFoundSlugs.length;
    parts.push(
      `We couldn't find ${count === 1 ? "one of the players" : `${count} of the players`} you added. They may be inactive or the link may be out of date.`,
    );
  }

  // Spelled out ("linebacker", not "LB") so the sentence reads aloud (IDP-127).
  const describe = (list: StartSitBoardData["refusedPlayers"]) =>
    joinWithAnd(list.map((p) => `${p.name} (${positionNoun(p.position)})`));

  const unsupported = board.refusedPlayers.filter((p) => p.reason === "position");
  if (unsupported.length > 0) {
    const verb = unsupported.length === 1 ? "plays" : "play";
    parts.push(`${describe(unsupported)} ${verb} a position this tool does not evaluate.`);
  }

  const otherSide = board.refusedPlayers.filter((p) => p.reason === "other-side");
  if (otherSide.length > 0) {
    const verb = otherSide.length === 1 ? "was" : "were";
    parts.push(
      board.side === "defense"
        ? `${describe(otherSide)} ${verb} left off: the first player added is a defensive player, so this board compares defensive players, and they are scored on a different system from offensive players. Compare them on a board of their own.`
        : `${describe(otherSide)} ${verb} left off: the first player added is an offensive player, so this board compares offensive players, and defensive players are scored on a different system. Compare them on a board of their own.`,
    );
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

/** "A", "A and B", "A, B, and C". Small local copy of the same helper in lib/start-sit/reasons.ts, which does not export it. */
function joinWithAnd(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * ?p=&start=&week=&format=&source= (plus &league=&roster= in league mode) for both the copy-link URL and the OG
 * image URL (section 2.10), so a shared link and its preview image always
 * agree with each other and with the board that produced them. week is
 * included even at the live week: the plan's OG URL always carries it, and a
 * reader who saves the link across a week rollover should keep seeing THIS
 * week's verdict, not whatever week is live when they reopen it. source is
 * the value source only (board.sourceSlug), never the projection source,
 * which is not a reader choice.
 */
export function buildShareParams(
  board: StartSitBoardData,
  verdict: StartSitVerdict,
  league?: { leagueId: string; rosterId: number | null } | null,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("p", board.candidates.map((c) => c.slug).join(","));
  params.set("start", String(verdict.startCount));
  params.set("week", String(board.week));
  params.set("format", board.format.slug);
  if (board.sourceSlug) params.set("source", board.sourceSlug);
  if (league) {
    params.set("league", league.leagueId);
    if (league.rosterId !== null) params.set("roster", String(league.rosterId));
  }
  return params;
}
