/**
 * SignalCheckTradeCard: a league-feed trade rendered with its full Signal Check
 * grade. This is the same verdict, value margin, confidence, trade shape, and
 * plain-language read a user gets typing the trade into /tools/trade-calculator
 * directly (see lib/league-signal-check.ts), so trades on the transactions feed
 * are graded, not just listed.
 *
 * Trades stand out from the plain transaction rows by a 3 px top rule, a large
 * display margin figure and flat bars; a startup trade has a heavier 6 px rule.
 * Presentational server component; every colored element is paired with text,
 * and the value-balance bars carry an sr-only prose summary so the graph is not
 * color-only.
 */

import { missingValueNote } from "@/lib/signal-check/copy";
import { NO_VERDICT_REASON } from "@/lib/trade-grading/partial";
import { Scale, Trophy, ScrollText, Sparkles, Layers } from "lucide-react";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import type { SideKey } from "@/lib/signal-check/types";
import type {
  LeagueTradeAssetMeta,
  LeagueTradeStartupInfo,
} from "@/lib/league-signal-check";
import {
  BLENDED_PICKS_NOTE,
  ESTIMATED_PICKS_NOTE,
} from "@/lib/signal-check/copy";
import { PlayerHeadshot } from "@/components/player-headshot";
import { ValueAdjustmentRow } from "@/components/value-adjustment-row";
import { CopyLinkButton } from "@/components/copy-link-button";
import { PickOutcomeBlock } from "@/components/pick-outcome-block";
import { UsedPickNotice } from "@/components/used-pick-notice";
import { pickOutcomeKey, type TradePickOutcomes } from "@/lib/pick-outcomes";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import { leaguePath } from "@/lib/league-links";

const ORDINALS: Record<number, string> = {
  1: "1st",
  2: "2nd",
  3: "3rd",
  4: "4th",
  5: "5th",
};

/**
 * Either a league card, which carries the ids its share buttons need, or an
 * anonymous one for a public page: no share buttons, no league links, and no
 * league or transaction id anywhere in the markup. The share picture names both
 * managers and needs only the transaction id to open.
 */
type CardIdentity =
  | { sleeperLeagueId: string; sleeperTransactionId: string; anonymousId?: never }
  | { anonymousId: string; sleeperLeagueId?: never; sleeperTransactionId?: never };

