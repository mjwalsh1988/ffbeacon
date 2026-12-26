import { ArrowDownLeft, ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { PickTag } from "@/components/trade-ideas/pick-tag";
import { GuideTermLink } from "@/components/signal-guide/guide-term-link";
import { ordinal } from "@/components/league-schedule/format";
import { leaguePath } from "@/lib/league-links";
import { lineupChangeLabel } from "@/lib/trade-finder/points-label";
import {
  readAsset,
  assetFigures,
  byImportance,
  positionalWarSentence,
} from "@/lib/trade-impact/asset-notes";
import type {
  AssetTone,
  AssetVerdict,
  PositionalWarContext,
} from "@/lib/trade-impact/asset-notes";
import type { TradeOutcome, OutcomeCall } from "@/lib/trade-impact/outcome";
import type { ImpactGaps, ResolvedAsset, TeamImpact } from "@/lib/trade-impact/types";

/**
 * The answer, at the top, before any of the working.
 *
 * WHAT WAS WRONG WITH THE PAGE WITHOUT IT
 *   The evaluation opened on its reasons. Every one of them is true and none of
 *   them is what a reader came for. To learn whether to accept, they read four
 *   paragraphs, two tables and a week-by-week chart, and did the subtraction
 *   themselves. This says it in three words and then shows the arithmetic.
 *
 * THREE THINGS, IN THIS ORDER
 *   1. THE CALL. Take it, lean, close, decline, with the value margin printed
 *      big beside it and one sentence naming the measure that decided.
 *   2. THE BALANCE. One bar, two segments, who is getting more. Next to it the
 *      three season figures as deltas, because a trade that wins on value and
 *      loses on wins has to show both or it is lying by omission.
 *   3. THE ASSETS. Every piece with a large photo and a plain sentence on what
 *      it does for this roster. This is where "6,000 value" becomes "starts nine
 *      of eleven weeks for you", which is the fact a manager is actually after.
 *
 * COLOR IS NEVER THE ANSWER ON ITS OWN
 *   The call is a word before it is a color, every tone chip carries its own
 *   label, and each arrow icon is paired with text. The graph is aria-hidden
 *   with a sentence beneath it that states the same split in words, the pattern
 *   app/tools/trade-calculator/trade-margin-graph.tsx already set.
 *
 * WHY THE VERDICT IS NOT GENERATED
 *   See lib/trade-impact/outcome.ts. Every figure here comes from the model, by
 *   rules written out in the open, and the summary names one so the call can be
 *   argued with. An unarguable verdict is one nobody should trust.
 *
 * Server component: props in, markup out.
 */

/**
 * The stamp that carries the call word. The word is the text, so color is never
 * the only signal; the tint only says which way the call leans. Tilt alternates
 * so a run of verdicts does not look stamped by one machine.
 */
const CALL_STYLE: Record<OutcomeCall, string> = {
  take: "ss-stamp-accent",
  "lean-yes": "ss-stamp-accent",
  close: "",
  "lean-no": "ss-stamp-flare",
  decline: "ss-stamp-flare",
};

/** Tone tags always carry their own label; fill and border style differ too. */
const TONE_CHIP: Record<AssetTone, string> = {
  good: "ss-tag ss-tag-ink",
  bad: "ss-tag ss-tag-flare",
  neutral: "ss-tag ss-tag-dashed",
};

function fmtValue(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function signed(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)}`;
}

export function TradeOutcomePanel({
  outcome,
  mine,
  gaps,
  weeksConsidered,
  isDynasty,
  myTeamLabel,
  theirTeamLabel,
  sleeperLeagueId,
  positionalWarByPlayer,
  seasonOver = false,
}: {
  /** The season is over: the season strip and every season note are left out. */
  seasonOver?: boolean;
  outcome: TradeOutcome;
  mine: TeamImpact;
  gaps: ImpactGaps;
  weeksConsidered: number;
  isDynasty: boolean;
  myTeamLabel: string;
  theirTeamLabel: string;
  /** For the asset card's Signal Guide link. */
  sleeperLeagueId: string;
  /**
   * Positional WAR for this league season, keyed by Sleeper id. Read only,
   * built once by the page (lib/trade-impact/positional-war-context.ts) and
   * handed down; absent on a league with no cached curve, which is not an
   * error, so the block simply does not render for any asset.
   */
  positionalWarByPlayer?: Map<string, PositionalWarContext>;
}) {
  const stampClass = CALL_STYLE[outcome.call];

  return (
    // The call sits in a band: the answer huge in ss-display, the call word
    // stamped beside it. Inside a band every token takes its night value.
    <section aria-labelledby="trade-outcome-title" className="band">
      <div className="p-5 sm:p-8">
        <Headline outcome={outcome} stampClass={stampClass} />

        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          <div className={`min-w-0 ${seasonOver ? "lg:col-span-5" : "lg:col-span-3"}`}>
            <BalanceBar
              outcome={outcome}
              myTeamLabel={myTeamLabel}
              theirTeamLabel={theirTeamLabel}
            />
          </div>
          {!seasonOver && (
            <div className="min-w-0 lg:col-span-2">
              <SeasonStrip outcome={outcome} gaps={gaps} />
            </div>
          )}
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <AssetColumn
            direction="incoming"
            heading="You receive"
            teamLabel={theirTeamLabel}
            assets={mine.incoming}
            mine={mine}
            gaps={gaps}
            weeksConsidered={weeksConsidered}
            isDynasty={isDynasty}
            sleeperLeagueId={sleeperLeagueId}
            positionalWarByPlayer={positionalWarByPlayer}
            seasonOver={seasonOver}
          />
          <AssetColumn
            direction="outgoing"
            heading="You send"
            teamLabel={myTeamLabel}
            assets={mine.outgoing}
            mine={mine}
            gaps={gaps}
            weeksConsidered={weeksConsidered}
            isDynasty={isDynasty}
            sleeperLeagueId={sleeperLeagueId}
            positionalWarByPlayer={positionalWarByPlayer}
            seasonOver={seasonOver}
          />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Headline                                                            */
/* ------------------------------------------------------------------ */

function Headline({
  outcome,
  stampClass,
}: {
  outcome: TradeOutcome;
  stampClass: string;
}) {
  const hero = heroFigure(outcome);

  return (
    <div className="flex flex-wrap items-center gap-x-14 gap-y-6">
      {/* The verdict word, stamped. It is the section heading, so it is read
          once, as text. */}
      <div className="min-w-0 max-w-full px-3 py-2">
        <h2
          id="trade-outcome-title"
          className={`ss-stamp ss-stamp-lg max-w-full break-words max-sm:text-[44px] ${stampClass}`}
        >
          {outcome.headline}
        </h2>
      </div>

      {/* THE ONE HERO FIGURE: the measure this league kind plays for. Wins
          added in a head to head win-now league, survival odds in a chopped
          one, the value margin for a dynasty Rebuild. One text node, with the
          unit spelled out in the caption under it. */}
      <div className="min-w-0 flex-1 basis-[320px]">
        <p className="ss-kicker">The call</p>
        {/* A figure takes the hero size; words are set smaller. */}
        <p
          className={`ss-display mt-2 ${
            /^[+\-0-9]/.test(hero.figure)
              ? "text-[clamp(48px,6vw,88px)]"
              : "text-[clamp(32px,4vw,56px)]"
          }`}
        >
          {hero.figure}
        </p>
        <p className="ss-label mt-2 text-ink-subtle">{hero.caption}</p>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink">
          {outcome.summary}
        </p>
        {outcome.split && (
          <p className="ss-tag ss-tag-dashed mt-3 max-w-full whitespace-normal">
            Value and wins disagree on this one
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The hero figure for the call, chosen by what the call leaned on.
 *
 * Win-now (redraft, chopped, dynasty Compete): the season figure, survival odds
 * this week in a chopped league, projected wins added otherwise, falling back to
 * the lineup when the season could not be simulated. Rebuild and the old
 * status-based call: the value margin, with a caption saying who gains.
 */
function heroFigure(outcome: TradeOutcome): { figure: string; caption: string } {
  if (outcome.lens === "wins") {
    if (outcome.survivalDeltaPp !== null) {
      return {
        figure: signed(outcome.survivalDeltaPp, 0),
        caption: "percentage points of survival odds this week",
      };
    }
    if (outcome.winsDelta !== null) {
      return { figure: signed(outcome.winsDelta, 2), caption: "projected wins added" };
    }
    if (outcome.lineupDelta !== null) {
      const figure = lineupChangeLabel(outcome.lineupDelta);
      return {
        figure,
        caption: figure === "No change" ? "to your starting lineup" : "lineup points a week",
      };
    }
  }
  const caption =
    outcome.valueFavors === "even"
      ? "value gap, the sides are level"
      : outcome.valueFavors === "you"
        ? "value gap, you gain"
        : "value gap, they gain";
  return { figure: `${Math.round(outcome.valueMarginPct)}%`, caption };
}

/* ------------------------------------------------------------------ */
/* Balance bar                                                         */
/* ------------------------------------------------------------------ */

/**
 * One bar, two segments, who is getting more.
 *
 * A single split bar rather than two bars side by side: the question is how the
 * value divides, and a division reads as one thing being cut rather than as two
 * things being compared. The 50% mark is drawn so the eye can see which side of
 * even the split lands on without reading a number.
 *
 * Hidden from the accessibility tree with a sentence underneath, the same shape
 * app/tools/trade-calculator/trade-margin-graph.tsx uses.
 */
function BalanceBar({
  outcome,
  theirTeamLabel,
}: {
  outcome: TradeOutcome;
  myTeamLabel: string;
  theirTeamLabel: string;
}) {
  const you = Math.round(outcome.yourShare);
  const them = 100 - you;

  // Every figure here is one real text node. The bar itself is the only
  // drawing, and it is hidden because the two shares beside it already say
  // the same split in words.
  return (
    <div className="border-t border-line-soft pt-3">
      <p className="ss-kicker">Value balance</p>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2 text-sm font-bold">
          <span className="min-w-0 truncate">You get {you}%</span>
          <span className="min-w-0 truncate text-right">
            {theirTeamLabel} gets {them}%
          </span>
        </div>

        {/* A flat two-part bar: the ink part is you, the violet part is them.
            The shares are real text above and the bar only draws them. */}
        <div
          aria-hidden="true"
          className="relative mt-2 flex h-[18px] border border-ink"
        >
          <span className="h-full bg-ink" style={{ width: `${you}%` }} />
          <span className="h-full flex-1 bg-violet" />
          {/* Even, marked. Without it a 54/46 split and a 46/54 split look the
              same at a glance, and they are opposite answers. */}
          <span className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-lamp" />
        </div>

        <div className="ss-fig mt-2 flex items-baseline justify-between gap-2 text-xs text-ink-muted">
          <span>{fmtValue(outcome.valueIn)} value in</span>
          <span>{fmtValue(outcome.valueOut)} value out</span>
        </div>
      </div>

      {outcome.hasUnpriced && (
        <p className="mt-3 text-sm leading-relaxed text-ink-subtle">
          Pieces with no market value are left out of this balance.
        </p>
      )}

      {outcome.lopsided && (
        <p className="mt-3 border-l-2 border-line pl-3 text-sm leading-relaxed text-ink">
          A gap this wide is rarely accepted as it stands. Expect to add or ask for
          something.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Season strip                                                        */
/* ------------------------------------------------------------------ */

/**
 * The three season figures as deltas, next to the value bar rather than under
 * it, because the whole point is that they can disagree with it.
 *
 * These are the same numbers the Wins panel shows before and after. Here they
 * are only the change, because the change is what the trade caused and the
 * before-and-after is the working.
 */
function SeasonStrip({ outcome, gaps }: { outcome: TradeOutcome; gaps: ImpactGaps }) {
  const NOT_MEASURED = "Not measured";
  const lineupRow = {
    label: "Lineup, points a week",
    value:
      outcome.lineupDelta === null ? NOT_MEASURED : lineupChangeLabel(outcome.lineupDelta),
    // A change that rounds to nothing gets no arrow and no loss color.
    delta:
      outcome.lineupDelta !== null && lineupChangeLabel(outcome.lineupDelta) === "No change"
        ? 0
        : outcome.lineupDelta,
  };
  // A chopped league has no wins, playoffs or title to move: its season
  // figure is surviving the cut, so that row replaces the three.
  const rows: Array<{ label: string; value: string; delta: number | null }> =
    gaps.simulationCause === "chopped"
      ? [
          {
            label: "Survival odds this week, percentage points",
            value:
              outcome.survivalDeltaPp === null
                ? NOT_MEASURED
                : signed(outcome.survivalDeltaPp, 0),
            delta: outcome.survivalDeltaPp,
          },
          lineupRow,
        ]
      : [
          {
            label: "Projected wins",
            value: outcome.winsDelta === null ? NOT_MEASURED : signed(outcome.winsDelta),
            delta: outcome.winsDelta,
          },
          {
            label: "Playoff odds, percentage points",
            value:
              outcome.playoffDeltaPp === null
                ? NOT_MEASURED
                : signed(outcome.playoffDeltaPp, 0),
            delta: outcome.playoffDeltaPp,
          },
          {
            label: "Title odds, percentage points",
            value:
              outcome.titleDeltaPp === null ? NOT_MEASURED : signed(outcome.titleDeltaPp, 0),
            delta: outcome.titleDeltaPp,
          },
          lineupRow,
        ];

  return (
    <div className="h-full border-t border-line-soft pt-3">
      <p className="ss-kicker">What it does to your season</p>
      <dl className="mt-3 space-y-3">
        {rows.map((row) => (
          <div
            key={row.label}
            // Marks the row holding the team-specific wins figure, so a test
            // can confirm the Positional WAR block on the asset card below
            // never lands inside this container. See asset-notes.ts for why
            // the two numbers are kept apart.
            data-role={row.label === "Projected wins" ? "wins-metric" : undefined}
            className="flex items-baseline justify-between gap-3"
          >
            <dt className="min-w-0 text-sm text-ink-muted">{row.label}</dt>
            <dd
              className={`ss-fig shrink-0 text-base font-bold ${
                row.delta === null
                  ? "text-ink-subtle"
                  : row.delta < 0
                    ? "text-flare-ink"
                    : "text-ink"
              }`}
            >
              {/* The arrow is decorative; the sign is already in the number and
                  is what a screen reader reads. */}
              {row.delta !== null && row.delta > 0 && (
                <TrendingUp aria-hidden="true" className="mr-1 inline h-3.5 w-3.5" />
              )}
              {row.delta !== null && row.delta < 0 && (
                <TrendingDown aria-hidden="true" className="mr-1 inline h-3.5 w-3.5" />
              )}
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {((gaps.simulation && gaps.simulationCause !== "chopped") || gaps.lineup) && (
        <p className="mt-3 text-sm leading-relaxed text-ink-subtle">
          {gaps.simulation && gaps.simulationCause !== "chopped"
            ? gaps.simulationCause === "engine-switch"
              ? "Projections for this league are being rebuilt on a new projection source, so the odds cannot be measured yet."
              : gaps.simulationCause === "not-built"
                ? "Projections for every team in this league are not built yet, so the odds cannot be measured yet."
                : gaps.simulationCause === "out-of-date"
                  ? "The projections for this league are out of date, so the odds cannot be measured yet."
                  : "No regular season games left, so the odds cannot be measured."
            : "No weekly projections in this league, so the lineup cannot be measured."}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Assets                                                              */
/* ------------------------------------------------------------------ */

/**
 * How many pieces of the whole trade sit at one position.
 *
 * A positional note can only be pinned on an asset when it is the ONLY thing
 * moving at that position. Two receivers crossing in opposite directions net out
 * to one number, and hanging that number on either of them would credit or blame
 * him for the other's effect.
 */
function positionCounts(mine: TeamImpact): Map<string, number> {
  const counts = new Map<string, number>();
  for (const asset of [...mine.incoming, ...mine.outgoing]) {
    if (asset.kind !== "player") continue;
    counts.set(asset.position, (counts.get(asset.position) ?? 0) + 1);
  }
  return counts;
}

function AssetColumn({
  direction,
  heading,
  teamLabel,
  assets,
  mine,
  gaps,
  weeksConsidered,
  isDynasty,
  sleeperLeagueId,
  positionalWarByPlayer,
  seasonOver,
}: {
  seasonOver: boolean;
  direction: "incoming" | "outgoing";
  heading: string;
  teamLabel: string;
  assets: ResolvedAsset[];
  mine: TeamImpact;
  gaps: ImpactGaps;
  weeksConsidered: number;
  isDynasty: boolean;
  sleeperLeagueId: string;
  positionalWarByPlayer?: Map<string, PositionalWarContext>;
}) {
  const incoming = direction === "incoming";
  const Arrow = incoming ? ArrowDownLeft : ArrowUpRight;
  const sideTotal = assets.reduce((total, a) => total + a.value, 0);
  const ordered = [...assets].sort(byImportance);
  const counts = positionCounts(mine);
  const positionDeltaFor = (asset: ResolvedAsset): number | null => {
    if (asset.kind !== "player") return null;
    if ((counts.get(asset.position) ?? 0) !== 1) return null;
    const before = mine.positionBefore[asset.position];
    const after = mine.positionAfter[asset.position];
    if (typeof before !== "number" || typeof after !== "number") return null;
    return after - before;
  };

  return (
    <section
      aria-label={`${heading}, from ${teamLabel}`}
      className="min-w-0 border-t border-line-soft pt-3"
    >
      <h3 className="ss-display flex items-center gap-2 text-4xl">
        <Arrow aria-hidden="true" className="h-6 w-6 shrink-0" />
        {heading}
      </h3>
      <p className="mt-1 text-sm text-ink-muted">
        {teamLabel}, {fmtValue(sideTotal)} total value
      </p>

      {ordered.length === 0 ? (
        <p className="mt-3 border border-dashed border-line px-3 py-4 text-sm text-ink-muted">
          Nothing on this side.
        </p>
      ) : (
        <ul role="list" className="mt-3">
          {ordered.map((asset) => (
            <li key={asset.kind === "player" ? asset.playerId : asset.key}>
              <AssetCard
                asset={asset}
                seasonOver={seasonOver}
                verdict={readAsset(asset, {
                  direction,
                  sideTotal,
                  sideCount: ordered.length,
                  // Sorted by value, so the first row is the biggest piece.
                  isLargest: asset === ordered[0],
                  positionDelta: positionDeltaFor(asset),
                  weeksConsidered,
                  startWeeksByPlayer: mine.incomingStartWeeks ?? {},
                  outgoingStartWeeksByPlayer: mine.outgoingStartWeeks ?? {},
                  incomingStarterPointsByPlayer: mine.incomingStarterPoints ?? {},
                  outgoingStarterPointsByPlayer: mine.outgoingStarterPoints ?? {},
                  noLineup: gaps.lineup,
                  isDynasty,
                  positionalWarByPlayer,
                })}
                incoming={incoming}
                sleeperLeagueId={sleeperLeagueId}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * One asset, at the size it deserves.
 *
 * The photo is 64px rather than the 40 the rest of the site uses. This is the
 * section where a reader is deciding, and a face is what makes a name land as a
 * player rather than as a row in a table. It is the same square at every
 * breakpoint: shrinking it on a phone would take the one thing that makes this
 * section feel like a decision and turn it back into a list.
 *
 * A centerpiece gets a brighter frame, so which player the deal is actually
 * about is visible before anything is read.
 */
function AssetCard({
  asset,
  verdict,
  incoming,
  sleeperLeagueId,
  seasonOver,
}: {
  seasonOver: boolean;
  asset: ResolvedAsset;
  verdict: AssetVerdict;
  incoming: boolean;
  sleeperLeagueId: string;
}) {
  const centerpiece = verdict.role === "centerpiece";
  // Pick notes are all about this season or a projected finish, and the
  // "cannot start" note is about this week.
  const notes = !seasonOver
    ? verdict.notes
    : asset.kind === "pick"
      ? []
      : verdict.notes.filter((n) => n.label !== "Cannot start");
  const figures = seasonOver
    ? assetFigures(asset.kind === "player" ? { ...asset, projPoints: null } : asset).filter(
        (f) => f !== "No projection",
      )
    : assetFigures(asset);
  return (
    <div
      className={`border-b border-line-soft py-3 ${
        centerpiece ? "border-l-4 border-l-lamp pl-3" : ""
      }`}
      data-incoming={incoming ? "true" : undefined}
    >
      <div className="flex items-start gap-3">
        {asset.kind === "player" ? (
          <PlayerHeadshot
            sleeperId={asset.sleeperId}
            name=""
            size={64}
            className="shrink-0"
          />
        ) : (
          <span
            aria-hidden="true"
            className="ss-display flex h-16 w-16 shrink-0 items-center justify-center border-2 border-ink text-2xl"
          >
            {ordinal(asset.round)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {asset.kind === "player" ? (
            <>
              <p className="truncate text-base font-bold text-ink sm:text-lg">
                {asset.name}
              </p>
              <p className="text-sm text-ink-muted">
                {[asset.position, asset.team].filter(Boolean).join(", ")}
              </p>
            </>
          ) : (
            <PickTag pick={asset} estimated={asset.positionEstimated} />
          )}

          {/* Comma, not a middle dot. A screen reader reads the dot aloud or
              skips it depending on the engine, and neither is the pause a
              reader wants between three figures. CLAUDE.md bans it outright. */}
          <p className="ss-fig mt-1 text-xs text-ink-subtle">
            {figures.join(", ")}
          </p>
        </div>
      </div>

      {notes.length > 0 && (
        <ul role="list" className="mt-3 space-y-1.5">
          {notes.map((note) => (
            <li key={note.label} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className={`shrink-0 uppercase ${TONE_CHIP[note.tone]}`}>
                {note.label}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-relaxed text-ink-muted">
                {note.detail}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* League-wide scarcity for this asset's position, in its own block and
          never one of the notes above: those are roster-specific, and this
          number is read off a league-average team that owns nobody. See
          lib/trade-impact/asset-notes.ts and lib/positional-war/types.ts. */}
      {verdict.positionalWar && (
        <PositionalWarBlock
          context={verdict.positionalWar}
          sleeperLeagueId={sleeperLeagueId}
        />
      )}
    </div>
  );
}

/**
 * League-wide Positional WAR for one asset, kept apart from the notes above on
 * purpose: they describe what an asset does for THIS roster, and this number
 * describes the position in this league and knows nothing about who owns whom.
 * Constraint 3 of the extension plan: never the same column, row, or sentence
 * as a roster-specific figure such as projected wins.
 */
function PositionalWarBlock({
  context,
  sleeperLeagueId,
}: {
  context: PositionalWarContext;
  sleeperLeagueId: string;
}) {
  return (
    <div
      data-role="positional-war-block"
      className="mt-3 border-t border-line-soft pt-3"
    >
      <p className="ss-label font-bold text-violet-ink">
        Positional WAR (league-wide)
      </p>
      {/* The heading directly above already names the metric, so the sentence
          does not repeat it. */}
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        {positionalWarSentence(context)}
      </p>
      {/* Real text, not an icon: this is the "link to the Signal Guide term"
          constraint 2 requires, and it now opens the guide IN PLACE at the
          Positional WAR entry rather than navigating to a page where that
          entry happens to surface. Trade Ideas is a registered guide page
          (migration 0217) and the term is global (migration 0213), so the
          panel exists here and GuideTermLink renders its button form. On a
          route with no guide, or before hydration, it renders the League
          Overview link this control used to be. Min height and width both
          cover the 44px tap target on a card with little room to spare. */}
      <GuideTermLink
        heading="Positional WAR"
        fallbackHref={leaguePath(sleeperLeagueId)}
        label="What is Positional WAR?"
        ariaLabel="What is Positional WAR? Open the Signal Guide entry for it."
        fallbackAriaLabel="What is Positional WAR? Open the Signal Guide entry for it on the League Overview page."
        className="mt-1.5 inline-flex min-h-11 min-w-11 items-center px-1 text-left text-sm font-semibold text-accent underline underline-offset-2"
      />
    </div>
  );
}
