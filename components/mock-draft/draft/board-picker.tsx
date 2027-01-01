"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { MemberName } from "@/components/member-name";
import { formatEasternLongDate } from "@/lib/datetime";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { isSinglePositionScope, type BoardScope } from "@/lib/ranking-boards";
import { positionNoun } from "@/lib/site";
import { useRoomAnnouncer } from "../room-announcer";
import { useRowFocusKeeper } from "../use-row-focus-keeper";

/**
 * The reader's own ranking boards, or the boards staff offer, opened from the
 * order control (design spec 6.5). The caller draws it only for a reader with
 * board access, and passes the rows. A published board always names its
 * publisher, because its label alone can sound official.
 */

export interface BoardPickerRow {
  boardId: string;
  /** The board's own name, or the public label of a staff board. */
  name: string;
  /** Null for a board that was not built for a format. */
  formatName: string | null;
  scope: BoardScope | null;
  includesDefenders?: boolean;
  playerCount: number | null;
  /** ISO 8601. When the ranking last changed. */
  updatedAt: string;
  /** describeBoardMismatch from lib/ranking-boards/load-board, run on the server. */
  mismatch: string | null;
}

export interface StaffBoardPickerRow extends BoardPickerRow {
  publisher: { name: string; badge: MemberBadge | null };
}

/** What the server said after copying a board into the reader's view. */
export interface BoardImportResult {
  /** Board players who are not in this room's pool. */
  skippedPlayers: number;
}

type Rows =
  | { kind: "mine"; rows: readonly BoardPickerRow[] | null }
  | { kind: "staff"; rows: readonly StaffBoardPickerRow[] | null };

export type BoardPickerProps = Rows & {
  /** Sets the heading level: h3 in setup, where it follows the step h2. */
  mode: "setup" | "list" | "tray";
  /** The board the list follows now. */
  inUseBoardId: string | null;
  /**
   * Copies the board into the reader's view, or copies it again. Resolve false
   * when it did not happen, or { problem } with the server's own words. A
   * rejection counts as false. The picker shows and speaks the failure, so the
   * caller must not speak it or set the order control's error.
   */
  onUse: (boardId: string) => Promise<BoardImportResult | { problem: string } | false>;
  /** "Back to orders". The order control's close function. */
  onBack: () => void;
  /** The order control's done function, called after "Use this board". */
  onDone: () => void;
  /** The list could not be read. Said aloud by the caller. */
  problem?: string | null;
};

const NOT_CHANGED = "Your list order did not change. Try again.";
const NO_BOARDS = {
  mine: "You have no ranking boards yet.",
  staff: "No staff boards are shared right now.",
};

export function boardImportLine(name: string, skippedPlayers: number): string {
  const first = `Your list follows ${name}.`;
  if (skippedPlayers <= 0) return first;
  return skippedPlayers === 1
    ? `${first} 1 player on it is not in this draft.`
    : `${first} ${skippedPlayers} players on it are not in this draft.`;
}

function scopeWords(row: BoardPickerRow): string {
  if (row.scope === null) return "Positions not listed";
  if (row.scope === "overall") {
    return row.includesDefenders ? "All positions with defensive players" : "All positions";
  }
  if (row.scope === "defense") return "Defensive players";
  if (!isSinglePositionScope(row.scope)) return "Positions not listed";
  const noun = positionNoun(row.scope, "plural");
  return noun.charAt(0).toUpperCase() + noun.slice(1);
}

function details(row: BoardPickerRow): string {
  const count =
    row.playerCount === null
      ? "Player count not available"
      : `${row.playerCount} ${row.playerCount === 1 ? "player" : "players"}`;
  const date = formatEasternLongDate(row.updatedAt);
  const updated = date === "n/a" ? "Update date not available" : `Updated ${date}`;
  return `${row.formatName ?? "No format set"}. ${scopeWords(row)}. ${count}. ${updated}.`;
}

