import { isDefender } from "@/lib/site";
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import {
  PLAYER_PHOTO_RADIUS,
  PlayerHeadshot,
} from "@/components/player-headshot";
import { Panel } from "@/components/dashboard-panel";
// The one ordinal in the codebase. Two hand-rolled ternaries is how "3th" got
// onto a pick badge in the first place.
import { ordinal } from "@/components/league-schedule/format";
import { ReasonList } from "@/components/trade-ideas/reason-list";
import { ImpactWeeks } from "@/components/trade-ideas/impact-weeks";
import { VerdictTabs } from "@/components/trade-ideas/verdict-tabs";
import { PickTag } from "@/components/trade-ideas/pick-tag";
import { TradeOutcomePanel } from "@/components/trade-ideas/trade-outcome";
import { dropSeasonSentences } from "@/components/trade-ideas/season-text";
import {
  lineupChangeLabel,
  projPointsLabel,
  roundsToZero,
} from "@/lib/trade-finder/points-label";
import { buildTradeOutcome, type TradeOutcome } from "@/lib/trade-impact/outcome";
import { lineupGapSentence, simulationGapSentence } from "@/lib/trade-impact/reasons";
import type { PositionalWarContext } from "@/lib/trade-impact/asset-notes";
import { readerSideText } from "@/lib/signal-check/reader-sides";
import type { LeagueEmphasis } from "@/lib/league-emphasis";
import type {
  ImpactGaps,
  ResolvedAsset,
  TeamImpact,
  TradeImpact,
  TradeReasonKind,
} from "@/lib/trade-impact/types";

/**
 * The whole evaluation of one trade, suggested or built.
 *
 * TWO TABS, FOUR PANELS, ONE ORDER
 *   "Your season" carries the reasons, the week by week lineup effect, and what
 *   the deal does for the other team. "Value" carries what the assets are worth
 *   and the Signal Check second opinion. The two answer questions that routinely
 *   disagree, which is why they are two tabs rather than one long page: a deal
 *   can add value and cost wins, and a reader needs to check each without
 *   scrolling past the other. Inside a tab every panel is a real <section> with
 *   its own eyebrow and heading, so a screen reader user can jump straight to
 *   the part they care about.
 *
 * THE CALL COMES FIRST, OUTSIDE THE TABS
 *   components/trade-ideas/trade-outcome.tsx renders above all of this and says
 *   whether to take the deal. It sits outside the tab switch because it is true
 *   of the whole evaluation rather than of one half of it, and a reader who
 *   lands on the Value tab must not miss the answer.
 *
 *   That demotes the reasons panel from conclusion to evidence, which is what it
 *   always was. It is still the first thing to read inside the tab, but the
 *   biggest block on the SCREEN is now the call band.
 *
 * WHY A MISSING FIGURE GETS A SENTENCE
 *   `impact.gaps` is the model saying "I could not measure this", and the honest
 *   render of that is a sentence naming the reason. A zero would be a claim we
 *   have not earned, and a dash would leave a reader guessing whether the trade
 *   is neutral or whether the league is missing data. Both failures land hardest
 *   on someone hearing the page rather than scanning it, where "0.0" and "--"
 *   are read out as though they were results.
 *
 * BOTH SIDES SHOW EVERY FIGURE AT EVERY WIDTH
 *   The rule components/trade-finder-card.tsx sets for itself. Value, projected
 *   points, and age ride along on every asset, incoming and outgoing, on a phone
 *   as much as on a desktop. The only thing mobile changes is where the numbers
 *   wrap.
 *
 * Server component: props in, markup out. It fetches nothing. The tab switch is
 * the one client component, and it receives these panels as children.
 */

const UNAVAILABLE = "Not available";

const GAP_COPY = {
  simulation: "We could not simulate the season.",
  picks: "This league has no published pick values.",
} as const;

