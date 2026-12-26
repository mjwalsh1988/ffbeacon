import { Plus, Minus, ArrowRight, Coins, Layers } from "lucide-react";
import {
  hasNoPricedAsset,
  NO_VERDICT_LABEL,
  partialGradeNote,
  ungradedReason,
} from "@/lib/trade-grading/partial";
import { PickSourceNotice } from "@/components/trade-ideas/pick-source-notice";
import type { TradeAnalysis, TradeSide } from "@/lib/trade-analyzer";
import { ownerLine } from "@/lib/team-label";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { PlayerHeadshot } from "@/components/player-headshot";
import { CopyLinkButton } from "@/components/copy-link-button";
import { BeaconValue, BEACON_SOURCE_SLUG } from "@/components/beacon-value-icon";
import { PickOutcomeBlock } from "@/components/pick-outcome-block";
import { pickOutcomeKey, type TradePickOutcomes } from "@/lib/pick-outcomes";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import { leaguePath } from "@/lib/league-links";

export type TransactionRowData = {
  /** Sleeper transaction id (used in trade share links). */
  sleeperTransactionId: string;
  /** "trade" | "waiver" | "free_agent" | "commissioner", display label is derived. */
  type: string;
  status: string | null;
  week: number | null;
  season: number | null;
  /** ISO timestamp of the Sleeper-side creation event. */
  createdAtSleeper: string | null;
  /** Map of sleeper_player_id → receiving roster_id. */
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  /** Normalized draft pick array (see lib/league-pulse.normalizeDraftPicks). */
  draftPicks: unknown[];
  /** Sleeper waiver_budget transfer array. */
  waiverBudget: Array<{ sender: number; receiver: number; amount: number }>;
  /** Resolved player metadata (for non-trade types). For trades we use
   * analysis.sides instead so values render alongside names. */
  playerLookup: Record<
    string,
    { name: string; position: string | null; team: string | null }
  >;
  /** Per-roster identity for the involved rosters. */
  rosterIdentities: Record<
    number,
    { teamName: string; ownerHandle: string | null; avatarId: string | null }
  >;
  /** Trade-only analysis result. null for non-trade types. */
  analysis: TradeAnalysis | null;
  /** A read failed, so this trade's grade and values are left off. */
  valuesFailed?: boolean;
};

type TransactionRowProps = {
  data: TransactionRowData;
  sleeperLeagueId: string;
  /** When true, render the share/copy link button. False on the OG card / OG
   * preview where we don't want clipboard buttons. */
  showShareLink?: boolean;
  /** What this trade's used picks became (lib/pick-outcomes.ts). */
  pickOutcomes?: TradePickOutcomes;
};

/**
 * One-row renderer used by both the Transactions tab (recent 10) and the
 * full /leagues/[id]/transactions feed.
 *
 * Trades render side-by-side acquired-by-team layouts with per-side value
 * totals and a verdict. Waivers and free-agent moves render the plain
 * adds/drops list. Mobile-first: rows stack on narrow viewports; nothing
 * is hidden by responsive utilities.
 */
