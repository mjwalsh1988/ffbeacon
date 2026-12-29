import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  Info,
  MessageSquareText,
  ScanSearch,
  Target,
  Trophy,
  Users,
  Wrench,
} from "lucide-react";
import { PLAYER_PHOTO_RADIUS, PlayerHeadshot } from "@/components/player-headshot";
import { SignalCheckNote } from "@/components/trade-ideas/signal-check-note";
import {
  dropPitchSeasonSentences,
  dropSeasonSentences,
} from "@/components/trade-ideas/season-text";
import { ordinal } from "@/components/league-schedule/format";
import { leagueHrefWithParams } from "@/lib/league-links";
import { managerPulseHref } from "@/lib/manager-pulse-href";
import { valueMarginOf } from "@/lib/trade-finder/value-margin";
import { lineupChangeLabel, projPointsLabel } from "@/lib/trade-finder/points-label";
import type { SimulatedFigures } from "@/lib/trade-impact/simulated";
import { PositionChip } from "@/components/position-chip";
import {
  ACCEPTANCE_LABEL,
  TRADE_POSITION_LABEL,
  readTradePosition,
  type SuggestionAsset,
  type TradeSuggestion,
} from "@/lib/trade-finder/types";
import type { SuggestionGrade } from "@/lib/trade-finder-grade";

/**
 * One suggested trade, rendered.
 *
 * The card is built to be HEARD as much as read. A screen reader user should get
 * the deal, the two impact sentences, and the caveats in that order without
 * needing to navigate a table, which is why the headline is a real heading, the
 * two sides are lists rather than columns, and every number that appears as a
 * chip is also stated in the prose underneath it.
 *
 * WHY BOTH SIDES ALWAYS SHOW EVERY FIGURE
 *   A trade card that shows what you gain and hides what you give up is a sales
 *   pitch. Value, projected points, and age sit on every asset on both sides, at
 *   every breakpoint. On a phone the assets stack and the figures move onto a
 *   second line inside each row; nothing is dropped, because the numbers ARE the
 *   argument and a reader on a phone is the one most likely to be making the
 *   decision in the moment.
 *
 * Presentational only. It fetches nothing and holds no state, so both surfaces
 * (the league tab and the cross-league panel) render the identical card.
 */

