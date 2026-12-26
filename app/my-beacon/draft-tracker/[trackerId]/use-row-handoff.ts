"use client";

/**
 * Undo and move take the pressed button out from under the reader. Focus left
 * alone falls to the page body, which in the phone sheet is behind a modal. It
 * goes to the same row if that is still listed, else the row now in its place,
 * else the container. A move followed to its new roster stays watched, because a
 * failed save puts the row back and unmounts the button just focused.
 */

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { RosterEntry, RosterGroup } from "./team-rosters";

/** The row button the reader pressed. */
type RowControl = "undo" | "move";
type Handoff = {
  playerId: string;
  control: RowControl;
  /** The roster the row sat on. It changes when the row leaves or moves. */
  group: string | undefined;
  index: number;
  /** Focus has already followed the row once. */
  followed: boolean;
};

const groupOf = (groups: RosterGroup[], playerId: string) =>
  groups.find((group) => group.entries.some((e) => e.playerId === playerId))?.key;

/** Every row's button of one kind, in the order they are read. */
const rowButtons = (container: HTMLElement | null, control: RowControl) =>
  Array.from(container?.querySelectorAll<HTMLElement>(`[data-row-${control}]`) ?? []);

/** The modal holding the container, or the container when there is none. */
function holderOf(container: HTMLElement): Node {
  for (let node: Node | null = container; node; node = node.parentNode) {
    if ((node as Element).getAttribute?.("aria-modal") === "true") return node;
  }
  return container;
}

export function useRowHandoff({
  containerRef,
  groups,
  onUndo,
  onReassign,
}: {
  containerRef: RefObject<HTMLElement | null>;
  groups: RosterGroup[];
  onUndo: (playerId: string, name: string) => void;
  onReassign: (entry: RosterEntry, currentSlot: number | null) => void;
}) {
  const handoff = useRef<Handoff | null>(null);
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  const remember = useCallback(
    (playerId: string, control: RowControl) => {
      handoff.current = {
        playerId,
        control,
        group: groupOf(groupsRef.current, playerId),
        index: rowButtons(containerRef.current, control).findIndex(
          (button) => button.getAttribute(`data-row-${control}`) === playerId,
        ),
        followed: false,
      };
    },
    [containerRef],
  );

  const handleUndo = useCallback(
    (playerId: string, name: string) => {
      remember(playerId, "undo");
      onUndo(playerId, name);
    },
    [onUndo, remember],
  );

  const handleReassign = useCallback(
    (entry: RosterEntry, currentSlot: number | null) => {
      remember(entry.playerId, "move");
      onReassign(entry, currentSlot);
    },
    [onReassign, remember],
  );

  const forget = useCallback(() => {
    handoff.current = null;
  }, []);

  useLayoutEffect(() => {
    const intent = handoff.current;
    if (!intent) return;
    // A move waits on its dialog, so nothing happens until the row has changed.
    const group = groupOf(groups, intent.playerId);
    if (group === intent.group) return;
    handoff.current = null;
    const container = containerRef.current;
    if (!container) return;
    // The second time, only rescue focus that was lost with the row.
    const active = document.activeElement;
    if (intent.followed && active !== document.body && holderOf(container).contains(active)) {
      return;
    }
    const buttons = rowButtons(container, intent.control);
    const same = buttons.find(
      (button) => button.getAttribute(`data-row-${intent.control}`) === intent.playerId,
    );
    if (same) handoff.current = { ...intent, group, followed: true };
    const next = same ?? buttons[Math.min(intent.index, buttons.length - 1)];
    (next ?? container).focus();
  }, [containerRef, groups]);

  return { handleUndo, handleReassign, forget };
}