export function TransactionRow({
  data,
  sleeperLeagueId,
  showShareLink = true,
  pickOutcomes,
}: TransactionRowProps) {
  const typeLabel = formatTypeLabel(data.type);
  const isTrade = data.type === "trade";
  const isComplete = (data.status ?? "").toLowerCase() === "complete";
  const tradeSource = data.analysis?.context.sourceSlug ?? null;
  const tradeImageHref = `/api/og/trade/${data.sleeperTransactionId}${
    tradeSource ? `?source=${encodeURIComponent(tradeSource)}` : ""
  }`;

  // A 3 px ink rule opens each entry in the stacked feed, so the eye has an
  // unambiguous place where the next one starts. The type is written in words.

  return (
    <article
      className="border-t border-line-soft py-4"
      aria-label={typeLabel}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <TypePill type={data.type} label={typeLabel} />
          {data.week != null && (
            <span className="ss-tag">
              {data.week === 0 ? "Preseason" : `Week ${data.week}`}
            </span>
          )}
          {data.season != null && <span className="ss-tag">{data.season}</span>}
          {!isComplete && data.status && (
            <span
              className="ss-tag ss-tag-dashed"
              aria-label={`Status: ${data.status}`}
            >
              {data.status}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {data.createdAtSleeper && (
            <time
              dateTime={data.createdAtSleeper}
              className="text-sm text-ink-muted"
            >
              {formatDateLabel(data.createdAtSleeper)}
            </time>
          )}
          {showShareLink && isTrade && (
            <>
              <CopyLinkButton
                href={`${leaguePath(sleeperLeagueId, "/transactions")}#tx-${data.sleeperTransactionId}`}
                ariaLabel={`Copy link to this trade`}
                size="sm"
              />
              {/* The share image is pinned to the same source the analysis
                  below was priced with, so the picture and the row agree. */}
              <CopyLinkButton
                href={tradeImageHref}
                prewarmHref={tradeImageHref}
                icon="image"
                noun="Image link"
                ariaLabel="Copy shareable image link for this trade"
                size="sm"
              />
            </>
          )}
        </div>
      </header>

      {isTrade && data.analysis ? (
        <>
          <TradeAnalyzerBody analysis={data.analysis} pickOutcomes={pickOutcomes} />
          <FaabTransfers
            transactionId={data.sleeperTransactionId}
            waiverBudget={data.waiverBudget}
            rosterIdentities={data.rosterIdentities}
            note="The totals above do not count FAAB."
          />
        </>
      ) : (
        <>
        {data.valuesFailed && (
          <p className="mt-3 text-sm text-ink-muted">
            We could not load the grade for this trade. Try again soon.
          </p>
        )}
        <MovesBody
          transactionId={data.sleeperTransactionId}
          adds={data.adds}
          drops={data.drops}
          draftPicks={data.draftPicks}
          waiverBudget={data.waiverBudget}
          playerLookup={data.playerLookup}
          rosterIdentities={data.rosterIdentities}
          pickOutcomes={pickOutcomes}
        />
        </>
      )}
    </article>
  );
}

function TypePill({ type, label }: { type: string; label: string }) {
  // The type is a tag with its word in it: trades filled ink, waivers plain,
  // everything else dashed, so the three differ without color.
  const tone =
    type === "trade" ? "ss-tag-ink" : type === "waiver" ? "" : "ss-tag-dashed";
  return (
    <span className={`ss-tag uppercase ${tone}`}>
      {label}
    </span>
  );
}

function TradeAnalyzerBody({
  analysis,
  pickOutcomes,
}: {
  analysis: TradeAnalysis;
  pickOutcomes?: TradePickOutcomes;
}) {
  const { sides, hasMissingValues, context, partial, unpricedCount, noPricedSide, unvaluedPicks } =
    analysis;
  // Player values come from the user-selected value source; mark them when
  // that source is FF Beacon. Pick rows never get the mark; the notice below
  // says when some were priced by another source.
  const valueIsBeacon = context.sourceSlug === BEACON_SOURCE_SLUG;

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {sides.map((side) => (
          <TradeSideCard
            key={side.rosterId}
            side={side}
            valueIsBeacon={valueIsBeacon}
            pickOutcomes={pickOutcomes}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3 text-sm">
        <p className="font-semibold text-ink">
          <span className="text-ink-muted">Verdict: </span>
          {NO_VERDICT_LABEL}
        </p>
        <p className="text-xs text-ink-muted">
          Values via {context.sourceDisplay}, {context.formatDisplay}
        </p>
      </div>

      <p className="text-xs text-ink-muted">{ungradedReason(sides.length, noPricedSide, unvaluedPicks)}</p>

      <PickSourceNotice
        pickSourceDisplay={context.pickSourceDisplay}
        sourceDisplay={context.sourceDisplay}
        partial={context.pickSourcePartial}
      />

      {partial && (
        <p className="text-xs text-ink-muted">
          {partialGradeNote(unpricedCount)}
        </p>
      )}

      {/* The generic caveat is for a value we expected and could not find. A
          defender is not that, and the partial line above already says so. */}
      {hasMissingValues && sides.some((s) => [...s.players, ...s.picks].some((a) => a.noValue && !("unpriced" in a && a.unpriced))) && (
        <p className="text-xs text-signal-warning" role="status">
          Some assets in this trade lack value data; totals may be incomplete.
        </p>
      )}
    </div>
  );
}

function sidePickOutcome(
  outcomes: TradePickOutcomes | undefined,
  rosterId: number,
  pick: TradeSide["picks"][number],
) {
  return pick.originalRosterId == null
    ? undefined
    : outcomes?.get(
        pickOutcomeKey(pick.season, pick.round, pick.originalRosterId, rosterId),
      );
}

function TradeSideCard({
  side,
  valueIsBeacon,
  pickOutcomes,
}: {
  side: TradeSide;
  valueIsBeacon: boolean;
  pickOutcomes?: TradePickOutcomes;
}) {
  return (
    <section
      aria-labelledby={`side-${side.rosterId}-name`}
      className="border-t border-line-soft pt-3"
    >
      <header className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3
            id={`side-${side.rosterId}-name`}
            className="truncate text-sm font-semibold text-ink"
          >
            {side.teamName}
          </h3>
          {ownerLine(side.teamName, side.ownerHandle) && (
            <p className="truncate text-xs text-ink-subtle">
              {ownerLine(side.teamName, side.ownerHandle)}
            </p>
          )}
        </div>
        {/* ARIA prohibits an accessible name on a paragraph (role=generic), so
            the label here was honored by some browsers and dropped by others.
            The words live in the DOM instead. */}
        {hasNoPricedAsset(side) ? (
          <p className="text-xs text-ink-subtle">Total: no market value</p>
        ) : (
          <p className="ss-fig text-lg font-semibold text-ink">
            <span className="sr-only">Total value received, </span>
            <BeaconValue show={valueIsBeacon}>
              {formatValue(side.totalValue)}
            </BeaconValue>
            <span className="sr-only"> points</span>
          </p>
        )}
      </header>
      <p className="mt-1 text-xs uppercase tracking-wider text-ink-subtle">Acquired</p>
      {/*
        NO aria-label ON THESE ROWS.
        A listitem takes its name from the author, so an aria-label here either
        covers the row's visible content (VoiceOver reads the name and stops)
        or is announced on top of it (NVDA browse mode reads both, so every row
        is heard twice). Either way the reader is worse off than with plain
        text. The expansions a label used to carry ("2024 round 1, slot 4"
        rather than "2024 R1.04") are in the DOM instead, as sr-only spans
        beside an aria-hidden shorthand, so the same words are both seen and
        heard exactly once.
      */}
      <ul className="mt-2 space-y-1.5" role="list">
        {side.players.map((p) => (
          <li
            key={`${side.rosterId}-p-${p.sleeperId}`}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              {/* Decorative: the name is text right beside it. See the
                  PlayerHeadshot `name` prop contract. */}
              <PlayerHeadshot
                sleeperId={p.sleeperId}
                position={p.position ?? ""}
                name=""
                size={20}
              />
              <span className="min-w-0 truncate text-ink">{p.name}</span>
              <PlayerMetaTag position={p.position} team={p.team} />
            </div>
            <span className="shrink-0 font-mono text-sm tabular-nums text-ink-muted">
              {p.noValue ? (
                // Words, never a dash or a zero (plan R-19): one text node, the
                // same for sight and screen reader.
                <span className="font-sans text-xs not-italic text-ink-subtle">No market value</span>
              ) : (
                <>
                  <span className="sr-only">value, </span>
                  <BeaconValue show={valueIsBeacon}>{formatValue(p.value)}</BeaconValue>
                </>
              )}
            </span>
          </li>
        ))}
        {side.picks.map((p, i) => {
          const labelText = p.pickLabel
            ? `${p.season} R${p.pickLabel}`
            : `${p.season} ${ordinal(p.round)} round`;
          // An estimated slot says so, in the row and in what is read out.
          const pool = p.positionEstimated ? `projected ${p.pickPosition}` : p.pickPosition;
          const slotAria = p.pickLabel
            ? `${p.season} round ${p.round}, slot ${p.slot}`
            : `${p.season} ${ordinal(p.round)} round pick (${pool})`;

          // A startup pick was priced as the player at its seat, so the row says
          // which player. The second line is shown at EVERY width: it is the
          // difference between a rookie-pick price and a real one, and hiding it
          // on a phone would hide the only evidence of which one this is.
          const startupLine = p.startup
            ? p.startup.unresolvedNote ??
              [
                p.startup.playerName,
                p.startup.position,
                p.startup.simulated ? "projected, pick not yet made" : "drafted here",
              ]
                .filter(Boolean)
                .join(", ")
            : null;

          // A startup pick already names its player on its own line.
          const outcome = p.startup
            ? undefined
            : sidePickOutcome(pickOutcomes, side.rosterId, p);

          return (
            <li
              key={`${side.rosterId}-pick-${i}`}
              className="flex flex-wrap items-start justify-between gap-2 text-sm"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <PickToken />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {/* "2024 R1.04" is seen; "2024 round 1, slot 4" is heard. */}
                    <span aria-hidden="true" className="text-ink">
                      {labelText}
                    </span>
                    <span className="sr-only">
                      {p.startup ? `Startup draft pick, ${slotAria}` : slotAria}
                    </span>
                    {!p.pickLabel && (
                      <span aria-hidden="true" className="shrink-0 text-xs text-ink-muted">
                        {pool}
                      </span>
                    )}
                    {/*
                      Purely visual. The words "Startup draft pick" are already
                      in the sr-only line above, so announcing the pill too would
                      repeat them. Gated on p.startup, the same condition that
                      writes those words, so the two can never disagree.
                    */}
                    {p.startup && (
                      <span
                        aria-hidden="true"
                        className="ss-tag ss-tag-dashed shrink-0"
                      >
                        Startup
                      </span>
                    )}
                  </span>
                  {startupLine && (
                    <span className="mt-0.5 block break-words text-xs text-ink-subtle">
                      {startupLine}
                    </span>
                  )}
                </span>
              </div>
              <span className="shrink-0 font-mono text-sm tabular-nums text-ink-muted">
                {p.noValue ? (
                  <span className="font-sans text-xs not-italic text-ink-subtle">No market value</span>
                ) : (
                  <>
                    <span className="sr-only">value, </span>
                    {formatValue(p.value)}
                  </>
                )}
              </span>
              {outcome && (
                <div className="w-full pl-7">
                  <PickOutcomeBlock outcome={outcome} />
                </div>
              )}
            </li>
          );
        })}
        {side.players.length === 0 && side.picks.length === 0 && (
          <li className="text-xs text-ink-subtle italic">No assets received.</li>
        )}
      </ul>
    </section>
  );
}

type PlayerMeta = { name: string; position: string | null; team: string | null };
type RosterIdentity = {
  teamName: string;
  ownerHandle: string | null;
  avatarId: string | null;
};

/**
 * FAAB that moved between teams, shown wherever a transaction is, graded or
 * not. Renders nothing when none moved.
 */
export function FaabTransfers({
  transactionId,
  waiverBudget,
  rosterIdentities,
  note,
}: {
  transactionId: string;
  waiverBudget: Array<{ sender: number; receiver: number; amount: number }>;
  rosterIdentities: Record<number, RosterIdentity>;
  /** Said under a grade or a total, which leave the money out. */
  note?: string;
}) {
  if (waiverBudget.length === 0) return null;
  const headingId = `faab-heading-${transactionId}`;
  return (
    <section aria-labelledby={headingId} className="mt-4 border-t border-line-soft pt-3">
      <h3
        id={headingId}
        className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
      >
        <Coins aria-hidden="true" className="h-3.5 w-3.5 text-signal-positive" />
        FAAB transfer
      </h3>
      <ul className="mt-2 space-y-1.5" role="list">
        {waiverBudget.map((b, i) => (
          // No aria-label on the listitem, same reasoning as the trade rows.
          // The arrow is the only thing that carried meaning visually, so the
          // words it stands for are an sr-only span.
          <li key={`faab-${i}`} className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-ink">{labelFor(b.sender, rosterIdentities)}</span>
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
            <span className="sr-only">sent FAAB to</span>
            <span className="text-ink">{labelFor(b.receiver, rosterIdentities)}</span>
            <span className="ss-tag ml-0.5">${b.amount}</span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-ink-muted">{note}</p>}
    </section>
  );
}

function MovesBody({
  transactionId,
  adds,
  drops,
  draftPicks,
  waiverBudget,
  playerLookup,
  rosterIdentities,
  pickOutcomes,
}: {
  pickOutcomes?: TradePickOutcomes;
  transactionId: string;
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  draftPicks: unknown[];
  waiverBudget: Array<{ sender: number; receiver: number; amount: number }>;
  playerLookup: Record<string, PlayerMeta>;
  rosterIdentities: Record<number, RosterIdentity>;
}) {
  const addEntries = adds ? Object.entries(adds) : [];
  const dropEntries = drops ? Object.entries(drops) : [];
  const empty =
    addEntries.length === 0 &&
    dropEntries.length === 0 &&
    draftPicks.length === 0 &&
    waiverBudget.length === 0;

  if (empty) {
    return (
      <p className="mt-3 text-sm italic text-ink-subtle">
        No player movement recorded for this transaction.
      </p>
    );
  }

  // Group adds and drops under the roster that made the move. The common
  // waiver / free-agent shape is one manager adding a player and dropping
  // another, so showing the team once with clearly-labeled Added / Dropped
  // columns reads far cleaner than repeating "via Team" on every line.
  const byRoster = new Map<number, { added: string[]; dropped: string[] }>();
  const ensure = (rid: number) => {
    let group = byRoster.get(rid);
    if (!group) {
      group = { added: [], dropped: [] };
      byRoster.set(rid, group);
    }
    return group;
  };
  for (const [pid, rid] of addEntries) ensure(rid).added.push(pid);
  for (const [pid, rid] of dropEntries) ensure(rid).dropped.push(pid);
  const rosterGroups = Array.from(byRoster.entries());

  return (
    <div className="mt-4 space-y-3">
      {rosterGroups.map(([rid, group]) => (
        <RosterMoveCard
          key={`roster-${rid}`}
          rosterId={rid}
          roster={rosterIdentities[rid]}
          added={group.added}
          dropped={group.dropped}
          lookup={playerLookup}
        />
      ))}

      <FaabTransfers
        transactionId={transactionId}
        waiverBudget={waiverBudget}
        rosterIdentities={rosterIdentities}
      />

      {draftPicks.length > 0 && (
        <section
          aria-labelledby="picks-heading"
          className="border-t border-line-soft pt-3"
        >
          <h3
            id="picks-heading"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
          >
            <Layers aria-hidden="true" className="h-3.5 w-3.5" />
            Draft picks moved
          </h3>
          <ul className="mt-2 flex flex-wrap gap-1.5" role="list">
            {draftPicks.map((raw, i) => {
              const p = (raw ?? {}) as Record<string, unknown>;
              const season = String(p.season ?? "?");
              const round = Number(p.round ?? 0);
              const label =
                typeof p.pick_label === "string" && p.pick_label
                  ? p.pick_label
                  : null;
              const text = label
                ? `${season} R${label}`
                : `${season} ${ordinal(round)} round`;
              const outcome = pickOutcomes?.get(
                pickOutcomeKey(
                  Number(p.season),
                  round,
                  Number(p.roster_id ?? p.previous_owner_id),
                  Number(p.owner_id),
                ),
              );
              return outcome ? (
                <li key={`pick-${i}`} className="w-full space-y-1.5">
                  <span className="ss-tag inline-block">{text}</span>
                  <PickOutcomeBlock outcome={outcome} />
                </li>
              ) : (
                <li key={`pick-${i}`} className="ss-tag">
                  {text}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function RosterMoveCard({
  rosterId,
  roster,
  added,
  dropped,
  lookup,
}: {
  rosterId: number;
  roster: RosterIdentity | undefined;
  added: string[];
  dropped: string[];
  lookup: Record<string, PlayerMeta>;
}) {
  const teamName = roster?.teamName ?? `Team ${rosterId}`;
  const bothSides = added.length > 0 && dropped.length > 0;
  return (
    <section
      aria-label={`Roster move for ${teamName}`}
      className="border-t border-line-soft pt-3"
    >
      <header className="flex items-center gap-2 pb-2.5">
        <SleeperAvatar
          avatarId={roster?.avatarId ?? null}
          initial={teamName.charAt(0)}
          title={teamName}
          size={24}
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{teamName}</p>
          {ownerLine(teamName, roster?.ownerHandle) && (
            <p className="truncate text-xs text-ink-subtle">
              {ownerLine(teamName, roster?.ownerHandle)}
            </p>
          )}
        </div>
      </header>
      <div
        className={`mt-3 grid gap-x-6 gap-y-3 ${
          bothSides ? "sm:grid-cols-2" : "sm:grid-cols-1"
        }`}
      >
        {added.length > 0 && (
          <MoveGroup variant="added" players={added} lookup={lookup} />
        )}
        {dropped.length > 0 && (
          <MoveGroup variant="dropped" players={dropped} lookup={lookup} />
        )}
      </div>
    </section>
  );
}

function MoveGroup({
  variant,
  players,
  lookup,
}: {
  variant: "added" | "dropped";
  players: string[];
  lookup: Record<string, PlayerMeta>;
}) {
  const isAdd = variant === "added";
  return (
    <div>
      <h4
        className={`text-xs font-semibold uppercase tracking-wider ${
          isAdd ? "text-accent" : "text-signal-warning"
        }`}
      >
        {isAdd ? "Added" : "Dropped"}{" "}
        <span className="text-ink-subtle">({players.length})</span>
      </h4>
      <ul className="mt-2 space-y-1.5" role="list">
        {players.map((pid) => (
          <MovePlayerLine
            key={`${variant}-${pid}`}
            pid={pid}
            lookup={lookup}
            variant={variant}
          />
        ))}
      </ul>
    </div>
  );
}

function MovePlayerLine({
  pid,
  lookup,
  variant,
}: {
  pid: string;
  lookup: Record<string, PlayerMeta>;
  variant: "added" | "dropped";
}) {
  const meta = lookup[pid] ?? { name: pid, position: null, team: null };
  const isAdd = variant === "added";
  const Icon = isAdd ? Plus : Minus;
  return (
    // Same reasoning as the trade-side rows above: no aria-label on a listitem.
    // The add/drop verb the label used to carry is an sr-only span instead, so
    // it is announced once alongside the visible text rather than in place of it.
    <li className="flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 shrink-0 items-center justify-center ${
          isAdd
            ? "bg-wash text-accent"
            : "bg-wash text-signal-warning"
        }`}
      >
        <Icon className="h-3 w-3" strokeWidth={3} />
      </span>
      <span className="sr-only">{isAdd ? "Added" : "Dropped"}</span>
      {/* Decorative: the name is text right beside it. */}
      <PlayerHeadshot sleeperId={pid} position={meta.position ?? ""} name="" size={20} />
      {/* Name is content-width (not flex-1) so the meta tag sits inline right
          after it on every breakpoint. min-w-0 + truncate lets a long name
          ellipsis instead of shoving the tag off the row. */}
      <span className="min-w-0 truncate text-ink">{meta.name}</span>
      <PlayerMetaTag position={meta.position} team={meta.team} />
    </li>
  );
}

/**
 * Condensed position + NFL team tag (e.g. "QB, KC") in one small square
 * pill. Shared by the trade side cards and the waiver / free-agent move
 * cards so player meta reads identically everywhere. The dot separator is a
 * styled element, not a character, so it stays crisp at any size.
 */
function PlayerMetaTag({
  position,
  team,
}: {
  position: string | null;
  team: string | null;
}) {
  if (!position && !team) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 ss-tag">
      {position && <span className="uppercase text-ink-muted">{position}</span>}
      {position && team && (
        <span aria-hidden="true" className="h-0.5 w-0.5 bg-ink-subtle" />
      )}
      {team && <span className="text-ink-subtle">{team}</span>}
    </span>
  );
}

/**
 * Round token rendered in front of draft picks in the trade side cards so
 * pick rows line up with the player rows (which lead with a headshot of the
 * same size). Uses the same Layers glyph as the "Draft picks" heading.
 */
function PickToken() {
  return (
    <span
      aria-hidden="true"
      className="flex h-5 w-5 shrink-0 items-center justify-center bg-wash text-ink"
    >
      <Layers className="h-3 w-3" />
    </span>
  );
}

function labelFor(
  rosterId: number,
  rosterIdentities: Record<
    number,
    { teamName: string; ownerHandle: string | null; avatarId: string | null }
  >,
): string {
  const identity = rosterIdentities[rosterId];
  if (!identity) return `Team ${rosterId}`;
  const owner = ownerLine(identity.teamName, identity.ownerHandle);
  return owner ? `${identity.teamName} (${owner})` : identity.teamName;
}

function formatTypeLabel(type: string): string {
  const map: Record<string, string> = {
    trade: "Trade",
    waiver: "Waiver",
    free_agent: "Free agent",
    commissioner: "Commissioner",
  };
  return map[type] ?? type.replace(/_/g, " ");
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: SITE_TIME_ZONE,
  });
}

function formatValue(n: number): string {
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function ordinal(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}