export function SignalCheckTradeCard({
  view,
  assetMeta,
  sleeperLeagueId,
  sleeperTransactionId,
  anonymousId,
  week,
  createdAtSleeper,
  status,
  sourceSlug = null,
  startup = null,
  pickOutcomes,
}: CardIdentity & {
  view: BuilderView;
  assetMeta: Record<SideKey, LeagueTradeAssetMeta[]>;
  week: number | null;
  createdAtSleeper: string | null;
  status: string | null;
  /** Resolved value source, pinned onto the share image so the picture is
   * priced the same way this card is. */
  sourceSlug?: string | null;
  /** Set when this trade moved dynasty startup draft picks. */
  startup?: LeagueTradeStartupInfo | null;
  /** What this trade's used picks became (lib/pick-outcomes.ts). */
  pickOutcomes?: TradePickOutcomes;
}) {
  const anonymous = anonymousId !== undefined;
  /** Prefix for element ids, unique on the page. */
  const idKey = anonymousId ?? sleeperTransactionId;
  const outcomeFor = (m: LeagueTradeAssetMeta | undefined) =>
    m?.kind === "pick" && m.season != null && m.round != null && m.originalRosterId != null
      ? pickOutcomes?.get(
          pickOutcomeKey(m.season, m.round, m.originalRosterId, m.ownerRosterId ?? 0),
        )
      : undefined;
  const usedPicksGraded =
    view.graded === false
      ? 0
      : view.sides.reduce(
          (n, s) =>
            n + s.assets.filter((a, i) => !a.noValue && outcomeFor(assetMeta[s.side]?.[i])).length,
          0,
        );
  const totalA = view.sides.find((s) => s.side === "a")?.total ?? null;
  const totalB = view.sides.find((s) => s.side === "b")?.total ?? null;
  const isComplete = (status ?? "").toLowerCase() === "complete";
  const tradeImageHref = `/api/og/trade/${sleeperTransactionId}${
    sourceSlug ? `?source=${encodeURIComponent(sourceSlug)}` : ""
  }`;
  const isStartup = startup !== null;

  const headingId = `tx-${idKey}-card-heading`;
  const noteId = `tx-${idKey}-startup-note`;

  return (
    <article
      // Named BY the visible header line rather than by a duplicate of it. An
      // aria-label here would be announced on entry and the same words read
      // again from the paragraph below it.
      aria-labelledby={headingId}
      // The startup note explains that these picks were priced as players and
      // that the prices are current. Described-by puts that in front of a
      // linear reader when they enter the card, rather than after every number
      // it qualifies, with no change to where it sits on screen.
      aria-describedby={isStartup ? noteId : undefined}
      className="pb-6"
    >
      {/* Header: identity + timing + share. Eyebrow and date/share sit on one
          vertically-centered row; the week / status tags drop below. */}
      <div className="border-b border-line-soft py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p
            id={headingId}
            className="ss-kicker flex items-center gap-1.5"
          >
            <Scale aria-hidden="true" className="h-3.5 w-3.5" />
            {isStartup
              ? `${startup.season} startup draft trade graded by Signal Check`
              : "Trade graded by Signal Check"}
          </p>
          <div className="flex items-center gap-2">
            {createdAtSleeper && (
              <time dateTime={createdAtSleeper} className="text-xs text-ink-subtle">
                {formatDateLabel(createdAtSleeper)}
              </time>
            )}
            {sleeperTransactionId !== undefined && (
              <>
                <CopyLinkButton
                  href={`${leaguePath(sleeperLeagueId!, "/transactions")}#tx-${sleeperTransactionId}`}
                  ariaLabel="Copy link to this trade"
                  size="xs"
                />
                <CopyLinkButton
                  href={tradeImageHref}
                  prewarmHref={tradeImageHref}
                  icon="image"
                  noun="Image link"
                  ariaLabel="Copy shareable image link for this trade"
                  size="xs"
                />
              </>
            )}
          </div>
        </div>
        {(week != null || (!isComplete && status) || isStartup) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {/*
              The tag is the visible half of the heavier rule on a startup
              trade, so the rule is never the only carrier. No aria-label: a bare span is
              role="generic", where ARIA prohibits an accessible name, so the
              label would be honored by Chrome and dropped by Firefox. The
              visible text already says it, and the card heading says it again
              for anyone who did not reach the chip.
            */}
            {isStartup && (
              <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1">
                <Layers aria-hidden="true" className="h-3 w-3" />
                {startup.season} startup draft
              </span>
            )}
            {isStartup && startup.timingLabel && (
              <span className="ss-tag">{startup.timingLabel}</span>
            )}
            {week != null && (
              <span className="ss-tag">
                {week === 0 ? "Preseason" : `Week ${week}`}
              </span>
            )}
            {!isComplete && status && (
              <span className="ss-tag ss-tag-dashed">Status: {status}</span>
            )}
          </div>
        )}
      </div>

      <div className="space-y-6 py-6">
        {/* Verdict hero. */}
        <div>
          <p className="ss-kicker">{view.resultLabel}</p>
          <div className="mt-1.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h3 className="ss-display max-w-xl text-[clamp(28px,4vw,40px)]">
              {view.verdictLabel}
            </h3>
            {/* No verdict, no margin (plan R-19): a 0% would read as an even trade. */}
            {view.graded !== false && (
              <div className="shrink-0 sm:text-right">
                <p className="ss-display text-[clamp(40px,6vw,64px)] tabular-nums">
                  {view.marginPct}%
                </p>
                <p className="ss-label text-ink-subtle">
                  {view.isNeutral ? "value spread" : "value margin"}
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip label="Format" value={view.formatDisplay} />
            {view.tradeShapeLabel && <Chip label="Trade shape" value={view.tradeShapeLabel} />}
            {view.confidenceLabel && view.confidenceLevel && (
              <ConfidenceChip label={view.confidenceLabel} level={view.confidenceLevel} />
            )}
          </div>
        </div>

        {/* Value balance graph. Absent with no verdict: nothing to balance. */}
        {view.graded !== false && (
          <ValueBalance
            marginPct={view.marginPct}
            winnerSide={view.winnerSide}
            isNeutral={view.isNeutral}
            sideALabel={sideLabel(view, "a")}
            sideBLabel={sideLabel(view, "b")}
            totalA={totalA}
            totalB={totalB}
          />
        )}

        {/* Per-side breakdown. */}
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
          {view.sides.map((s) => {
            const meta = assetMeta[s.side];
            const isWinner = view.winnerSide === s.side;
            return (
              <section
                key={s.side}
                aria-labelledby={`tx-${idKey}-side-${s.side}`}
                className="border-t border-line-soft pt-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h4
                    id={`tx-${idKey}-side-${s.side}`}
                    className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink"
                  >
                    <span className="truncate">{sideLabel(view, s.side)}</span>
                    {isWinner && (
                      <span className="ss-tag ss-tag-ink inline-flex shrink-0 items-center gap-1">
                        <Trophy aria-hidden="true" className="h-3 w-3" />
                        Wins
                      </span>
                    )}
                  </h4>
                  {s.total !== null && (
                    <span className="ss-fig shrink-0 text-sm font-semibold text-ink-muted">
                      {s.total.toLocaleString()}
                    </span>
                  )}
                </div>

                <p className="ss-label mt-2 text-ink-subtle">Receives</p>
                <ul role="list" className="mt-1.5 space-y-1.5">
                  {s.assets.map((a, i) => {
                    const m = meta?.[i];
                    const kind: "player" | "pick" =
                      m?.kind ??
                      (a.detail?.toLowerCase().startsWith("draft pick") ? "pick" : "player");
                    // A startup pick was traded as a slot and became a player.
                    // Both facts are shown, because a reader comparing this to
                    // the Sleeper transaction needs to find the pick they moved.
                    const viaPick = m?.startupPick ?? null;
                    const detail = viaPick
                      ? [
                          `via ${viaPick.label}`,
                          viaPick.simulated ? "projected pick, not yet made" : "player taken there",
                          a.detail,
                        ]
                          .filter(Boolean)
                          .join(", ")
                      : a.detail;
                    const outcome = outcomeFor(m);
                    return (
                      <li key={i} className="flex flex-wrap items-center gap-3">
                        <AssetGlyph
                          kind={kind}
                          sleeperId={m?.sleeperId ?? null}
                          round={m?.round ?? null}
                          name={a.name}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">
                            {a.name}
                          </span>
                          {detail && (
                            // A startup line carries the seat, how it was
                            // resolved, and the position, which is longer than
                            // one truncated line can hold. It wraps rather than
                            // being cut off, at every width.
                            <span
                              className={`block text-xs text-ink-muted ${
                                viaPick ? "break-words" : "truncate"
                              }`}
                            >
                              {detail}
                            </span>
                          )}
                        </span>
                        {a.noValue ? (
                          // Words, never a zero or a red flag: no value source
                          // prices this asset (plan IDP-126).
                          <span className="shrink-0 text-xs text-ink-subtle">No market value</span>
                        ) : (
                          a.value !== null && (
                            <span className="ss-fig shrink-0 text-xs font-semibold text-ink-muted">
                              {a.value.toLocaleString()}
                            </span>
                          )
                        )}
                        {outcome && (
                          <div className="w-full pl-11">
                            <PickOutcomeBlock outcome={outcome} noLinks={anonymous} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {/*
                    The consolidation credit is part of the verdict above, so it
                    has to be visible here too. Without it a side with fewer
                    points still wins and nothing on the card says why, and the
                    header total (which includes the credit) does not add up to
                    the rows beneath it. Same line the calculator shows, sized to
                    this card's smaller glyphs.
                  */}
                  {view.adjustmentLabel && (
                    <ValueAdjustmentRow
                      label={view.adjustmentLabel}
                      points={s.adjustment}
                      pct={s.adjustmentPct}
                      size={32}
                    />
                  )}
                  {s.assets.length === 0 && (
                    <li className="text-xs italic text-ink-subtle">Nothing of value received.</li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Plain-language read. */}
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
          <ExplainerCard icon={ScrollText} title="The read">
            {view.explanation}
          </ExplainerCard>
          <ExplainerCard icon={Sparkles} title="How close">
            {closenessTip(view)}
          </ExplainerCard>
        </div>

        {isStartup && (
          // No role="note": no major screen reader announces it, so the plain
          // paragraph produces identical output. The article's aria-describedby
          // points here, which is what actually gets this read at the right time.
          <p id={noteId} className="text-xs text-ink-subtle">
            {startupNote(startup)}
          </p>
        )}

        <UsedPickNotice count={usedPicksGraded} />

        {view.graded !== false && (
          <p className="text-xs text-ink-subtle">
            Graded at today&apos;s player values, not the values on the trade date.
          </p>
        )}

        {(view.hasMissingValues || view.hasBlendedPicks || view.hasEstimatedPicks) && (
          // role="note" dropped for the same reason as the startup note above:
          // no major screen reader announces it, so it produced no difference.
          <p className="text-xs text-ink-subtle">
            {missingValueNote(view) ? `${missingValueNote(view)} ` : ""}
            {view.hasEstimatedPicks ? `${ESTIMATED_PICKS_NOTE} ` : ""}
            {view.hasBlendedPicks ? BLENDED_PICKS_NOTE : ""}
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * Why a startup trade reads differently from every other trade on the feed.
 *
 * Two things a reader has to be told. First, that these picks were priced as
 * players rather than as rookie picks, because that is the whole difference.
 * Second, that the prices are TODAY's, so a startup trade from a past season is
 * being read for how it turned out, not for whether it looked fair at the time.
 * Stating that plainly is the difference between a useful grade and one a reader
 * quietly mistakes for something it is not.
 */
function startupNote(startup: LeagueTradeStartupInfo): string {
  const parts: string[] = [];
  if (startup.resolvedCount > 0) {
    parts.push(
      startup.resolvedCount === 1
        ? "One pick in this trade is valued as the player actually drafted with it."
        : `${startup.resolvedCount} picks in this trade are valued as the players actually drafted with them.`,
    );
  }
  if (startup.simulatedCount > 0) {
    parts.push(
      startup.simulatedCount === 1
        ? "One pick has not been made yet and is valued as the player expected at that slot."
        : `${startup.simulatedCount} picks have not been made yet and are valued as the players expected at those slots.`,
    );
  }
  if (parts.length === 0) return "Startup picks in this trade are priced as players.";
  return parts.join(" ");
}

function sideLabel(view: BuilderView, side: SideKey): string {
  const s = view.sides.find((x) => x.side === side);
  return s?.teamLabel || `Side ${side.toUpperCase()}`;
}

function closenessTip(view: BuilderView): string {
  if (view.graded === false) return NO_VERDICT_REASON;
  if (view.isNeutral) {
    return "This one is close. When the values are this even, your team's needs usually matter more than the raw numbers.";
  }
  if (view.isBlowout) {
    return "This is a lopsided trade by value. One side is getting a lot more than the other.";
  }
  return "One side comes out ahead, but the gap is not huge. Team needs could still tip the scales.";
}

function AssetGlyph({
  kind,
  sleeperId,
  round,
  name,
}: {
  kind: "player" | "pick";
  sleeperId: string | null;
  round: number | null;
  name: string;
}) {
  if (kind === "player") {
    return (
      <span aria-hidden="true" className="inline-flex shrink-0">
        <PlayerHeadshot sleeperId={sleeperId} name="" size={32} />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      title={name}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-line text-ink"
    >
      <span className="text-[11px] font-semibold leading-none tracking-tight">
        {round ? (ORDINALS[round] ?? `R${round}`) : "PICK"}
      </span>
    </span>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="ss-tag inline-flex items-center gap-1.5">
      <span className="text-ink-subtle">{label}:</span>
      <span className="text-ink">{value}</span>
    </span>
  );
}

function ConfidenceChip({ label, level }: { label: string; level: string }) {
  const filled = level === "high" ? 3 : level === "medium" ? 2 : 1;
  return (
    <span
      className="ss-tag inline-flex items-center gap-1.5"
      aria-label={`Confidence: ${label}`}
    >
      <span className="text-ink-subtle">Confidence:</span>
      <span className="text-ink">{label}</span>
      <span aria-hidden="true" className="flex items-center gap-0.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-1 border border-line ${i < filled ? "bg-ink" : ""}`}
          />
        ))}
      </span>
    </span>
  );
}

function ExplainerCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof ScrollText;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-t border-line-soft pt-3">
      <p className="flex items-center gap-2 text-sm font-bold text-ink">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {title}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{children}</p>
    </div>
  );
}

/**
 * Value-balance bars. When raw totals are hidden (the Signal Check default), the
 * per-side share is recovered from the margin: winner holds (1 + m) / 2 of the
 * combined value. When totals are present we use them directly.
 */
function ValueBalance({
  marginPct,
  winnerSide,
  isNeutral,
  sideALabel,
  sideBLabel,
  totalA,
  totalB,
}: {
  marginPct: number;
  winnerSide: SideKey | null;
  isNeutral: boolean;
  sideALabel: string;
  sideBLabel: string;
  totalA: number | null;
  totalB: number | null;
}) {
  const haveTotals =
    typeof totalA === "number" && typeof totalB === "number" && totalA + totalB > 0;

  let shareA: number;
  let shareB: number;
  if (haveTotals) {
    const sum = (totalA as number) + (totalB as number);
    shareA = ((totalA as number) / sum) * 100;
    shareB = 100 - shareA;
  } else if (isNeutral || !winnerSide) {
    shareA = 50;
    shareB = 50;
  } else {
    const m = Math.min(Math.max(marginPct / 100, 0), 1);
    const winnerShare = ((1 + m) / 2) * 100;
    shareA = winnerSide === "a" ? winnerShare : 100 - winnerShare;
    shareB = 100 - shareA;
  }

  const rA = Math.round(shareA);
  const rB = Math.round(shareB);
  const maxShare = Math.max(shareA, shareB) || 1;
  const summary =
    isNeutral || !winnerSide
      ? `${sideALabel} holds about ${rA} percent of the trade value and ${sideBLabel} holds about ${rB} percent. The two sides are close to even.`
      : `${sideALabel} holds about ${rA} percent of the trade value and ${sideBLabel} holds about ${rB} percent. ${
          winnerSide === "a" ? sideALabel : sideBLabel
        } is favored.`;

  return (
    <div className="border-t border-line-soft pt-3">
      <p className="ss-label font-semibold text-ink-subtle">Value balance</p>
      <div aria-hidden="true" className="mt-3 space-y-3">
        <Bar
          label={sideALabel}
          fillPct={(shareA / maxShare) * 100}
          sharePct={rA}
          total={haveTotals ? (totalA as number) : null}
          favored={winnerSide === "a" && !isNeutral}
        />
        <Bar
          label={sideBLabel}
          fillPct={(shareB / maxShare) * 100}
          sharePct={rB}
          total={haveTotals ? (totalB as number) : null}
          favored={winnerSide === "b" && !isNeutral}
        />
      </div>
      <p className="sr-only">{summary}</p>
    </div>
  );
}

function Bar({
  label,
  fillPct,
  sharePct,
  total,
  favored,
}: {
  label: string;
  fillPct: number;
  sharePct: number;
  total: number | null;
  favored: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 truncate text-xs font-medium text-ink-muted sm:w-24">
        {label}
      </span>
      <span className={`ss-bar flex-1 ${favored ? "" : "border-dashed"}`}>
        <span
          className="ss-bar-fill block"
          style={{ width: `${Math.max(fillPct, 4)}%` }}
        />
      </span>
      <span className="w-14 shrink-0 text-right text-xs font-semibold tabular-nums text-ink sm:w-16">
        {total !== null ? total.toLocaleString() : `${sharePct}%`}
      </span>
    </div>
  );
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: SITE_TIME_ZONE,
  });
}
