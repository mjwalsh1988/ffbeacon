"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { PositionChip } from "@/components/position-chip";
import { PlayerAvatar } from "@/components/season-pulse/bits";
import { rookiePickName, rookiePickNumber, stackedStats } from "@/lib/mock-draft/stat-words";
import type { DrafterStats, PoolEntry, SavedPlayer, SavedRookiePick } from "@/lib/mock-draft/types";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { nflTeamName } from "@/lib/nfl-teams";
import { useCardHost } from "./card-host";
import { STILL_SENDING } from "./draft/reason-line";
import { useRoomAnnouncer } from "./room-announcer";
import { NaFigure } from "./na-figure";
import { BeatLine } from "./visuals/beat-line";

/** The small pieces every mock draft list uses, so a player looks the same everywhere. */

/** A pool entry, or what a saved pick keeps (no sleeper id, no rookie number). */
export type PartEntry = PoolEntry | SavedPlayer | SavedRookiePick;

/** "1.01" for a pool entry. A saved rookie pick is numbered by its caller. */
function pickNumber(entry: PartEntry, given?: string): string {
  return given ?? ("round" in entry && "slot" in entry ? rookiePickNumber(entry) : "");
}

function fontSize(size: number): number {
  if (size >= 132) return 32;
  if (size >= 64) return 15;
  return size >= 40 ? 11 : 8;
}

export function EntryPhoto({
  entry,
  size,
  number,
}: {
  entry: PartEntry;
  size: number;
  number?: string;
}) {
  if (entry.kind === "player") {
    return (
      <PlayerAvatar
        position={entry.position}
        sleeperId={"sleeperId" in entry ? entry.sleeperId : null}
        team={entry.nflTeam}
        size={size}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="ss-fig inline-flex shrink-0 items-center justify-center border-2 border-dashed border-violet-ink font-semibold text-violet-ink"
      style={{ width: size, height: size, fontSize: fontSize(size) }}
    >
      {pickNumber(entry, number)}
    </span>
  );
}

export function OpenHole({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 border border-dashed border-line"
      style={{ width: size, height: size }}
    />
  );
}

/** Attributes the row focus keeper reads. */
function rowAttrs(rowId: string | undefined, control: string) {
  return rowId ? { "data-row-id": rowId, "data-row-control": control } : {};
}

export function PlayerNameButton({
  entry,
  href,
  className = "",
  number,
  rowId,
}: {
  entry: PartEntry;
  href?: string;
  className?: string;
  number?: string;
  rowId?: string;
}) {
  const host = useCardHost();
  if (entry.kind === "rookie_pick") {
    const name =
      "slot" in entry ? rookiePickName(entry) : `${entry.classYear} Rookie Pick ${number ?? ""}`.trim();
    return <span className={`font-bold text-ink ${className}`}>{name}</span>;
  }
  const look = `min-h-11 min-w-11 text-left font-bold text-ink underline decoration-1 underline-offset-4 hover:no-underline ${className}`;
  if (href) {
    return (
      <Link href={href} className={`inline-flex items-center ${look}`} {...rowAttrs(rowId, "name")}>
        {entry.name}
      </Link>
    );
  }
  if (!host?.canOpenPlayer) return <span className={`font-bold text-ink ${className}`}>{entry.name}</span>;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={look}
      onClick={() => host.openPlayer(entry.entryId)}
      {...rowAttrs(rowId, "name")}
    >
      {entry.name}
    </button>
  );
}

export function EntryTag({ entry }: { entry: PartEntry }) {
  if (entry.kind === "player") return <PositionChip position={entry.position} />;
  return <span className="ss-tag ss-tag-dashed shrink-0 border-violet-ink text-violet-ink">Pick</span>;
}

export function NflLine({
  code,
  long = false,
  position,
}: {
  code: string | null;
  long?: boolean;
  position?: DraftPosition;
}) {
  if (!code) return <span className="text-ink-subtle">Free agent</span>;
  return (
    <span className="inline-flex items-center gap-1 text-ink-subtle">
      {position !== "DEF" && (
        <span className={`inline-flex ${code === "CAR" ? "dark:bg-ink" : ""}`}>
          <NflTeamLogo team={code} size={20} />
        </span>
      )}
      {long ? (nflTeamName(code) ?? code) : code}
    </span>
  );
}

/** The column a figure sits in, by what follows it. The finish has the first. */
const STAT_COLUMN: Record<string, string> = { " PPG": "col-start-2", " beat rate": "col-start-3" };
/** With another figure first: two by two on a phone, and four across from sm up. */
const STAT_COLUMN_LED: Record<string, string> = {
  " PPG": "col-start-1 row-start-2 sm:col-start-3 sm:row-start-1",
  " beat rate": "col-start-2 row-start-2 sm:col-start-4 sm:row-start-1",
};

/**
 * Finish, points per game and beat rate in three equal columns, so a figure starts at the
 * same place on every row. A figure that is missing is a phrase on a line of its own, except
 * the one phrase of a rookie or a missed season, which sits beside the beat rate.
 */