export function BoardPicker(props: BoardPickerProps) {
  const { kind, mode, inUseBoardId, problem } = props;
  // A staff board is never drawn without its publisher's name.
  const items =
    props.rows === null
      ? null
      : props.kind === "staff"
        ? props.rows
            .filter((row) => row.publisher?.name?.trim())
            .map((row) => ({ row, publisher: row.publisher }))
        : props.rows.map((row) => ({ row, publisher: null }));
  const count = items?.length ?? null;
  const announcer = useRoomAnnouncer();
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const loading = useRef(count === null);
  const sending = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [followed, setFollowed] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const Heading = mode === "setup" ? "h3" : "h4";

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Boards that arrive after the picker opened are announced once.
  useEffect(() => {
    if (!loading.current || count === null) return;
    loading.current = false;
    announcer.polite(
      count === 0 ? NO_BOARDS[kind] : `${count} ${count === 1 ? "board" : "boards"}.`,
    );
  }, [count, kind, announcer]);

  useRowFocusKeeper({
    containerRef: listRef,
    ids: items?.map(({ row }) => row.boardId) ?? [],
    fallbackRef: headingRef,
  });

  const use = async (row: BoardPickerRow, name: string, control: "use" | "refresh") => {
    if (sending.current) return;
    sending.current = true;
    setBusy(`${control}:${row.boardId}`);
    setFollowed(null);
    setFailed(null);
    try {
      let result: Awaited<ReturnType<BoardPickerProps["onUse"]>> = false;
      try {
        result = await props.onUse(row.boardId);
      } catch {
        // Treated as false, and said below.
      }
      if (result === false || "problem" in result) {
        const why = result === false ? NOT_CHANGED : result.problem;
        announcer.polite(why);
        setFailed(why);
        return;
      }
      const line = boardImportLine(name, result.skippedPlayers);
      announcer.polite(line);
      // A refresh keeps the list open, so it shows the line.
      if (control === "refresh") return setFollowed(line);
      // A new board closes the list, unless the reader has gone elsewhere while
      // it was copied.
      const at = document.activeElement;
      if (mounted.current && (at === document.body || rootRef.current?.contains(at))) {
        props.onDone();
      }
    } finally {
      sending.current = false;
      setBusy(null);
    }
  };

  return (
    <div ref={rootRef} className="space-y-3 py-3">
      <button type="button" className="ss-btn ss-btn-outline ss-btn-sm" onClick={props.onBack}>
        Back to orders
      </button>
      <Heading
        id={`${id}-heading`}
        ref={headingRef}
        tabIndex={-1}
        className="ss-display text-2xl text-ink"
      >
        Choose a board
      </Heading>
      {followed && <p className="text-sm text-ink">{followed}</p>}
      {[problem, failed].map(
        (words, index) =>
          words && (
            <p key={index} className="border-l-4 border-flare-ink pl-3 text-sm text-ink">
              {words}
            </p>
          ),
      )}
      <div ref={listRef}>
        {items === null ? (
          !problem && <p className="text-sm text-ink-muted">Loading boards.</p>
        ) : items.length === 0 ? (
          kind === "mine" ? (
            <div className="space-y-1">
              <p className="text-sm text-ink-muted">{NO_BOARDS.mine}</p>
              <Link
                href="/my-beacon/rankings"
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
              >
                Make one in Beacon Ranker
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">{NO_BOARDS.staff}</p>
          )
        ) : (
          <ul role="list" aria-labelledby={`${id}-heading`}>
            {items.map(({ row, publisher }, index) => {
              const lineId = `${id}-${index}`;
              const inUse = row.boardId === inUseBoardId;
              // The server names its copy of a staff board the same way.
              const name = publisher ? `${row.name} by ${publisher.name}` : row.name;
              return (
                <li key={row.boardId} className="space-y-2 border-b border-line-soft py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="ss-display min-w-0 break-words text-2xl text-ink">{row.name}</p>
                    {inUse && <span className="ss-tag">In use</span>}
                  </div>
                  <div id={lineId} className="space-y-1 text-sm text-ink-muted">
                    <p>
                      {publisher && (
                        <>
                          {"By "}
                          <MemberName name={publisher.name} badge={publisher.badge} />
                          {". "}
                        </>
                      )}
                      {details(row)}
                    </p>
                    {row.mismatch && (
                      <p className="flex flex-wrap gap-2">
                        <span className="ss-tag ss-tag-dashed whitespace-normal">{row.mismatch}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="ss-btn ss-btn-outline ss-btn-sm"
                      aria-describedby={lineId}
                      data-row-id={row.boardId}
                      data-row-control="use"
                      onClick={() => void use(row, name, "use")}
                    >
                      {busy === `use:${row.boardId}` ? "Saving" : "Use this board"}
                      <span className="sr-only">{` ${row.name}${inUse ? ", in use" : ""}`}</span>
                    </button>
                    {inUse && kind === "mine" && (
                      <button
                        type="button"
                        className="ss-btn ss-btn-outline ss-btn-sm"
                        aria-describedby={`${lineId}-refresh`}
                        data-row-id={row.boardId}
                        data-row-control="refresh"
                        onClick={() => void use(row, name, "refresh")}
                      >
                        {busy === `refresh:${row.boardId}` ? "Saving" : "Refresh from my board"}
                        <span className="sr-only">{` ${row.name}`}</span>
                      </button>
                    )}
                  </div>
                  {inUse && kind === "mine" && (
                    <p id={`${lineId}-refresh`} className="text-sm text-ink-muted">
                      Copies your latest changes into this room.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
