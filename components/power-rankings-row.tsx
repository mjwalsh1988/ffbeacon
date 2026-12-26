"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ownerLine } from "@/lib/team-label";
import { leagueHrefWithParams } from "@/lib/league-links";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { BeaconValue } from "@/components/beacon-value-icon";
import { TeamStatusBadge } from "@/components/team-status-badge";
import type { TeamStatus } from "@/lib/league-team-status";
import type { OddsSummary } from "@/components/power-pulse/odds-format";

/** What the sheet's focus trap counts as focusable, form fields included. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Where the sheet's md:hidden takes effect. */
const WIDE_QUERY = "(min-width: 768px)";

/**
 * One row of the Power Rankings table on the league overview.
 *
 * Desktop: shows Rank + Team (linked) + per-position rank columns (QB, RB,
 * WR, TE, Picks) + total team Value.
 *
 * Mobile (<md): Rank, Team, Pulse and odds are visible; the per-position
 * columns and the Value column are hidden with `hidden md:table-cell`. The Team cell
 * becomes a tap target that opens a bottom-sheet modal listing the full
 * breakdown (record, total value, all position ranks) and a "View team"
 * button that links to the team's roster filter view. This satisfies the
 * mobile-first rule (no data hidden without being surfaced elsewhere).
 */

export type PowerRankingsRowData = {
  rosterRowId: string;
  sleeperRosterId: number;
  teamName: string;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
  /** Overall rank from league_power_rankings_cache.overall_rank. Null when
   * the cache hasn't built yet for this (format, source). */
  overallRank: number | null;
  /** Per-position rank (1 = league-best). Null when the team has zero
   * combined value at that position or no cache row exists. */
  positionRanks: {
    QB: number | null;
    RB: number | null;
    WR: number | null;
    TE: number | null;
    PICKS: number | null;
  };
  record: { wins: number; losses: number; ties: number };
  /** Total value of all assets on the team (starters + bench + picks) from
   * league_power_rankings_cache.total_value. Null when no cache row exists. */
  totalValue: number | null;
  /** Power Pulse score, 1 to 99. Null until the Power Pulse cache is built. */
  powerPulse: number | null;
  /** League rank by Power Pulse, 1 = best. */
  pulseRank: number | null;
  /** League rank by total team value, 1 = most valuable. */
  valueRank: number | null;
  /** Contender / Loaded / Bubble / Rebuilder. Null before the first
   * Power Pulse calculation, which is also when powerPulse is null. */
  status: TeamStatus | null;
  /**
   * The title line and the playoff line, already worded for the league's phase
   * and kind (odds, seed, result, or survival). Null before Power Pulse runs.
   */
  odds: OddsSummary | null;
};

