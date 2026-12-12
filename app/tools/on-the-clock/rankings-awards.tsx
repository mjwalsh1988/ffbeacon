"use client";

/**
 * The Awards tab for the On The Clock draft room.
 *
 * Ruled award entries (one icon and accent per award) showing the
 * team or teams that currently hold each award, with the owner's Sleeper
 * avatar. An unearned award reads "Up for grabs". Everything re-resolves on
 * every resync, so holders change as the picks and trades roll in.
 *
 * The power-rankings table that used to live under these cards moved to its own
 * Draft Pulse tab (draft-pulse-board.tsx), where a value ranking sits next to a
 * points ranking and the gap between them can be read directly. A ranking table
 * was never really an award.
 *
 * Pure presentation: the awards arrive already computed as props
 * (lib/on-the-clock/awards.ts). NOTHING here calls Sleeper, Supabase, or any API.
 */

import {
  Activity,
  Flame,
  Gem,
  HeartPulse,
  MicOff,
  RefreshCw,
  Sprout,
  Star,
  Sun,
  Target,
  TrendingDown,
  Trophy,
  Zap,
  type LucideIcon,
  Gift,
  Scale,
  Mountain,
  CalendarX,
  Shuffle,
  PackageOpen,
  Swords,
  TrendingUp,
} from "lucide-react";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type {
  Award,
  AwardClaimant,
  AwardId,
  RetiredAwardId,
} from "@/lib/on-the-clock/awards";
import { EmptyCard, ErrorCard, LoadingCard, NotStartedCard } from "./states";

/** Per-award visual identity: an icon and a text accent. */
type AwardTheme = {
  icon: LucideIcon;
  accentText: string;
};

/**
 * Keyed by every LIVE award plus every retired one, because a frozen snapshot
 * still carries the awards that existed when it was written and a missing key
 * would render a card with no icon rather than a card that reads as historical.
 */
const AWARD_THEME: Record<AwardId | RetiredAwardId, AwardTheme> = {
  "most-active-trader": { icon: Flame, accentText: "text-ink" },
  "most-successful-trader": { icon: Gem, accentText: "text-ink" },
  "first-starting-roster": { icon: Sun, accentText: "text-accent" },
  "most-boring": { icon: MicOff, accentText: "text-ink" },
  "best-drafter": { icon: Star, accentText: "text-violet-ink" },
  "worst-drafter": { icon: TrendingDown, accentText: "text-ink" },
  "best-starting-lineup": { icon: Activity, accentText: "text-accent" },
  "long-game": { icon: Sprout, accentText: "text-ink" },
  "most-reliable": { icon: Target, accentText: "text-ink" },
  "boom-bust": { icon: Zap, accentText: "text-ink" },
  "iron-man": { icon: HeartPulse, accentText: "text-ink" },
  "steal-of-draft": { icon: Gem, accentText: "text-violet-ink" },
  "reach-of-draft": { icon: TrendingDown, accentText: "text-ink" },
  "round-steals": { icon: Gift, accentText: "text-ink" },
  "most-balanced": { icon: Scale, accentText: "text-accent" },
  "most-top-heavy": { icon: Mountain, accentText: "text-ink" },
  "bye-week-nightmare": { icon: CalendarX, accentText: "text-ink" },
  "against-the-room": { icon: Shuffle, accentText: "text-ink" },
  "late-round-haul": { icon: PackageOpen, accentText: "text-ink" },
  "toughest-schedule": { icon: Swords, accentText: "text-ink" },
  "scarcity-read": { icon: TrendingUp, accentText: "text-violet-ink" },
};

/** Awards that depend on the league's trades, used to show a loading-aware note. */
const TRADE_AWARDS = new Set<AwardId>([
  "most-active-trader",
  "most-successful-trader",
  "most-boring",
]);

/** How many winner rows to show before collapsing the rest into "+N more". */
const MAX_CLAIMANTS_SHOWN = 3;