function fmtValue(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function fmtSigned(value: number, digits = 0): string {
  const rounded = Number(value.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)}`;
}

function fmtOdds(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return UNAVAILABLE;
  // A real chance that rounds to nothing is not a zero.
  if (value > 0 && value < 0.005) return "Under 1%";
  return `${Math.round(value * 100)}%`;
}

/**
 * Signal Check's explanation opens by restating its own verdict, which is right
 * on its own page and wrong here, where the verdict is the line directly above
 * it. Left alone it reads "Fair Trade. Fair Trade Neither side comes out ahead."
 * The same trim components/trade-finder-card.tsx applies for the same reason.
 */
function stripVerdictPrefix(explanation: string, verdict: string): string {
  const trimmed = explanation.trimStart();
  if (!trimmed.toLowerCase().startsWith(verdict.trim().toLowerCase())) {
    return explanation;
  }
  return trimmed.slice(verdict.trim().length).replace(/^[\s.:,-]+/, "");
}

/** Reasons that only mean something while there are weeks left to play. */
const SEASON_REASONS = new Set<TradeReasonKind>([
  "lineup-gain",
  "lineup-loss",
  "lineup-flat",
  "starts-often",
  "starts-rarely",
  "swings-weeks",
  "schedule-timing",
  "odds",
  "depth-cost",
  "fills-hole",
  "direction-fit",
  "direction-clash",
  "defender-caveat",
]);

/** Why there are no odds, by the cause the evaluation recorded. */
function oddsGapReason(gaps: ImpactGaps): string {
  return gaps.simulationCause
    ? simulationGapSentence(gaps.simulationCause)
    : GAP_COPY.simulation;
}

/** The call on value alone, whatever season figures arrived with the impact. */
function offseasonOutcome(impact: TradeImpact) {
  const outcome = buildTradeOutcome(
    { ...impact.mine, survivalBefore: null, survivalAfter: null },
    { ...impact.gaps, lineup: true, simulation: true, simulationCause: "season-over" },
    { value: impact.value },
  );
  return {
    ...outcome,
    // The page says once, at the top, why there is no season to measure.
    summary: outcome.summary.replace(", and there is no season left to measure.", "."),
  };
}

function sumValue(assets: ResolvedAsset[]): number {
  return assets.reduce((total, asset) => total + asset.value, 0);
}

export function TradeVerdict({
  impact,
  myTeamLabel,
  theirTeamLabel,
  sleeperLeagueId,
  positionalWarByPlayer,
  emphasis,
  showStrategyReason = true,
  seasonOver = false,
}: {
  /**
   * The season is over: the call is made on value and nothing built from the
   * finished season's projections or schedule is shown.
   */
  seasonOver?: boolean;
  /**
   * Print the one line saying which mode judged the call and why. False on the
   * suggestion tab, where the same line already sits beside the mode toggle.
   */
  showStrategyReason?: boolean;
  impact: TradeImpact;
  myTeamLabel: string;
  theirTeamLabel: string;
  /** For the asset card's Signal Guide link. */
  sleeperLeagueId: string;
  /** Read only; see lib/trade-impact/positional-war-context.ts. */
  positionalWarByPlayer?: Map<string, PositionalWarContext>;
  /**
   * Names the value half for this league. Wins lead in every format; this only
   * decides whether the second tab reads "Value" or "Leverage".
   */
  emphasis?: LeagueEmphasis;
}) {
  const mine = impact.mine;
  const outcome = seasonOver
    ? offseasonOutcome(impact)
    : buildTradeOutcome(mine, impact.gaps, {
        leagueKind: impact.leagueKind,
        strategy: impact.strategy,
        value: impact.value,
      });
  const reasons = seasonOver
    ? impact.reasons.filter(
        (r) =>
          !SEASON_REASONS.has(r.kind) &&
          // Their side reads on value alone unless a lineup figure is in it.
          !(r.kind === "their-side" && impact.theirs.lineupDelta !== null),
      )
    : impact.reasons;
  const caveats = seasonOver
    ? impact.caveats.map(dropSeasonSentences).filter(Boolean)
    : impact.caveats;

  const impactTab = (
    <div className="space-y-4">
      {/* 1. REASONS. The working behind the call above. */}
      <Panel
        id="trade-verdict-reasons"
        eyebrow="Reasons"
        title="What this trade does for you"
        helper="Every gain and every cost."
        headingLevel={3}
      >
        <ReasonList
          reasons={reasons}
          caveats={caveats}
          headingId="trade-verdict-reasons-title"
        />
      </Panel>

      {/* 2. PERFORMANCE. */}
      {!seasonOver && (
      <Panel
        eyebrow="Wins"
        title="Before and after"
        helper={`${myTeamLabel}, rest of season.`}
        headingLevel={3}
      >
        <PerformanceBody impact={impact} teamName={myTeamLabel} />
      </Panel>
      )}

      {/* 3. FOR THEM. */}
      <Panel
        eyebrow="Their side"
        title={`What it does for ${theirTeamLabel}`}
        helper="Why they might say yes."
        headingLevel={3}
      >
        {/* Two renders of the same content rather than one <details> that CSS
            forces open. A closed <details> hides its children through the UA
            shadow DOM, which no stylesheet of ours can reliably override, so
            "open above md" cannot be done with a media query alone. The variant
            that is display:none is out of the accessibility tree entirely, so
            nothing is announced twice, and both variants are ordinary keyboard
            content at the width where they render. */}
        <details className="group md:hidden">
          {/* inline-flex kills the disclosure triangle in every engine, so the
              chevron puts one back. It is the only thing a sighted reader has
              to say this expands; a screen reader is already told, which is why
              the icon is hidden from one and not the other. */}
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 ss-label font-semibold text-ink-muted hover:text-ink">
            <ChevronRight
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 motion-safe:transition-transform group-open:rotate-90"
            />
            Show their side
          </summary>
          <div className="mt-3">
            <TheirSide team={impact.theirs} gaps={impact.gaps} seasonOver={seasonOver} />
          </div>
        </details>
        <div className="hidden md:block">
          <TheirSide team={impact.theirs} gaps={impact.gaps} seasonOver={seasonOver} />
        </div>
      </Panel>

      {!seasonOver &&
        !(impact.weeksConsidered === 0 && impact.gaps.simulationCause === "chopped") && (
      <p className="text-xs leading-relaxed text-ink-subtle">
        {impact.weeksConsidered === 0 ? (
          impact.gaps.simulationCause === undefined ||
          impact.gaps.simulationCause === "season-over" ? (
            impact.gaps.noPlayoffs ? (
              "No games are left in this league, so there are no season odds to change."
            ) : (
              "No games are left in this league, so there are no win or playoff odds to change."
            )
          ) : (
            oddsGapReason(impact.gaps)
          )
        ) : (
          <>
            {impact.lineupSpan && mine.lineupDelta !== null && (
              <>
                Lineup points are averaged over{" "}
                {impact.lineupSpan.fromWeek === impact.lineupSpan.toWeek
                  ? `week ${impact.lineupSpan.fromWeek}`
                  : `weeks ${impact.lineupSpan.fromWeek} to ${impact.lineupSpan.toWeek}`}
                .{" "}
              </>
            )}
            The week by week figures{impact.gaps.simulation ? "" : " and odds"} cover the{" "}
            {impact.weeksConsidered} {impact.weeksConsidered === 1 ? "week" : "weeks"} left.
            {impact.gaps.oddsThroughWeek !== undefined &&
              ` The projected wins count games through week ${impact.gaps.oddsThroughWeek}.`}
            {impact.gaps.simulationCause === "playoffs" &&
              " A week your team has off on a bye is counted too."}
          </>
        )}
        {/* The lineup model is the one thing above that a reader cannot see the
            inputs for, so it says so once rather than per tile. */}
        {mine.weeksImproved + mine.weeksWorsened > 0 && (
          <>
            {" "}
            {mine.weeksImproved} get better, {mine.weeksWorsened} get worse.
          </>
        )}
      </p>
      )}
    </div>
  );

  const valueTab = (
    <div className="space-y-4">
      <Panel
        eyebrow="Value"
        title="What the assets are worth"
        helper={`${impact.formatDisplay} values from ${impact.sourceDisplay}.`}
        headingLevel={3}
      >
        <ValueBody impact={impact} outcome={outcome} seasonOver={seasonOver} />
      </Panel>

      <p className="text-xs leading-relaxed text-ink-subtle">
        {impact.formatDisplay} values from {impact.sourceDisplay}.
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* THE ANSWER, THEN THE WORKING.
          Above the tabs on purpose, and outside them: the call is true of the
          whole evaluation rather than of one tab, and burying it inside either
          would mean a reader on the other tab never sees it. It also settles
          what the tabs are FOR, which is checking the call rather than
          assembling it. */}
      {!seasonOver && showStrategyReason && impact.strategyReason && (
        <p className="text-xs leading-relaxed text-ink-muted">{impact.strategyReason}</p>
      )}
      <TradeOutcomePanel
        outcome={outcome}
        mine={mine}
        // No lineup model once the season is over, so no asset note reads one.
        gaps={seasonOver ? { ...impact.gaps, lineup: true } : impact.gaps}
        weeksConsidered={impact.weeksConsidered}
        isDynasty={impact.isDynasty}
        myTeamLabel={myTeamLabel}
        theirTeamLabel={theirTeamLabel}
        sleeperLeagueId={sleeperLeagueId}
        positionalWarByPlayer={seasonOver ? undefined : positionalWarByPlayer}
        seasonOver={seasonOver}
      />
      {/* "Your season" has no season left to be a tab about. */}
      {seasonOver ? (
        <>
          {impactTab}
          {valueTab}
        </>
      ) : (
        <VerdictTabs impact={impactTab} value={valueTab} emphasis={emphasis} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Performance                                                         */
/* ------------------------------------------------------------------ */

function PerformanceBody({
  impact,
  teamName,
}: {
  impact: TradeImpact;
  teamName: string;
}) {
  const t = impact.mine;
  const { lineup: noLineup, simulation: noSim } = impact.gaps;

  return (
    <div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {noLineup ? (
          <GapTile
            label="Points a week"
            reason={lineupGapSentence(impact.gaps)}
          />
        ) : (
          <BeforeAfterTile
            label="Points a week"
            before={t.lineupBefore}
            after={t.lineupAfter}
            digits={1}
            changeSuffix="a week"
            zeroChange="No change"
            emptyWords="No points projected"
            accent="accent"
          />
        )}
        {impact.gaps.simulationCause === "chopped" ? (
          // A chopped league plays against the cut line, not an opponent, so
          // its season figure is the chance of surviving this week.
          <OddsTile
            label="Survival odds this week"
            before={t.survivalBefore ?? null}
            after={t.survivalAfter ?? null}
            accent="accent"
            missingReason="We could not work out survival odds for this week."
          />
        ) : noSim ? (
          <>
            <GapTile label="Wins" reason={oddsGapReason(impact.gaps)} />
            {!impact.gaps.noPlayoffs && (
              <>
                <GapTile label="Playoff odds" reason={oddsGapReason(impact.gaps)} />
                <GapTile label="Title odds" reason={oddsGapReason(impact.gaps)} />
              </>
            )}
          </>
        ) : (
          <>
            {/* Wins, not a win-loss record: the model carries projected wins and
                nothing that would let us name the losses without inventing a
                game count. */}
            <BeforeAfterTile
              label="Wins"
              before={t.projectedWinsBefore}
              after={t.projectedWinsAfter}
              digits={1}
              changeSuffix="wins"
              accent="ink"
            />
            {!impact.gaps.noPlayoffs && (
              <>
                <OddsTile
                  label="Playoff odds"
                  before={t.playoffOddsBefore}
                  after={t.playoffOddsAfter}
                  accent="accent"
                />
                <OddsTile
                  label="Title odds"
                  before={t.titleOddsBefore}
                  after={t.titleOddsAfter}
                  accent="violet"
                />
              </>
            )}
          </>
        )}
      </dl>

      <div className="mt-4">
        {noLineup ? (
          <p className="text-sm leading-relaxed text-ink-muted">
            {lineupGapSentence(impact.gaps)}
          </p>
        ) : (
          <ImpactWeeks weeks={t.weeks} teamName={teamName} />
        )}
      </div>
    </div>
  );
}

/**
 * One before-and-after figure.
 *
 * The visible value reads "41.2 to 45.5" and the line under it states the
 * change with its unit spelled out, so a reader who lands on the number without
 * the column heading still knows what it counts.
 */
function BeforeAfterTile({
  label,
  before,
  after,
  digits,
  changeSuffix,
  zeroChange,
  emptyWords,
  accent,
}: {
  label: string;
  before: number | null;
  after: number | null;
  digits: number;
  changeSuffix: string;
  /** Words for a change that rounds to nothing, in place of "0.0". */
  zeroChange?: string;
  /** Words in place of the pair when both sides round to nothing. */
  emptyWords?: string;
  accent: "accent" | "violet" | "ink";
}) {
  if (before === null || after === null) {
    return <GapTile label={label} reason="Not computed yet." />;
  }
  const color =
    accent === "violet"
      ? "text-violet-ink"
      : accent === "accent"
        ? "text-accent"
        : "text-ink";
  const delta = after - before;
  if (emptyWords && Number(before.toFixed(digits)) === 0 && Number(after.toFixed(digits)) === 0) {
    return <GapTile label={label} reason={emptyWords} />;
  }
  return (
    <div className="border-t border-line-soft py-3">
      <dt className="ss-label text-ink-subtle">
        {label}
      </dt>
      {/* The change line lives INSIDE the dd. A div grouping inside a dl may
          contain dt and dd and nothing else, so a trailing p here is invalid
          and puts the whole group at risk of being dropped from the list
          structure a screen reader builds. Same shape as the tiles in
          components/league-schedule/team-season.tsx. */}
      <dd
        className={`ss-fig mt-0.5 text-lg font-bold ${color}`}
      >
        {before.toFixed(digits)} to {after.toFixed(digits)}
        <span className="ss-fig mt-0.5 block text-xs font-normal text-ink-muted">
          {zeroChange && Number(delta.toFixed(digits)) === 0
            ? zeroChange
            : `${fmtSigned(delta, digits)} ${changeSuffix}`}
        </span>
      </dd>
    </div>
  );
}

/**
 * Odds, before and after.
 *
 * The change line does NOT read "+17%". The two figures above it are already
 * percentages, and a percentage under two percentages reads as "17% more
 * likely", which is a different and larger claim than "up 17 points of chance".
 * So the number keeps its sign and the words name what moved.
 */
function OddsTile({
  label,
  before,
  after,
  accent,
  missingReason = GAP_COPY.simulation,
}: {
  label: string;
  before: number | null;
  after: number | null;
  accent: "accent" | "violet" | "ink";
  /** Why a side has no figure. */
  missingReason?: string;
}) {
  if (before === null || after === null) {
    return <GapTile label={label} reason={missingReason} />;
  }
  const color =
    accent === "violet"
      ? "text-violet-ink"
      : accent === "accent"
        ? "text-accent"
        : "text-ink";
  const points = Math.round(after * 100) - Math.round(before * 100);
  return (
    <div className="border-t border-line-soft py-3">
      <dt className="ss-label text-ink-subtle">
        {label}
      </dt>
      <dd
        className={`ss-fig mt-0.5 text-lg font-bold ${color}`}
      >
        {fmtOdds(before)} to {fmtOdds(after)}
        <span className="mt-0.5 block font-sans text-xs font-normal text-ink-muted">
          {points === 0 ? (
            "no change"
          ) : (
            <>
              <span className="ss-fig">
                {fmtSigned(points)}
              </span>{" "}
              percentage {Math.abs(points) === 1 ? "point" : "points"}
            </>
          )}
        </span>
      </dd>
    </div>
  );
}

/** A tile that says why it has nothing, rather than showing a zero. */
function GapTile({ label, reason }: { label: string; reason: string }) {
  return (
    <div className="border-t border-line-soft py-3">
      <dt className="ss-label text-ink-subtle">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold text-ink-subtle">
        {UNAVAILABLE}
        <span className="mt-0.5 block text-xs font-normal text-ink-subtle">
          {reason}
        </span>
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Value                                                               */
/* ------------------------------------------------------------------ */

function ValueBody({
  impact,
  outcome,
  seasonOver,
}: {
  impact: TradeImpact;
  outcome: TradeOutcome;
  seasonOver: boolean;
}) {
  const t = impact.mine;
  const valueIn = sumValue(t.incoming);
  const valueOut = sumValue(t.outgoing);
  // The gap and its direction are the call's own, so the top of the page and
  // this tile cannot disagree. Its totals may carry the package size
  // adjustment, which the raw totals beside it do not.
  const adjusted =
    Math.round(outcome.valueIn) !== Math.round(valueIn) ||
    Math.round(outcome.valueOut) !== Math.round(valueOut);

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AssetColumn
          title="You send"
          tone="out"
          assets={t.outgoing}
          total={valueOut}
          seasonOver={seasonOver}
        />
        <AssetColumn
          title="You receive"
          tone="in"
          assets={t.incoming}
          total={valueIn}
          seasonOver={seasonOver}
        />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <PlainTile
          label="Value out"
          value={fmtValue(valueOut)}
          accent="violet"
        />
        <PlainTile label="Value in" value={fmtValue(valueIn)} accent="accent" />
        <PlainTile
          label="Gap"
          value={`${Math.round(outcome.valueMarginPct)}%`}
          sub={
            outcome.valueFavors === "even"
              ? "About level"
              : outcome.valueFavors === "you"
                ? "Your way"
                : "Their way"
          }
        />
        {impact.gaps.picks ? (
          <GapTile label="Picks" reason={GAP_COPY.picks} />
        ) : (
          <PlainTile
            label="Picks"
            value={fmtSigned(t.pickCountDelta)}
            sub={
              t.pickCountDelta === 0
                ? "Same either way"
                : t.pickCountDelta > 0
                  ? "More than you had"
                  : "Fewer than you had"
            }
          />
        )}
      </dl>

      {adjusted && (
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          The gap includes an adjustment for package size, so it does not come straight from
          Value out and Value in. The value totals at the top of the page include the same
          adjustment.
        </p>
      )}

      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        Your roster goes from {fmtValue(t.valueBefore)} to{" "}
        {fmtValue(t.valueAfter)}, a change of {fmtSigned(t.valueDelta)}.{" "}
        {/* ageDelta compares the two SIDES of the deal, not two states of the
            roster: it is the value-weighted age of what you receive against
            what you send, and it knows nothing about the other players you
            keep. Describing it as a roster figure claimed one swap could move
            a thirty-man average by years, which a reader can check and
            disbelieve. Wording matches lib/trade-impact/reasons.ts. */}
        {t.ageDelta === null
          ? "There are not enough birthdates here to compare the ages of the two sides."
          : Math.abs(t.ageDelta) < 0.05
            ? "The two sides are about the same age."
            : `What you receive is ${Math.abs(t.ageDelta).toFixed(1)} years ${
                t.ageDelta < 0 ? "younger" : "older"
              } than what you send, weighted by value.`}
      </p>

      {impact.grade?.unread ? (
        <p className="ss-section mt-4 text-sm leading-relaxed text-ink-muted">
          Signal Check could not be loaded just now. Try again in a moment.
        </p>
      ) : impact.grade ? (
        <div className="ss-section mt-4">
          <h4 className="ss-kicker">
            Signal Check says
          </h4>
          <p className="mt-1.5 text-sm font-semibold text-ink">
            {readerSideText(impact.grade.verdictLabel)}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {stripVerdictPrefix(
              readerSideText(impact.grade.explanation),
              readerSideText(impact.grade.verdictLabel),
            )}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            {[
              `Graded on FF Beacon values in ${impact.grade.formatDisplay}`,
              impact.grade.confidenceLabel,
              impact.grade.tradeShapeLabel,
            ]
              .filter(Boolean)
              .join(", ")}
            .
          </p>
        </div>
      ) : (
        <p className="ss-section mt-4 text-sm leading-relaxed text-ink-muted">
          Signal Check has no second opinion on this deal, so the values above
          are the only pricing shown.
        </p>
      )}
    </div>
  );
}

function PlainTile({
  label,
  value,
  sub,
  accent = "ink",
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "accent" | "violet" | "ink";
}) {
  const color =
    accent === "violet"
      ? "text-violet-ink"
      : accent === "accent"
        ? "text-accent"
        : "text-ink";
  return (
    <div className="border-t border-line-soft py-3">
      <dt className="ss-label text-ink-subtle">
        {label}
      </dt>
      <dd
        className={`ss-fig mt-0.5 text-lg font-bold ${color}`}
      >
        {value}
        {sub && (
          <span className="mt-0.5 block font-sans text-xs font-normal text-ink-subtle">
            {sub}
          </span>
        )}
      </dd>
    </div>
  );
}

/**
 * One side of the deal.
 *
 * A ruled column per side. The heading names the side, and the arrow beside it
 * and the accent or violet text only back that up, because a tint is not a label
 * and a reader hearing the page never sees it.
 */
function AssetColumn({
  title,
  tone,
  assets,
  total,
  seasonOver,
}: {
  title: string;
  tone: "in" | "out";
  assets: ResolvedAsset[];
  total: number;
  seasonOver: boolean;
}) {
  const Icon = tone === "in" ? ArrowDownLeft : ArrowUpRight;
  const incoming = tone === "in";
  return (
    <section
      aria-label={`${title}, ${assets.length} ${
        assets.length === 1 ? "asset" : "assets"
      }, worth ${fmtValue(total)} in total`}
      className="border-t border-line-soft pt-3"
    >
      <h4
        className={`ss-label flex items-center gap-1.5 font-bold ${
          incoming ? "text-accent" : "text-violet-ink"
        }`}
      >
        <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        {title}
      </h4>
      {assets.length === 0 ? (
        <p className="mt-2.5 text-sm text-ink-muted">
          Nothing on this side yet.
        </p>
      ) : (
        <ul className="mt-2.5">
          {assets.map((asset) => (
            <li key={asset.kind === "player" ? asset.playerId : asset.key}>
              <AssetRow asset={asset} seasonOver={seasonOver} />
            </li>
          ))}
        </ul>
      )}
      <p className="ss-fig mt-2.5 text-sm font-semibold text-ink-muted">
        Total {fmtValue(total)}
      </p>
    </section>
  );
}

/**
 * One asset, as a ruled row.
 *
 * Every figure the model holds rides along at both breakpoints: position and
 * team, trade value, the weekly projection when there is one, the age when there
 * is one, and whether the player is parked on IR or taxi and so cannot start.
 * On a phone these wrap onto a second line rather than being dropped, because
 * the numbers ARE the argument and the reader on a phone is the one most likely
 * to be making the decision in the moment.
 */
function AssetRow({ asset, seasonOver }: { asset: ResolvedAsset; seasonOver: boolean }) {
  const shell = "flex items-center gap-3 border-b border-line-soft py-3";

  if (asset.kind === "pick") {
    return (
      <div className={shell}>
        <span
          aria-hidden="true"
          className={`ss-tag ss-tag-dashed flex h-10 w-10 shrink-0 items-center justify-center ${PLAYER_PHOTO_RADIUS}`}
        >
          {ordinal(asset.round)}
        </span>
        <span className="min-w-0 flex-1">
          {/* The same three facts the builder's picker showed: which pick, where
              in the round, and whose it originally was. A verdict that named the
              pick differently to the list it was chosen from would read as a
              different asset. */}
          <PickTag pick={asset} estimated={asset.positionEstimated} />
          <span className="mt-0.5 block text-xs text-ink-muted">
            Draft pick, value {fmtValue(asset.value)}
          </span>
        </span>
      </div>
    );
  }

  const detail = [asset.position, asset.team].filter(Boolean).join(", ");
  const figures = [
    isDefender(asset.position) && asset.value === 0 ? "No market value" : `value ${fmtValue(asset.value)}`,
    seasonOver ? null : projPointsLabel(asset.projPoints),
    asset.age !== null ? `age ${asset.age.toFixed(1)}` : null,
    asset.isInactive ? "cannot start, on IR or taxi" : null,
  ].filter(Boolean) as string[];

  return (
    <div className={shell}>
      {/* Decorative: the name is the text immediately beside it, and an alt
          repeating it would have a screen reader say it twice. */}
      <PlayerHeadshot
        sleeperId={asset.sleeperId}
        name=""
        size={40}
        className="shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{asset.name}</span>
        <span className="block text-xs text-ink-muted">
          {detail ? `${detail}. ` : ""}
          {figures.join(", ")}
        </span>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* For them                                                            */
/* ------------------------------------------------------------------ */

/**
 * The other side, compressed to the three figures that decide whether they say
 * yes. Compressed, never omitted: an acceptance band with no visible reasoning
 * behind it is a number the reader has to take on trust.
 */
function TheirSide({
  team,
  gaps,
  seasonOver,
}: {
  team: TeamImpact;
  gaps: ImpactGaps;
  seasonOver: boolean;
}) {
  return (
    <div>
      {!seasonOver && team.statusLabel && (
        <p className="ss-tag ss-tag-dashed mb-3">
          They read as a {team.statusLabel}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <PlainTile
          label="Their value"
          value={fmtSigned(team.valueDelta)}
          sub={
            team.valueDelta === 0
              ? "No change"
              : team.valueDelta > 0
                ? "They gain"
                : "They give up"
          }
          accent="violet"
        />
        {seasonOver ? null : team.lineupDelta === null ? (
          <GapTile
            label="Their lineup"
            reason={
              gaps.theirOut
                ? "They have no title left to play for, so lineup impact is unavailable."
                : lineupGapSentence({ ...gaps, readerOut: false })
            }
          />
        ) : (
          <PlainTile
            label="Their lineup"
            value={
              team.lineupDelta === null
                ? UNAVAILABLE
                : roundsToZero(team.lineupDelta)
                  ? lineupChangeLabel(team.lineupDelta)
                  : `${lineupChangeLabel(team.lineupDelta)}/wk`
            }
            sub="Points a week"
            accent="accent"
          />
        )}
        {/* A chopped league has no playoffs, so there are no odds to show. */}
        {seasonOver || gaps.noPlayoffs || gaps.simulationCause === "chopped" ? null : gaps.simulation ? (
          <GapTile label="Their playoff odds" reason={oddsGapReason(gaps)} />
        ) : (
          <div className="border-t border-line-soft py-3">
            <dt className="ss-label text-ink-subtle">
              Their playoff odds
            </dt>
            <dd className="ss-fig mt-0.5 text-lg font-bold text-ink">
              {fmtOdds(team.playoffOddsBefore)} to{" "}
              {fmtOdds(team.playoffOddsAfter)}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
