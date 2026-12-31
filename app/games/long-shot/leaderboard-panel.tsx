"use client";

/**
 * The boards (plan 13 and 18A.10), copied structurally from Signal Scout's
 * panel. Page 1 of the daily board is
 * server-rendered; other boards and pages are fetched on demand. The daily
 * board's first page opens with the podium and continues from rank 4 as rows;
 * all-time and streak use rows alone. The reader's own rank is a strip under
 * the list. Board switching is aria-pressed toggles, the Signal Scout pattern.
 */

import { useEffect, useId, useState } from "react";
import { BoardRowItem } from "@/components/long-shot/board-row";
import { Podium } from "@/components/long-shot/podium";
import { fetchLeaderboard } from "@/lib/long-shot/client";
import type { Board, LeaderboardView } from "@/lib/long-shot/leaderboards";

const BOARDS: Array<{ key: Board; label: string; unit: string; secondary: string | null }> = [
  { key: "daily", label: "Today", unit: "points", secondary: null },
  { key: "all_time", label: "All time", unit: "points", secondary: "Days played" },
  { key: "streak", label: "Streak", unit: "day streak", secondary: "Best streak" },
];

export function LeaderboardPanel({
  initialView,
  refresh = false,
}: {
  initialView: LeaderboardView | null;
  /** Fetch page 1 of the daily board on mount (after a completion moved it). */
  refresh?: boolean;
}) {
  const [view, setView] = useState<LeaderboardView | null>(initialView);
  const [board, setBoard] = useState<Board>(initialView?.board ?? "daily");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const headingId = useId();

  async function load(nextBoard: Board, page: number) {
    setBusy(true);
    setError(null);
    const res = await fetchLeaderboard(nextBoard, page);
    setBusy(false);
    if (!res.ok) {
      setError(
        res.code === "leaderboards_disabled"
          ? "Boards are paused."
          : res.code === "rate_limited"
            ? "Too many requests. Try again in a moment."
            : res.code === "suspended"
              ? "This account is suspended, so that is not available. Contact support if you think this is a mistake."
              : "The boards could not load. Try again.",
      );
      return;
    }
    setBoard(nextBoard);
    setView(res.data);
    const label = BOARDS.find((b) => b.key === nextBoard)?.label ?? "";
    setStatus(`${label} board, page ${res.data.page} of ${res.data.totalPages}.`);
  }

  useEffect(() => {
    if (refresh) void load("daily", 1);
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const meta = BOARDS.find((b) => b.key === board)!;
  const rows = view?.board === board ? view.rows : [];
  const showPodium = board === "daily" && view?.page === 1 && rows.length > 0;
  const listRows = showPodium ? rows.slice(3) : rows;

  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-6">
      <h2 id={headingId} className="ss-display text-[28px] text-ink sm:text-[32px]">
        Boards
      </h2>
      <div role="group" aria-label="Choose a board" className="mt-3 flex flex-wrap gap-2">
        {BOARDS.map((b) => (
          <button
            key={b.key}
            type="button"
            aria-pressed={board === b.key}
            disabled={busy}
            onClick={() => load(b.key, 1)}
            className="ss-seg -ml-0.5 first:ml-0"
          >
            {b.label}
          </button>
        ))}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {error && <p className="mt-3 text-sm text-signal-danger">{error}</p>}

      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          {view?.yourRank && view.board === board
            ? // The reader has a rank but the rows are empty: they are kept off
              // the board (said under their rank), or the shared board is a
              // minute behind.
              view.viewerHidden
              ? "Nobody else is on this board yet."
              : "Nobody else is on this board yet. The shared board refreshes within a minute."
            : board === "daily"
              ? "Nobody has finished today's Hurry-Up yet. Be the first on the board."
              : "No one is on this board yet."}
        </p>
      ) : (
        <div className="mt-4">
          {showPodium && <Podium rows={rows} />}
          {listRows.length > 0 && (
            <ol className={showPodium ? "mt-4" : ""} aria-label={`${meta.label} board, ranks`}>
              {listRows.map((row, index) => (
                // Tied rows share a rank, so the place in the list is the key.
                <BoardRowItem key={index} row={row} figureUnit={meta.unit} secondaryLabel={meta.secondary} />
              ))}
            </ol>
          )}
        </div>
      )}

      {view?.yourRank && view.board === board && (
        // The row pads itself, so only the two paragraphs take the row edge.
        <div className="mt-4">
          <p className="ss-row-edge ss-kicker border-t border-line-soft bg-wash pt-2">Your rank</p>
          <ol aria-label="Your rank">
            <BoardRowItem row={view.yourRank} figureUnit={meta.unit} secondaryLabel={meta.secondary} />
          </ol>
          {view.viewerHidden && (
            <p className="ss-row-edge bg-wash pb-3 text-xs text-ink-muted">
              Your account is kept off the public boards, so this is where you would stand; nobody else sees this
              row.
            </p>
          )}
        </div>
      )}

      {view && view.board === board && view.totalPages > 1 && (
        <nav aria-label={`${meta.label} board pages`} className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={busy || view.page <= 1}
            onClick={() => load(board, view.page - 1)}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Previous page
          </button>
          <span className="text-sm text-ink-muted">
            Page {view.page} of {view.totalPages}
          </span>
          <button
            type="button"
            disabled={busy || view.page >= view.totalPages}
            onClick={() => load(board, view.page + 1)}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Next page
          </button>
        </nav>
      )}
    </section>
  );
}