function fmtValue(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function fmtSigned(value: number, digits = 0): string {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${Math.abs(value).toFixed(digits)}`;
}

/** The value margin, through the one helper the builder's call also uses. */
function marginOf(suggestion: TradeSuggestion) {
  const totals = suggestion.valueTotals ?? {
    valueIn: suggestion.incoming.reduce((s, a) => s + a.value, 0),
    valueOut: suggestion.outgoing.reduce((s, a) => s + a.value, 0),
  };
  return valueMarginOf(totals.valueIn, totals.valueOut);
}

type Hero = { kind: "survival" | "wins" | "lineup" | "value"; figure: string; caption: string };

/**
 * The card's one hero figure: what this league kind plays for.
 *
 * Win-now (redraft, chopped, dynasty Compete): survival odds this week in a
 * chopped league, projected wins added otherwise, the lineup when neither can
 * be measured. Once the full evaluation under the card has run, its figure is
 * used, so the card and the evaluation show one number for the deal; before
 * that the card's own estimate shows and the caption says "about".
 *
 * Rebuild: the value gained, after the consolidation adjustment.
 */
function heroOf(
  suggestion: TradeSuggestion,
  mode: "win-now" | "rebuild",
  simulated: SimulatedFigures | null,
): Hero {
  const mine = suggestion.mine;
  if (mode === "rebuild") {
    const gained = suggestion.valueTotals
      ? suggestion.valueTotals.valueIn - suggestion.valueTotals.valueOut
      : mine.valueDelta;
    return {
      kind: "value",
      figure: fmtSigned(gained),
      caption: gained >= 0 ? "trade value you gain" : "trade value you give up",
    };
  }

  if (simulated?.survivalBefore != null && simulated.survivalAfter != null) {
    const pp = (simulated.survivalAfter - simulated.survivalBefore) * 100;
    return {
      kind: "survival",
      figure: fmtSigned(pp, 0),
      caption: `percentage points of survival odds this week, ${pct(simulated.survivalBefore)} to ${pct(simulated.survivalAfter)}`,
    };
  }
  if (mine.survivalDelta != null) {
    const before = suggestion.myBefore?.survival ?? null;
    const pp = mine.survivalDelta * 100;
    return {
      kind: "survival",
      figure: fmtSigned(pp, 0),
      caption:
        before === null
          ? "percentage points of survival odds this week, about"
          : `percentage points of survival odds this week, about ${pct(before)} to ${pct(Math.min(Math.max(before + mine.survivalDelta, 0), 1))}`,
    };
  }
  if (simulated?.winsBefore != null && simulated.winsAfter != null) {
    return {
      kind: "wins",
      figure: fmtSigned(simulated.winsAfter - simulated.winsBefore, 2),
      caption: `projected wins added, ${simulated.winsBefore.toFixed(1)} to ${simulated.winsAfter.toFixed(1)}`,
    };
  }
  if (mine.winsDelta !== null) {
    const before = suggestion.myBefore?.projectedWins ?? null;
    return {
      kind: "wins",
      figure: fmtSigned(mine.winsDelta, 2),
      caption:
        before === null
          ? "projected wins added, about"
          : `projected wins added, about ${before.toFixed(1)} to ${(before + mine.winsDelta).toFixed(1)}`,
    };
  }
  const lineup = simulated?.lineupDelta ?? mine.lineupDelta;
  const figure = lineupChangeLabel(lineup);
  return {
    kind: "lineup",
    figure,
    caption: figure === "No change" ? "to your starting lineup" : "lineup points a week",
  };
}

function pct(p: number): string {
  if (p > 0 && p < 0.005) return "under 1%";
  return `${Math.round(p * 100)}%`;
}

export function TradeFinderCard({
  suggestion,
  grade,
  sleeperLeagueId,
  linkUsername,
  headingId,
  leagueLabel,
  showGrade = true,
  builderHref,
  mode = "win-now",
  simulated = null,
  seasonOver = false,
}: {
  /**
   * The season is over: nothing built from its projections or schedule is
   * shown. Callers pass mode "rebuild" with it, so the hero is value.
   */
  seasonOver?: boolean;
  /**
   * Which figure leads: "win-now" (redraft, chopped, dynasty Compete) or
   * "rebuild" (dynasty Rebuild). Decides the hero, nothing else.
   */
  mode?: "win-now" | "rebuild";
  /** The full evaluation's season figures for this deal, once it has run. */
  simulated?: SimulatedFigures | null;
  suggestion: TradeSuggestion;
  grade: SuggestionGrade | null;
  sleeperLeagueId: string;
  linkUsername: string | null;
  /** Ties the card's heading to the region that owns it. */
  headingId: string;
  /** Shown in the cross-league panel, where the league is not implied. */
  leagueLabel?: string | null;
  /**
   * Whether to print Signal Check's verdict on the card.
   *
   * False when the surface is going to render a full evaluation underneath,
   * whose Value tab carries the same grade. Defaults to true so the portfolio
   * panel and any other caller keeps it without having to know why.
   */
  showGrade?: boolean;
  /**
   * Where this exact deal opens in the trade builder.
   *
   * OPTIONAL, and it has to stay that way. The same card renders on the
   * cross-league portfolio panel, where a deal can come out of any of the
   * reader's leagues and there is no single league page to open it in. Omitted,
   * the control is simply not drawn, rather than the card growing a link that
   * goes somewhere wrong.
   */
  builderHref?: string | null;
}) {
  const said = (text: string) => (seasonOver ? dropSeasonSentences(text) : text);
  const rationale = suggestion.rationale ? said(suggestion.rationale) : "";
  const whyYou = said(suggestion.whyYou);
  const whyThem = said(suggestion.whyThem);
  const caveats = seasonOver
    ? suggestion.caveats.map(dropSeasonSentences).filter(Boolean)
    : suggestion.caveats;

  const teamHref = (() => {
    const qs = new URLSearchParams();
    if (linkUsername) qs.set("username", linkUsername);
    return leagueHrefWithParams(
      sleeperLeagueId,
      `/teams/${suggestion.counterparty.rosterId}`,
      qs,
    );
  })();

  return (
    // The deal is the point of the page: a section rule opens it and the grade is
    // set huge in ss-display. Everything else is ruled rows.
    <article className="border-t border-line pt-6">
      <div className="flex flex-wrap items-center gap-2">
        <AcceptanceBadge suggestion={suggestion} />
        {leagueLabel && (
          <span className="ss-tag ss-tag-dashed inline-flex items-center gap-1.5">
            <Trophy aria-hidden="true" className="h-3 w-3" />
            {leagueLabel}
          </span>
        )}
        {/* The status word alone, with the icon carrying the "them" and the
            accessible name saying it in full. "They are a Rebuilder" was five
            words in a row of chips, and the sentence version is the one that
            matters, which is the one a screen reader now gets. */}
        {!seasonOver && suggestion.counterparty.statusLabel && (
          // Real text, not an aria-label on a span (which screen readers may
          // ignore): the words "Them:" are visible, so they name the chip for
          // everyone.
          <span className="ss-tag ss-tag-dashed inline-flex items-center gap-1.5">
            <Users aria-hidden="true" className="h-3 w-3" />
            Them: {suggestion.counterparty.statusLabel}
          </span>
        )}
      </div>

      {/* Manager Pulse, section 8.4: a short line under the acceptance band
          naming what this manager's own trading history says, distinct from
          whyThem so a screen reader hears it as its own fact rather than
          folded into the counterparty paragraph. Empty for a league nobody
          has looked up in Manager Pulse, so this block renders nothing then. */}
      {suggestion.tendencyNotes.length > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          <span className="sr-only">Manager Pulse: </span>
          {suggestion.tendencyNotes.join(" ")}
          {managerPulseHref(suggestion.counterparty.ownerHandle) && (
              <>
                {" "}
                <Link
                  href={managerPulseHref(suggestion.counterparty.ownerHandle) ?? ""}
                  aria-label={`Full Manager Pulse report for ${suggestion.counterparty.teamName}`}
                  className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-2 hover:underline"
                >
                  Full Manager Pulse report
                </Link>
              </>
            )}
        </p>
      )}

      <h3
        id={headingId}
        className="ss-display mt-3 text-3xl text-ink sm:text-4xl"
      >
        {suggestion.headline}
      </h3>

      {/* teamName is already formatTeamLabel output, so it carries the handle
          when there is one to carry. The line used to append ownerHandle after
          it as well, which printed the same handle twice, and the word "Open"
          did the job an underlined team name in the brand color already does. */}
      <p className="mt-1 text-sm text-ink-muted">
        <Link
          href={teamHref}
          aria-label={`Open ${suggestion.counterparty.teamName}`}
          className="font-semibold text-accent underline-offset-2 hover:underline"
        >
          {suggestion.counterparty.teamName}
        </Link>
      </p>

      {/* Why this deal is in front of you, before the deal itself.
          A reader who does not know why a suggestion was chosen reads the whole
          card as arbitrary, and on the cross-league panel it is the only thing
          that accounts for the league it came out of. Older bookmarks predate
          the field and simply do not render this block.

          A ruled note rather than a box. Between the headline and the two asset
          columns the bare quote read as a continuation of the sentence above
          it; with a rule over it, it is plainly a note ABOUT the deal. The icon
          replaces the "Why this one:" lead-in, which was three words spent
          saying what the rule already says. */}
      {rationale && (
        <div className="mt-3 flex gap-3 border-t border-line-soft pt-3">
          <ScanSearch
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-violet-ink"
          />
          <p className="text-sm leading-relaxed text-ink-muted">
            <span className="sr-only">Why this one: </span>
            {rationale}
          </p>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <AssetColumn
          title="You send"
          tone="out"
          assets={suggestion.outgoing}
          total={suggestion.outgoing.reduce((s, a) => s + a.value, 0)}
          seasonOver={seasonOver}
        />
        <AssetColumn
          title="You receive"
          tone="in"
          assets={suggestion.incoming}
          total={suggestion.incoming.reduce((s, a) => s + a.value, 0)}
          seasonOver={seasonOver}
        />
      </div>

      {/* Straight under the pieces, because that is where the thought lands:
          the deal is nearly right and one player wants swapping.

          THE LABEL NAMES THE PAYOFF, not the destination. This card already
          carries the Signal Check verdict, the lineup change, the value, the age
          and the reasons. What is one press away is the rest of the same
          evaluation the builder renders: projected wins and playoff odds before
          and after, and the week by week strip against your real schedule. A
          button that said only "Open in builder" made that sound like a detour
          to a different tool rather than the way to finish reading this deal. */}
      {/* THE LABEL NAMES WHAT IS LEFT TO GAIN, and that changed.
          It used to read "Full impact and edit", because the full impact WAS
          one press away. The evaluation now renders under this card, so the
          only thing the builder still offers is changing a piece, and a button
          promising an impact the reader has already scrolled past is a button
          that wastes their press. */}
      {builderHref && (
        <Link
          href={builderHref}
          aria-label="Open this trade in the builder to change any piece"
          className="ss-btn ss-btn-outline ss-btn-sm mt-3"
        >
          <Wrench aria-hidden="true" className="h-4 w-4 text-accent" />
          <span aria-hidden="true">Change a piece</span>
        </Link>
      )}

      <h4 className="ss-kicker mt-6 flex items-center gap-1.5">
        <Target aria-hidden="true" className="h-3.5 w-3.5" />
        What it does
      </h4>
      {/* ONE HERO, then the secondaries. The hero is the figure this league
          kind plays for (see heroOf), as one text node with its unit in the
          caption. Nothing is hidden at any breakpoint. */}
      {(() => {
        const hero = heroOf(suggestion, mode, simulated);
        const margin = marginOf(suggestion);
        const lineupDelta = simulated?.lineupDelta ?? suggestion.mine.lineupDelta;
        return (
          <>
            <div className="mt-2 border-t border-line-soft pt-3">
              {/* A figure takes the hero size; words are set smaller. */}
              <p
                className={`ss-display text-accent ${
                  /^[+\-0-9]/.test(hero.figure) ? "text-5xl sm:text-6xl" : "text-3xl sm:text-4xl"
                }`}
              >
                {hero.figure}
              </p>
              <p className="mt-2 text-xs text-ink-muted">{hero.caption}</p>
            </div>
            {/* Every secondary figure is a lineup or season one, or the hero
                again, so the list is left out once the season is over. */}
            {!seasonOver && (
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {hero.kind !== "lineup" && (
                <Readout
                  label="Your lineup, points a week"
                  value={lineupChangeLabel(lineupDelta)}
                  positive={lineupChangeLabel(lineupDelta).startsWith("+")}
                />
              )}
              {hero.kind !== "value" && (
                <Readout
                  label={
                    margin.favors === "even"
                      ? "Value gap, level"
                      : margin.favors === "you"
                        ? "Value gap, you gain"
                        : "Value gap, they gain"
                  }
                  value={`${Math.round(margin.marginPct)}%`}
                  positive={margin.favors !== "them"}
                />
              )}
              {hero.kind === "value" && suggestion.mine.winsDelta !== null && (
                <Readout
                  label="Projected wins, estimated"
                  value={fmtSigned(suggestion.mine.winsDelta, 2)}
                  positive={suggestion.mine.winsDelta > 0}
                />
              )}
              <Readout
                label="Their lineup, points a week"
                value={lineupChangeLabel(suggestion.theirs.lineupDelta)}
                positive={lineupChangeLabel(suggestion.theirs.lineupDelta).startsWith("+")}
              />
            </dl>
            )}
          </>
        );
      })()}

      {whyYou && <p className="mt-4 text-sm leading-relaxed text-ink">{whyYou}</p>}
      {whyThem && <p className="mt-2 text-sm leading-relaxed text-ink-muted">{whyThem}</p>}

      {/* Dropped when a full evaluation is going to render under this card,
          because its Value tab owns the grade there and printing the same
          verdict in both places is the redundancy `stripVerdictPrefix` exists to
          avoid, one level up. The decision is made from the caller's own props
          rather than from whether the evaluation has arrived yet, so the block
          does not vanish out of a card the reader is already reading. */}
      {grade && showGrade && (
        <div className="mt-4">
          <SignalCheckNote grade={grade} />
        </div>
      )}

      {caveats.length > 0 && (
        <div className="ss-section mt-4">
          <h4 className="ss-kicker flex items-center gap-1.5">
            <Info aria-hidden="true" className="h-3.5 w-3.5" />
            Worth knowing
          </h4>
          <ul className="mt-2 space-y-1">
            {caveats.map((caveat) => (
              <li key={caveat} className="text-sm leading-relaxed text-ink-muted">
                {caveat}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Collapsed, so it costs one line until somebody wants it. It is here
          because the clipboard can be blocked, and without it a reader who
          cannot copy has no way to reach the message at all. */}
      <details className="mt-4 border-t border-line-soft pt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 ss-label font-bold text-ink-muted hover:text-ink">
          <MessageSquareText aria-hidden="true" className="h-3.5 w-3.5" />
          The message
        </summary>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
          {seasonOver ? dropPitchSeasonSentences(suggestion.pitch) : suggestion.pitch}
        </p>
      </details>
    </article>
  );
}

/**
 * How likely the other manager is to engage.
 *
 * A band with a reason attached rather than a percentage, because a percentage
 * about a person we have never met is a number we made up. Color is never the
 * only signal: the band's word is the label, and the reason is in the accessible
 * description underneath it.
 */
function AcceptanceBadge({ suggestion }: { suggestion: TradeSuggestion }) {
  const likely = suggestion.acceptance === "likely";
  const worthAsking = suggestion.acceptance === "worth-asking";
  const tone = likely
    ? "ss-tag-ink"
    : worthAsking
      ? "text-accent"
      : "ss-tag-dashed text-ink-muted";
  // A third signal beside the word and the hue, so the three bands are told
  // apart with no color perception at all: a filled check for the one they
  // probably take, an open circle for the one worth asking, a dashed one for a
  // long shot.
  const Icon = likely ? CheckCircle2 : worthAsking ? CircleHelp : CircleDashed;
  return (
    <span
      className={`ss-tag inline-flex items-center gap-1.5 ${tone}`}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {ACCEPTANCE_LABEL[suggestion.acceptance]}
    </span>
  );
}

function AssetColumn({
  title,
  tone,
  assets,
  total,
  seasonOver,
}: {
  title: string;
  tone: "in" | "out";
  assets: SuggestionAsset[];
  total: number;
  seasonOver: boolean;
}) {
  const Icon = tone === "in" ? ArrowDownLeft : ArrowUpRight;
  const incoming = tone === "in";
  return (
    // Two ruled columns. The heading says which side is which, because a tint
    // is not a label.
    <section
      aria-label={`${title}, ${assets.length} ${assets.length === 1 ? "asset" : "assets"}, worth ${fmtValue(total)} in total`}
      className="border-t border-line-soft pt-3"
    >
      <h4
        className={`ss-kicker flex items-center gap-1.5 ${
          incoming ? "" : "text-violet-ink"
        }`}
      >
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        {title}
      </h4>
      <ul className="mt-3 space-y-2">
        {assets.map((asset) => (
          <li key={asset.kind === "player" ? asset.playerId : asset.key}>
            <AssetRow asset={asset} seasonOver={seasonOver} />
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-line-soft pt-3 text-xs font-semibold text-ink-muted">
        Total value {fmtValue(total)}
      </p>
    </section>
  );
}

/**
 * One asset, as its own ruled row.
 *
 * Each player and pick gets a row with a 1 px rule under it, because a trade is
 * a set of discrete things and running them together makes a three-for-one read
 * as a paragraph.
 *
 * Every figure we hold rides along at both breakpoints: position and team, trade
 * value, the weekly projection when there is one, and the age when there is one.
 * On a phone these wrap onto a second line rather than being dropped.
 */
function AssetRow({ asset, seasonOver }: { asset: SuggestionAsset; seasonOver: boolean }) {
  const shell =
    "flex items-center gap-3 border-b border-line-soft py-3";

  if (asset.kind === "pick") {
    return (
      <div className={shell}>
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 items-center justify-center ss-tag ss-tag-dashed ${PLAYER_PHOTO_RADIUS}`}
        >
          {ordinal(asset.round)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">{asset.label}</span>
          <span className="block text-xs text-ink-muted">
            {asset.value > 0 ? `Draft pick, value ${fmtValue(asset.value)}` : "Draft pick, No market value"}
          </span>
        </span>
      </div>
    );
  }

  // Spoken in full. Several screen readers spell "RB" out one letter at a time,
  // and a position group is the thing this card is most likely to have been
  // filtered on, so it is the last abbreviation that should arrive as letters.
  const position = readTradePosition(asset.position);
  const spokenPosition = position ? TRADE_POSITION_LABEL[position] : asset.position;
  const figures = [
    `value ${fmtValue(asset.value)}`,
    !seasonOver && asset.projPoints !== null ? projPointsLabel(asset.projPoints) : null,
    asset.age !== null ? `age ${asset.age.toFixed(1)}` : null,
  ].filter(Boolean) as string[];

  return (
    <div className={shell}>
      {/* The component supplies its own shape and border, so nothing here needs
          to restate either. Decorative, because the name is the text immediately
          beside it and an alt repeating it would have a screen reader say it
          twice. */}
      <PlayerHeadshot sleeperId={asset.sleeperId} name="" size={40} className="shrink-0" />
      <span className="min-w-0 flex-1">
        {/* The position moved out of the detail line and onto the name, in the
            shared position tag (components/position-chip). A card
            produced by a position filter has to make the position findable at a
            glance, and it was previously the first word of a gray run-on
            beginning "RB, PHI. value 6,412, 14.2 pts/wk, age 24.1".

            aria-hidden, and the position is restated in the detail line's
            visually hidden text, so a screen reader hears the name followed by
            "Running back, PHI" rather than an abbreviation spelled out
            mid-sentence. */}
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-bold text-ink">{asset.name}</span>
          {asset.position && (
            <span aria-hidden="true">
              <PositionChip position={asset.position} />
            </span>
          )}
        </span>
        <span className="block text-xs text-ink-muted">
          <span className="sr-only">
            {[spokenPosition, asset.team].filter(Boolean).join(", ")}.{" "}
          </span>
          <span aria-hidden="true">{asset.team ? `${asset.team}. ` : ""}</span>
          {figures.join(", ")}
        </span>
      </span>
    </div>
  );
}

/**
 * One secondary figure.
 *
 * The figure is ONE real text node, read the same by eye and by ear. The unit
 * lives in the label ("Your lineup, points a week"), so the number needs no
 * hidden copy. The old build drew an aria-hidden figure beside an sr-only
 * sentence, which is the double rendering the project rules forbid.
 */
function Readout({
  label,
  value,
  positive,
}: {
  label: string;
  value: string;
  positive: boolean;
}) {
  return (
    <div className="border-t border-line-soft py-3">
      <dt className="ss-label text-ink-muted">
        {label}
      </dt>
      <dd
        className={`ss-fig mt-0.5 font-black ${
          // A number takes the secondary size; a null in words stays small so
          // it fits a two-column phone row.
          /^[+\-0-9]/.test(value) ? "ss-display text-3xl" : "text-sm"
        } ${positive ? "text-signal-success" : "text-ink"}`}
      >
        {value}
      </dd>
    </div>
  );
}
