"use client";

/**
 * Supporting cockpit panels for the draft room: at-a-glance status, the sync
 * control with plain-English guidance, and a "best remaining by position" board
 * so the user sees the shape of the pool without clicking around. All read from
 * the shaped draft cache / ranked board; no Sleeper or Supabase calls.
 */

import { Clock } from "lucide-react";
import type { ShapedDraftCache } from "@/lib/on-the-clock/types";
import type { DraftPosition, RankedPlayer } from "./fixtures";
import { POSITION_BADGE } from "@/lib/on-the-clock/position-colors";
import { draftStatusLabel } from "./draft-status-label";
import type { TurnPhase } from "@/lib/on-the-clock/turn-state";
import { Panel, StatReadout } from "./panel";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Room status, set as a broadcast "on the clock" block under a heavy rule: a
 * clock icon, the big round.pick numeral, and the on-the-clock team, plus the supporting
 * status / last-pick lines and the Teams / Rounds / Picks readout. Shown in the
 * sidebar on every view, so the redundant Who-to-pick card was removed.
 */
export function DraftRoomStatus({
  draft,
  onTheClockTeam,
  onTheClockRound,
  onTheClockPickInRound,
  onTheClockOverallPickNo,
  isYourTurn,
  turnPhase = "live",
  myPickIsNext = false,
  lastPickLabel,
  instanceId = "room-status",
  headingLevel = 2,
}: {
  draft: ShapedDraftCache["draft"];
  onTheClockTeam: string;
  onTheClockRound: number;
  onTheClockPickInRound: number;
  onTheClockOverallPickNo: number;
  isYourTurn: boolean;
  /** Anything but "live" means nobody is on the clock. */
  turnPhase?: TurnPhase;
  /** The reader holds the next pick, whether or not the clock is running. */
  myPickIsNext?: boolean;
  lastPickLabel: string;
  /**
   * Unique per mounted copy. The room renders this panel TWICE (the sticky rail
   * and the full-width board view), and both copies are in the DOM at once
   * because inactive views are hidden rather than unmounted. With one
   * hardcoded id, both sections pointed `aria-labelledby` at the same heading,
   * and the hidden copy owns it: content inside `hidden` is out of the
   * accessibility tree, so the VISIBLE panel could resolve to no name at all.
   */
  instanceId?: string;
  /**
   * Level for this panel's sr-only heading. Defaults to 2, which is right in
   * the page. Inside the mobile Quick info dialog the panels sit under the
   * dialog's own h2, so the room passes 3 and the outline reads as a container
   * with four panels rather than five peers.
   */
  headingLevel?: 2 | 3;
}) {
  const StatusHeading = headingLevel === 3 ? "h3" : "h2";
  const statusWord = draftStatusLabel(draft.draftStatus);
  const onClock = onTheClockOverallPickNo > 0;
  const pickLabel = onClock ? `${pad(onTheClockRound)}.${pad(onTheClockPickInRound)}` : null;

  return (
    <section
      id={instanceId}
      aria-labelledby={`${instanceId}-heading`}
      className="scroll-mt-4"
    >
      <StatusHeading id={`${instanceId}-heading`} className="sr-only">
        Room status
      </StatusHeading>

      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center text-ink">
          <Clock className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="ss-kicker flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 bg-lamp animate-pulse motion-reduce:animate-none"
            />
            {turnPhase === "live"
              ? "On the clock"
              : turnPhase === "not-started"
                ? "First pick"
                : turnPhase === "paused"
                  ? "Draft paused"
                  : "Auction"}
          </p>
          {onClock && turnPhase === "auction" ? (
            <p className="mt-1 text-base text-ink-muted">
              This is an auction draft, so there is no pick order.
            </p>
          ) : onClock ? (
            <>
              <p className="mt-0.5 flex items-baseline gap-2">
                <span className="ss-display text-[44px]">{pickLabel}</span>
                <span className="text-sm text-ink-muted">overall #{onTheClockOverallPickNo}</span>
              </p>
              <p className="mt-1 text-base">
                {turnPhase === "not-started" ? (
                  <span className="text-ink-muted">
                    {myPickIsNext ? "You have" : `${onTheClockTeam} has`} the first pick. The draft
                    has not started.
                  </span>
                ) : turnPhase === "paused" ? (
                  <span className="text-ink-muted">
                    {myPickIsNext ? "You are" : `${onTheClockTeam} is`} up when the draft resumes
                  </span>
                ) : isYourTurn ? (
                  <span className="ss-mark font-bold">Your pick. You are up.</span>
                ) : (
                  <span className="text-ink-muted">{onTheClockTeam} is on the clock</span>
                )}
              </p>
            </>
          ) : (
            <p className="ss-display mt-1 text-[32px] text-ink">Draft complete</p>
          )}
        </div>
      </div>

      <dl className="mt-4 space-y-1 border-t border-line pt-3 text-base">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="font-semibold text-ink">Status</dt>
          <dd className="font-bold text-ink">{statusWord}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 font-semibold text-ink">Last pick</dt>
          <dd className="min-w-0 truncate text-ink-muted">{lastPickLabel}</dd>
        </div>
      </dl>

      <dl className="mt-3 grid grid-cols-3 gap-2">
        <StatReadout label="Teams" value={String(draft.settings.teams ?? 0)} accent="ink" />
        <StatReadout label="Rounds" value={String(draft.settings.rounds ?? 0)} accent="ink" />
        <StatReadout label="Picks" value={String(draft.pickCount)} accent="cyan" />
      </dl>
    </section>
  );
}

const POSITION_ORDER: DraftPosition[] = ["QB", "RB", "WR", "TE", "K", "DEF"];

export function BestRemainingByPosition({
  players,
  columns = 1,
  instanceId = "otc-best-remaining",
  headingLevel = 2,
}: {
  players: RankedPlayer[];
  /** 1 = single stacked list (sidebar). 2 = two columns (board-view top bar), which
   *  keeps the panel short enough to sit beside the room-status card. */
  columns?: 1 | 2;
  /**
   * DOM id for the panel. Override when a second copy can be on the page at the
   * same time (the board view renders one inline while the mobile sidebar sheet
   * holds another), because two elements sharing an id break every
   * aria-labelledby and every in-page link that points at it.
   */
  instanceId?: string;
  /** See DraftRoomStatus.headingLevel. Forwarded to Panel. */
  headingLevel?: 2 | 3;
}) {
  const best = POSITION_ORDER.map((pos) => {
    const top = players
      .filter((p) => p.position === pos)
      .sort((a, b) => b.value - a.value)[0];
    return { pos, top };
  }).filter((r) => r.top);

  const twoCol = columns === 2;

  return (
    <Panel
      id={instanceId}
      eyebrow="At a glance"
      title="Best remaining by position"
      helper="Top value still available at each spot."
      headingLevel={headingLevel}
    >
      <ul
        role="list"
        className={twoCol ? "grid grid-cols-1 gap-x-6 sm:grid-cols-2" : ""}
      >
        {best.map(({ pos, top }) => (
          <li
            key={pos}
            className="flex items-center justify-between gap-3 border-b border-line-soft py-3"
          >
            <span className="flex items-center gap-2">
              <span className={`${POSITION_BADGE[pos]} w-10 shrink-0 text-center`}>{pos}</span>
              <span className="truncate text-base font-medium text-ink">{top!.name}</span>
            </span>
            <span className="ss-fig shrink-0 text-base font-bold text-ink">
              {top!.value.toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
