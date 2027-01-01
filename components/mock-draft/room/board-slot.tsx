"use client";

import { useEffect, useRef } from "react";
import type { BoardChoices } from "@/lib/mock-draft/server/board-choices";
import { BoardPicker, type BoardPickerProps, type BoardPickerRow } from "../draft/board-picker";
import { PlusOrderOffer } from "../draft/plus-order-offer";
import { useRoomAnnouncer } from "../room-announcer";
import { BOARDS_UNREAD } from "./use-own-view";

/** What opens under "My rankings" or "Staff rankings" in a room's order control. */
export function BoardSlot({
  kind,
  mode,
  boards,
  onLoad,
  formatSlug,
  inUseBoardId,
  onUse,
  onBack,
  onDone,
}: Pick<BoardPickerProps, "mode" | "inUseBoardId" | "onUse" | "onBack" | "onDone"> & {
  kind: "mine" | "staff";
  /** Null while they load. */
  boards: BoardChoices | null;
  onLoad: () => void;
  /** The room's format, for the note on a board built for another one. */
  formatSlug: string;
}) {
  const announcer = useRoomAnnouncer();
  const offer = boards?.boardOffer ?? "unknown";
  // A failed read is asked again when the reader opens the row.
  const missing = useRef(offer === "unknown");
  useEffect(() => {
    if (missing.current) onLoad();
  }, [onLoad]);

  const problem = boards?.boardsProblem ?? (boards && offer === "unknown" ? BOARDS_UNREAD.boardsProblem : null);
  useEffect(() => {
    if (problem) announcer.polite(problem);
  }, [problem, announcer]);

  if (offer !== "member" && offer !== "unknown") {
    return <PlusOrderOffer kind={kind} mode={mode} state={offer} onClose={onBack} />;
  }
  const noted = <Row extends BoardPickerRow & { formatSlug: string | null }>(rows: readonly Row[] | null) =>
    rows?.map((row) => {
      const other = row.formatSlug && row.formatSlug !== formatSlug && row.formatName;
      const notes = [other ? `Built for ${row.formatName}` : null, row.mismatch].filter(Boolean);
      return { ...row, mismatch: notes.join(". ") || null };
    }) ?? null;
  const shared = {
    mode,
    inUseBoardId,
    onUse,
    onBack,
    onDone,
    problem,
  };
  return kind === "mine" ? (
    <BoardPicker {...shared} kind="mine" rows={noted(boards?.myBoards ?? null)} />
  ) : (
    <BoardPicker {...shared} kind="staff" rows={noted(boards?.staffBoards ?? null)} />
  );
}