export function RankingsAwards({
  awards,
  boardReady,
  enginesLoading = false,
  draftStarted,
  tradesLoading,
  tradesError,
  onRetryTrades,
}: {
  awards: Award[];
  boardReady: boolean;
  /**
   * True while the awards engine chunk is still being fetched (PERF-T031).
   * Distinct from `!boardReady`: the FF Beacon values ARE available here,
   * only the code that turns them into awards has not loaded yet.
   */
  enginesLoading?: boolean;
  /** False before the first pick lands: nothing has been earned yet. */
  draftStarted: boolean;
  tradesLoading: boolean;
  tradesError: string | null;
  onRetryTrades: () => void;
}) {
  if (enginesLoading) {
    return <LoadingCard label="Loading draft awards..." />;
  }
  if (!boardReady) {
    return (
      <EmptyCard
        title="FF Beacon values are not available yet."
        body="Awards fill in once this format's FF Beacon rankings publish."
      />
    );
  }

  // A full grid of cards reading "Up for grabs" before anyone has picked looks
  // like a broken page rather than an empty one. Say what will happen instead.
  if (!draftStarted) {
    return (
      <NotStartedCard
        icon={Trophy}
        eyebrow="Draft awards"
        title="No hardware handed out yet"
        body="Awards go on what teams actually do, so nothing is claimed until the first pick."
        points={[
          `${awards.length} awards, recalculated on every sync.`,
          "Best and worst drafter, the steal, the reach, the first full lineup.",
          "Trade awards for the busiest and the best dealer in the room.",
        ]}
      />
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="otc-awards-title" className="space-y-4">
        <div className="min-w-0">
          <h2
            className="ss-display text-[clamp(32px,5vw,44px)] text-ink"
            id="otc-awards-title"
          >
            Draft awards
          </h2>
          <p className="mt-2 max-w-2xl text-base text-ink-muted">
            Live hardware for your league. Holders change on every sync as the
            picks and trades roll in.
          </p>
        </div>

        {tradesError ? (
          <div className="space-y-2">
            <ErrorCard
              message={`Trades could not load, so the trade awards are paused. ${tradesError}`}
            />
            <button
              type="button"
              onClick={onRetryTrades}
              className="ss-btn ss-btn-outline ss-btn-sm"
            >
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              Retry trades
            </button>
          </div>
        ) : tradesLoading ? (
          <LoadingCard label="Loading trades for the trade awards..." />
        ) : null}

        {/* Polite summary so screen-reader users hear when the awards resolve or
            re-resolve on a resync (the cards themselves re-render silently). */}
        <p className="sr-only" role="status" aria-live="polite">
          {awardsStatus(awards, tradesLoading, tradesError != null)}
        </p>

        <ul role="list" className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
          {awards.map((award) => (
            <li key={award.id}>
              <AwardCard
                award={award}
                tradesLoading={tradesLoading && TRADE_AWARDS.has(award.id)}
                tradesError={tradesError != null && TRADE_AWARDS.has(award.id)}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Award card
// ---------------------------------------------------------------------------

/** Concise live-region summary of the awards state. */
function awardsStatus(
  awards: Award[],
  tradesLoading: boolean,
  tradesError: boolean,
): string {
  if (tradesError)
    return "Trades could not load, so the trade awards are paused.";
  if (tradesLoading) return "Loading trades to grade the trade awards.";
  const earned = awards.filter((a) => !a.pending).length;
  return `${earned} of ${awards.length} awards claimed so far.`;
}

function AwardCard({
  award,
  tradesLoading,
  tradesError,
}: {
  award: Award;
  tradesLoading: boolean;
  tradesError: boolean;
}) {
  const theme = AWARD_THEME[award.id];
  const Icon = theme.icon;
  const labelId = `award-${award.id}-label`;
  const isPending = award.pending;
  const shown = award.claimants.slice(0, MAX_CLAIMANTS_SHOWN);
  const extra = award.claimants.length - shown.length;

  return (
    <article
      aria-labelledby={labelId}
      className="flex h-full flex-col border-t-3 border-line pt-3"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex h-8 w-8 shrink-0 items-center justify-center ${theme.accentText}`}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="ss-label font-semibold text-ink-muted">
            {award.category}
          </p>
          <h3
            id={labelId}
            className="ss-display text-2xl text-ink"
          >
            {award.title}
          </h3>
        </div>
      </div>

      <div className="mt-auto pt-3">
        {isPending ? (
          <div className="border-t border-dashed border-line py-3">
            <p className="text-base font-semibold text-ink">Up for grabs</p>
            <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">
              {tradesError
                ? "Trades could not load. Retry above to grade this award."
                : tradesLoading
                  ? "Loading trades..."
                  : award.pendingLabel}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {award.metricLabel && (
              <span className="ss-tag ss-tag-ink tabular-nums">
                {award.metricLabel}
              </span>
            )}
            <ul role="list" className="space-y-1.5">
              {shown.map((c) => (
                <ClaimantRow key={c.rosterId} claimant={c} />
              ))}
            </ul>
            {/* The pick awards name a moment rather than a season, so the
                player and the slot sit under the claimant. */}
            {award.pickHighlight && (
              <p className="border-t border-line py-1.5 text-sm text-ink">
                <span className="font-semibold">
                  {award.pickHighlight.playerName}
                </span>
                {award.pickHighlight.position
                  ? `, ${award.pickHighlight.position}`
                  : ""}{" "}
                at pick {award.pickHighlight.pickNo}
              </p>
            )}
            {extra > 0 && (
              <p className="text-sm text-ink-muted">
                and {extra} more {extra === 1 ? "team" : "teams"} tied
              </p>
            )}
          </div>
        )}
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          {award.description}
        </p>
      </div>
    </article>
  );
}

function ClaimantRow({ claimant }: { claimant: AwardClaimant }) {
  return (
    <li className="flex items-center gap-2.5">
      <span aria-hidden="true" className="shrink-0">
        <SleeperAvatar
          avatarId={claimant.avatar}
          title={claimant.ownerName}
          size={32}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="truncate text-base font-bold text-ink">
            {claimant.ownerName}
          </span>
          {claimant.isYou && (
            <span className="ss-tag ss-tag-violet shrink-0">
              You
            </span>
          )}
        </span>
        {claimant.teamName && (
          <span className="block truncate text-sm text-ink-muted">
            {claimant.teamName}
          </span>
        )}
      </span>
    </li>
  );
}