export function StatCells({
  stats,
  position,
  className = "",
  lead,
  rowId,
}: {
  /** Set in a list row, for the row focus keeper. */
  rowId?: string;
  stats: DrafterStats | null;
  position: DraftPosition;
  className?: string;
  /** A figure in a column before these three. */
  lead?: ReactNode;
}) {
  const parts = stackedStats(stats, position);
  // A rookie or a missed season has one phrase, and it takes the columns beside the figure.
  const phrasePlace = !stats?.missingReason
    ? "col-span-full"
    : lead
      ? "col-start-2 row-start-1 sm:col-span-2"
      : "col-span-2 col-start-1 row-start-1";
  const column = (suffix: string) =>
    lead
      ? (STAT_COLUMN_LED[suffix] ?? "col-start-2 row-start-1")
      : `row-start-1 ${STAT_COLUMN[suffix] ?? "col-start-1"}`;
  return (
    <span className={`grid gap-x-2 text-xs text-ink-muted ${lead ? "grid-cols-2 gap-y-1 sm:grid-cols-4" : "grid-cols-3"} ${className}`}>
      {lead && <span className="col-start-1 row-start-1 min-w-0">{lead}</span>}
      {parts.map((part) =>
        "figure" in part ? (
          <span key={part.suffix} className={`min-w-0 ${column(part.suffix)}`}>
            {part.note ? (
              <span className="block text-sm">
                <NaFigure note={part.note} rowId={rowId} control="beat-line" fromTop />
              </span>
            ) : (
              <b className="ss-fig block text-sm font-bold text-ink">{part.figure}</b>
            )}
            {part.suffix}
            {part.suffix === " beat rate" && (
              <BeatLine weekly={stats?.weekly} className="mt-1 max-w-full" />
            )}
          </span>
        ) : (
          <span key={part.words} className={phrasePlace}>
            {part.words}
          </span>
        ),
      )}
    </span>
  );
}

export function DraftButton({
  name,
  word = "Draft",
  visibleName = false,
  allowed,
  busy,
  reasonId,
  onPress,
  onBlocked,
  rowId,
  className = "",
}: {
  /** The player's name, which finishes the accessible name. */
  name: string;
  word?: "Draft" | "Choose";
  /** Shows the name too, on the Best available card. */
  visibleName?: boolean;
  allowed: boolean;
  busy: boolean;
  /** The visible line that says why it cannot be used. */
  reasonId: string;
  onPress: () => void;
  onBlocked: () => void;
  rowId?: string;
  className?: string;
}) {
  const announcer = useRoomAnnouncer();
  return (
    <button
      type="button"
      className={`ss-btn ss-btn-lamp ss-btn-sm ss-btn-waiting ${className}`}
      aria-disabled={allowed && !busy ? undefined : true}
      aria-describedby={allowed ? undefined : reasonId}
      onClick={() => {
        if (busy) announcer.polite(STILL_SENDING);
        else if (!allowed) onBlocked();
        else onPress();
      }}
      {...rowAttrs(rowId, "draft")}
    >
      {/* One text node with the name in view, or the gap between flex items widens the space. */}
      {visibleName ? (
        `${busy ? "Drafting" : word} ${name}`
      ) : (
        <>
          {busy ? "Drafting" : word}
          <span className="sr-only">{` ${name}`}</span>
        </>
      )}
    </button>
  );
}

/** A rookie pick that opens once the one before it is taken. */
export function NotYetButton({
  name,
  describedBy,
  onPress,
  rowId,
  className = "",
}: {
  name: string;
  /** The line that says which pick goes first. */
  describedBy?: string;
  onPress?: () => void;
  rowId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`ss-btn ss-btn-outline ss-btn-sm ss-btn-waiting ${className}`}
      aria-disabled="true"
      aria-describedby={describedBy}
      onClick={onPress}
      {...rowAttrs(rowId, "draft")}
    >
      Not yet<span className="sr-only">{` ${name}`}</span>
    </button>
  );
}

/**
 * The one queue button. What it shows changes with the queue, and a queued one says Remove
 * under a mouse or keyboard focus (ss-btn-queue in globals.css). Every label is always in
 * the button, one on top of the other, so its width never changes. The spoken name says
 * what a press does, and changes only when the queue does.
 */
export function QueueButton({
  name,
  queued,
  onToggle,
  rowId,
  className = "",
}: {
  name: string;
  queued: boolean;
  onToggle: () => void;
  rowId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={queued ? `Queued. Press to remove ${name} from queue.` : `Add ${name} to queue`}
      data-queued={queued ? "" : undefined}
      className={`ss-btn ss-btn-outline ss-btn-sm ss-btn-queue ${className}`}
      onClick={onToggle}
      {...rowAttrs(rowId, "queue")}
    >
      <span data-label="add">
        <span aria-hidden="true">+</span> Queue
      </span>
      <span data-label="queued">
        <Check aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
        Queued
      </span>
      <span data-label="remove">Remove</span>
    </button>
  );
}