export function PowerRankingsRow({
  data,
  teamCount,
  sleeperLeagueId,
  linkUsername = null,
  valueIsBeacon = false,
  showPicks = true,
}: {
  data: PowerRankingsRowData;
  teamCount: number;
  sleeperLeagueId: string;
  /** Forwarded from `?username=` so the team link keeps the in-view league
   * switcher alive when it lands back on the main deep view. */
  linkUsername?: string | null;
  /** True when the league's selected value source is FF Beacon, so the total
   * team value renders with the FF Beacon mark. */
  valueIsBeacon?: boolean;
  /** Whether the Picks rank column (desktop) and Picks tile (mobile sheet)
   * render. False when draft picks are excluded from the rankings (picks
   * toggle off) or the league is redraft. Must match the header column set. */
  showPicks?: boolean;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  // Where focus goes when the sheet closes because the screen grew past the
  // phone layout: the button that opened it is hidden at that width.
  const teamLinkRef = useRef<HTMLAnchorElement>(null);
  const teamHref = (() => {
    const qs = new URLSearchParams({
      tab: "teams",
      roster: String(data.sleeperRosterId),
    });
    if (linkUsername) qs.set("username", linkUsername);
    return leagueHrefWithParams(sleeperLeagueId, "", qs);
  })();

  return (
    <>
      <tr className="hover:bg-wash">
        <td className="w-px whitespace-nowrap py-2 pl-3 pr-2 text-center">
          <span className="ss-display block text-[30px] md:text-[32px]">
            {data.overallRank ?? "-"}
          </span>
        </td>
        <td className="px-3 py-2">
          {/* Mobile: tap-to-open-sheet. Desktop: direct link. */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            aria-label={`Open details for ${data.teamName}`}
            className="flex w-full min-h-11 items-center gap-3 text-left transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus md:hidden"
          >
            <TeamIdentity data={data} />
            <ChevronRight className="ml-auto h-4 w-4 text-ink-subtle" />
          </button>
          <Link
            ref={teamLinkRef}
            href={teamHref}
            aria-label={`Open ${data.teamName} on the Teams tab. Chip filter will show only this team.`}
            className="hidden items-center gap-3 hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus md:flex"
          >
            <TeamIdentity data={data} />
          </Link>
        </td>
        <PulseCell
          powerPulse={data.powerPulse}
          pulseRank={data.pulseRank}
          teamCount={teamCount}
        />
        {/* Odds beside the Pulse score, at every breakpoint: who wins the title
            and who makes the playoffs is the next thing a reader looks for
            after the score. Two labeled lines, real text. */}
        <td className="px-2 py-2 text-left">
          {data.odds ? (
            <span className="block font-mono text-xs tabular-nums leading-snug text-ink-muted">
              <span className="block whitespace-nowrap">
                {data.odds.primary.label}{" "}
                <span className="text-sm font-extrabold text-accent">
                  {data.odds.primary.text}
                </span>
              </span>
              <span className="block whitespace-nowrap">
                {data.odds.secondary.label}{" "}
                <span className="font-bold text-ink">{data.odds.secondary.text}</span>
              </span>
            </span>
          ) : (
            <span className="text-xs text-ink-subtle">No odds yet</span>
          )}
        </td>
        {/* Outlook. Short label here so the column stays narrow; the badge's
            aria-label still carries the full wording and the reasoning. Hidden
            below md alongside the other analysis columns, where the sheet
            picks it up. */}
        <td className="hidden px-3 py-2 md:table-cell">
          {data.status ? (
            <TeamStatusBadge status={data.status} size="sm" compact />
          ) : (
            <span className="text-xs text-ink-subtle">-</span>
          )}
        </td>
        <PositionRankCell rank={data.positionRanks.QB} teamCount={teamCount} />
        <PositionRankCell rank={data.positionRanks.RB} teamCount={teamCount} />
        <PositionRankCell rank={data.positionRanks.WR} teamCount={teamCount} />
        <PositionRankCell rank={data.positionRanks.TE} teamCount={teamCount} />
        {showPicks && (
          <PositionRankCell rank={data.positionRanks.PICKS} teamCount={teamCount} />
        )}
        {/* One visible text node per figure, with only the words the eye
            does not need appended sr-only INSIDE the same element. An
            aria-label on a td is not reliably read, and the old markup hid the
            rank from assistive technology behind it. */}
        <td className="hidden px-4 py-2 text-right font-mono font-semibold tabular-nums text-ink md:table-cell">
          {data.totalValue != null ? (
            <BeaconValue show={valueIsBeacon}>{formatValue(data.totalValue)}</BeaconValue>
          ) : (
            <Missing words="No value yet" />
          )}
          {data.valueRank != null && (
            <span className="block text-xs font-normal text-ink-subtle">
              <span className="sr-only">, </span>
              {rankOrdinal(data.valueRank)}
              <span className="sr-only"> in the league by value</span>
            </span>
          )}
        </td>
      </tr>
      {sheetOpen && (
        <TeamRankSheet
          data={data}
          teamCount={teamCount}
          teamHref={teamHref}
          valueIsBeacon={valueIsBeacon}
          showPicks={showPicks}
          onClose={() => setSheetOpen(false)}
          wideReturnRef={teamLinkRef}
        />
      )}
    </>
  );
}

function TeamIdentity({ data }: { data: PowerRankingsRowData }) {
  return (
    <>
      <SleeperAvatar
        avatarId={data.ownerAvatarId}
        initial={data.teamName.charAt(0)}
        title={data.teamName}
        size={36}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">
          {data.teamName}
        </span>
        {ownerLine(data.teamName, data.ownerHandle) && (
          <span className="block truncate text-xs text-ink-subtle">
            {ownerLine(data.teamName, data.ownerHandle)}
          </span>
        )}
      </span>
    </>
  );
}

/**
 * The Power Pulse score. Visible at every breakpoint, unlike the positional
 * rank columns, because it is the primary ranking signal: hiding it on mobile
 * would leave the row ordered by a number the reader cannot see.
 */
function PulseCell({
  powerPulse,
  pulseRank,
  teamCount,
}: {
  powerPulse: number | null;
  pulseRank: number | null;
  teamCount: number;
}) {
  if (powerPulse == null) {
    return (
      <td className="px-2 py-2 text-center font-mono text-sm tabular-nums text-ink-subtle">
        <Missing words="Not calculated yet" />
      </td>
    );
  }
  const tone =
    powerPulse >= 70
      ? { color: "rgb(var(--c-accent))", border: "rgb(var(--c-accent))" }
      : powerPulse >= 45
        ? { color: "rgb(var(--c-ink))", border: "rgb(var(--c-ink-subtle))" }
        : { color: "rgb(var(--c-flare-ink))", border: "rgb(var(--c-flare-ink))" };
  return (
    <td className="px-2 py-2 text-center">
      <span
        className="inline-flex h-9 w-9 items-center justify-center border font-mono text-sm font-extrabold tabular-nums"
        style={{ color: tone.color, borderColor: tone.border }}
      >
        {powerPulse}
        {pulseRank != null && (
          <span className="sr-only">
            , {rankOrdinal(pulseRank)} of {teamCount}
          </span>
        )}
      </span>
    </td>
  );
}

function PositionRankCell({
  rank,
  teamCount,
}: {
  rank: number | null;
  teamCount: number;
}) {
  const tier = rankTier(rank, teamCount);
  const style =
    tier === "top"
      ? { color: "rgb(var(--c-accent))" }
      : tier === "bottom"
        ? { color: "rgb(var(--c-flare-ink))" }
        : { color: "rgb(var(--c-ink))" };
  const srTier =
    tier === "top" ? ", top three" : tier === "bottom" ? ", bottom three" : "";
  return (
    <td
      className="hidden px-3 py-2 text-center font-mono font-semibold tabular-nums md:table-cell"
      style={style}
    >
      {rank != null ? (
        <>
          {rankOrdinal(rank)}
          {srTier && <span className="sr-only">{srTier}</span>}
        </>
      ) : (
        <Missing words="No rank" />
      )}
    </td>
  );
}

function TeamRankSheet({
  data,
  teamCount,
  teamHref,
  valueIsBeacon,
  showPicks,
  onClose,
  wideReturnRef,
}: {
  data: PowerRankingsRowData;
  teamCount: number;
  teamHref: string;
  valueIsBeacon: boolean;
  showPicks: boolean;
  onClose: () => void;
  wideReturnRef: RefObject<HTMLAnchorElement | null>;
}) {
  const labelId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  // Two-phase open so the panel slides up from below instead of popping in.
  const [entered, setEntered] = useState(false);

  // Read by the Escape handler, never by a dep array. The parent passes an
  // inline arrow, so a fresh identity on every parent render would tear the
  // focus effect down and hand focus back to the row behind the sheet while
  // the sheet was still open. Same reasoning as components/slide-up-dialog.tsx.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
    const t = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(t);
  }, []);

  // Gated on `mounted`: the portal renders nothing on the first pass, so an
  // effect that ran then found no close button to focus and never ran again.
  // Same fix as components/confirm-dialog.tsx.
  useEffect(() => {
    if (!mounted) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab" && sheetRef.current) {
        const focusables = sheetRef.current.querySelectorAll<HTMLElement>(
          FOCUSABLE,
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // The sheet is hidden by styling from this width up (md:hidden). Left open
    // it would keep the scroll lock and the focus trap on something invisible,
    // as happens when a phone is turned sideways.
    const wideReturn = wideReturnRef.current;
    const wide = window.matchMedia?.(WIDE_QUERY);
    const onWidth = () => {
      if (wide?.matches) onCloseRef.current();
    };
    wide?.addEventListener("change", onWidth);

    return () => {
      wide?.removeEventListener("change", onWidth);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (wide?.matches) wideReturn?.focus();
      else previouslyFocused?.focus?.();
    };
  }, [mounted, wideReturnRef]);

  if (!mounted) return null;

  const record = `${data.record.wins}-${data.record.losses}${data.record.ties ? `-${data.record.ties}` : ""}`;

  const portal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      className="fixed inset-0 z-50 flex items-end justify-center md:hidden"
    >
      <button
        type="button"
        aria-label="Close team details"
        onClick={onClose}
        className={`absolute inset-0 bg-ground/80 transition-opacity duration-200 motion-reduce:transition-none ${
          entered ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={sheetRef}
        className={`relative w-full max-w-2xl border border-line bg-ground text-ink transition-transform duration-300 ease-out motion-reduce:transition-none ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
        style={{
          // Reserve space for the iOS home indicator / Android gesture bar.
          paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
        }}
      >
        {/* Drag handle: a flat ink bar. */}
        <div className="flex justify-center pt-2">
          <span
            aria-hidden="true"
            className="h-1.5 w-12 bg-ink"
          />
        </div>

        <header className="flex items-start gap-3 px-5 pt-4">
          <SleeperAvatar
            avatarId={data.ownerAvatarId}
            initial={data.teamName.charAt(0)}
            title={data.teamName}
            size={48}
          />
          <div className="min-w-0 flex-1">
            <h2
              id={labelId}
              className="ss-display truncate text-[28px] text-ink"
            >
              {data.teamName}
            </h2>
            {ownerLine(data.teamName, data.ownerHandle) && (
              <p className="truncate text-xs text-ink-subtle">
                {ownerLine(data.teamName, data.ownerHandle)}
              </p>
            )}
            <p className="mt-1 font-mono text-xs tabular-nums text-ink-muted">
              Record {record}
              {data.overallRank != null && (
                <>
                  {", "}
                  <span className="text-ink">
                    {rankOrdinal(data.overallRank)} overall
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close team details"
            className="ss-seg -mr-1 h-11 w-11 flex-shrink-0 px-0"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </header>

        {/* Outlook, which the desktop table shows in its own column. Full
            label and the reasoning, since there is room here. */}
        {data.status && (
          <div className="mx-6 mt-4 border-t border-line-soft py-3">
            <span className="ss-label block font-bold text-ink-subtle">
              Outlook
            </span>
            <span className="mt-2 block">
              <TeamStatusBadge status={data.status} />
            </span>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {data.status.reason}
            </p>
          </div>
        )}

        {/* Power Pulse and total value side by side. The desktop table shows
            both, so the sheet must too. */}
        <div className="mx-5 mt-4 grid grid-cols-2 gap-3">
          {/* Real text throughout: an aria-label on a plain div is dropped by
              most screen readers, and the rank lines used to be hidden. A
              missing figure says so in words a sighted reader sees too. */}
          <div className="border-t border-line-soft py-3">
            <span className="ss-label block font-bold text-ink-subtle">
              Power Pulse
            </span>
            {data.powerPulse != null ? (
              <span className="ss-display mt-0.5 block text-[32px] text-accent">
                {data.powerPulse}
              </span>
            ) : (
              <span className="mt-1 block text-xs text-ink-muted">Not calculated yet</span>
            )}
            {data.pulseRank != null && (
              <span className="text-xs text-ink-subtle">
                <span className="sr-only">, </span>
                {rankOrdinal(data.pulseRank)} of {teamCount}
              </span>
            )}
          </div>
          <div className="border-t border-line-soft py-3">
            <span className="ss-label block font-bold text-ink-subtle">
              Total value
            </span>
            {data.totalValue != null ? (
              <span className="ss-display mt-0.5 block text-[32px] text-ink">
                <BeaconValue show={valueIsBeacon}>{formatValue(data.totalValue)}</BeaconValue>
              </span>
            ) : (
              <span className="mt-1 block text-xs text-ink-muted">No value yet</span>
            )}
            {data.valueRank != null && (
              <span className="text-xs text-ink-subtle">
                <span className="sr-only">, </span>
                {rankOrdinal(data.valueRank)} of {teamCount}
              </span>
            )}
          </div>
        </div>

        <section
          aria-label="Position ranks"
          className="grid grid-cols-3 gap-2 px-5 pt-5"
        >
          <RankTile label="QB" rank={data.positionRanks.QB} teamCount={teamCount} />
          <RankTile label="RB" rank={data.positionRanks.RB} teamCount={teamCount} />
          <RankTile label="WR" rank={data.positionRanks.WR} teamCount={teamCount} />
          <RankTile label="TE" rank={data.positionRanks.TE} teamCount={teamCount} />
          {showPicks && (
            <RankTile
              label="Picks"
              rank={data.positionRanks.PICKS}
              teamCount={teamCount}
            />
          )}
          <RankTile
            label="Overall"
            rank={data.overallRank}
            teamCount={teamCount}
            emphasize
          />
        </section>

        <div className="mt-6 flex flex-col gap-3 px-6">
          <Link
            href={teamHref}
            className="ss-btn"
            onClick={onClose}
          >
            View team →
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center ss-btn ss-btn-outline"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(portal, document.body);
}

function RankTile({
  label,
  rank,
  teamCount,
  emphasize = false,
}: {
  label: string;
  rank: number | null;
  teamCount: number;
  emphasize?: boolean;
}) {
  const tier = rankTier(rank, teamCount);
  const accent =
    tier === "top"
      ? { color: "rgb(var(--c-accent))", border: "rgb(var(--c-accent))" }
      : tier === "bottom"
        ? { color: "rgb(var(--c-flare-ink))", border: "rgb(var(--c-flare-ink))" }
        : { color: "rgb(var(--c-ink))", border: "rgb(var(--c-ink-subtle))" };
  const srTier =
    tier === "top"
      ? ", top three in league"
      : tier === "bottom"
        ? ", bottom three in league"
        : "";
  // Real text, read in order: "QB rank, 3rd of 12, top three in league".
  // The aria-label this used to carry sat on a plain div and was dropped.
  return (
    <div
      className={`flex flex-col items-center gap-0.5 py-3 text-center ${
        emphasize ? "border-t border-line" : "border-t border-line-soft"
      }`}
      style={{ borderColor: accent.border }}
    >
      <span className="ss-label font-bold text-ink-subtle">
        {label}
        <span className="sr-only"> rank, </span>
      </span>
      <span
        className="ss-display text-[28px]"
        style={{ color: accent.color }}
      >
        {rank != null ? rankOrdinal(rank) : <Missing words="No rank" />}
      </span>
      {teamCount > 0 && (
        <span className="text-xs tabular-nums text-ink-subtle">
          of {teamCount}
          {srTier && <span className="sr-only">{srTier}</span>}
        </span>
      )}
    </div>
  );
}

/**
 * A figure that does not exist yet. The dash is drawn for the eye and the
 * words are read instead of it, because "dash" tells a listener nothing. The
 * dash is a placeholder glyph, not a number, so hiding it hides no data.
 */
function Missing({ words }: { words: string }) {
  return (
    <>
      <span aria-hidden="true">-</span>
      <span className="sr-only">{words}</span>
    </>
  );
}

function ChevronRight({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function rankTier(
  rank: number | null,
  teamCount: number,
): "top" | "bottom" | "mid" | "unknown" {
  if (rank == null || teamCount === 0) return "unknown";
  if (rank <= 3) return "top";
  if (rank > teamCount - 3) return "bottom";
  return "mid";
}

function formatValue(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  const n = Number(v);
  return n >= 1000 ? Math.round(n).toLocaleString() : n.toFixed(0);
}

function rankOrdinal(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}
