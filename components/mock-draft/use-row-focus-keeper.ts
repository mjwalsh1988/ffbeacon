"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useCardClosedCount } from "./card-host";

const MODAL = '[aria-modal="true"]';

/** A modal dialog the list is not part of. */
function isOutsideModal(node: Element, container: Node | null): boolean {
  return (
    node.getAttribute?.("aria-modal") === "true" && !node.contains(container)
  );
}

/**
 * Keeps focus in a list when someone else takes the row that has it (design spec
 * 0.8). Each focusable control in a row carries data-row-id and
 * data-row-control. Focus moves to the same control in the row now at that
 * place, else the last row, else the fallback. Draft is the exception: focus
 * goes to that row's name, so an Enter already on its way cannot draft the next
 * player. A row that goes while a dialog
 * is open over the list is dealt with once the dialog has closed.
 */
export function useRowFocusKeeper({
  containerRef,
  ids,
  fallbackRef,
  isOwnRemoval,
  onRowGone,
  landOn,
}: {
  containerRef: RefObject<HTMLElement | null>;
  /** Row ids in shown order. */
  ids: readonly string[];
  fallbackRef: RefObject<HTMLElement | null>;
  /** True for a row the member removed by their own press. It is left alone. */
  isOwnRemoval?: (id: string) => boolean;
  /** Focus was moved because this row went. */
  onRowGone?: (id: string) => void;
  /**
   * Land on this control whichever one had focus, else the fallback. For a list
   * where a second press must not act on the row that replaced the first.
   */
  landOn?: string;
}): { ignore: (id: string) => void } {
  const last = useRef<{
    id: string;
    control: string;
    index: number;
    lost: boolean;
  } | null>(null);
  const closed = useCardClosedCount();
  const ignored = useRef(new Set<string>());
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    const onFocusIn = (event: Event) => {
      const target = event.target as HTMLElement;
      // Focus inside a dialog keeps the held row, to come back to when it closes.
      for (let node: Node | null = target; node; node = node.parentNode) {
        if (isOutsideModal(node as Element, containerRef.current)) return;
      }
      const id = target.getAttribute?.("data-row-id");
      const control = target.getAttribute?.("data-row-control");
      last.current =
        id && control && containerRef.current?.contains(target)
          ? { id, control, index: idsRef.current.indexOf(id), lost: false }
          : null;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [containerRef]);

  const key = ids.join("|");
  // An effect, not a layout effect: a closing dialog gives focus back first.
  useEffect(() => {
    const held = last.current;
    if (!held) return;
    const at = idsRef.current.indexOf(held.id);
    if (at !== -1) {
      held.index = at;
      held.lost = false;
      return;
    }
    if (!held.lost) {
      if (ignored.current.delete(held.id) || isOwnRemoval?.(held.id)) {
        last.current = null;
        return;
      }
      held.lost = true;
    }
    const container = containerRef.current;
    const dialogs = Array.from(document.querySelectorAll(MODAL));
    if (dialogs.some((dialog) => isOutsideModal(dialog, container))) return;
    last.current = null;
    for (let node: Node | null = container; node; node = node.parentNode) {
      if ((node as Element).hasAttribute?.("hidden")) return;
    }
    const focused = document.activeElement;
    if (
      focused &&
      focused !== document.body &&
      focused.getAttribute("role") !== "dialog"
    )
      return;

    const next =
      idsRef.current[Math.min(held.index, idsRef.current.length - 1)];
    const only = landOn ?? (held.control === "draft" ? "name" : undefined);
    const same = container?.querySelector<HTMLElement>(
      `[data-row-id="${next}"][data-row-control="${only ?? held.control}"]`,
    );
    const target = !next
      ? null
      : (same ??
        (only
          ? null
          : container?.querySelector<HTMLElement>(`[data-row-id="${next}"]`)));
    (target ?? fallbackRef.current)?.focus();
    onRowGone?.(held.id);
    // Runs when the shown rows change or a card closes, not for new callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, closed]);

  const ignore = useCallback((id: string) => {
    ignored.current.add(id);
  }, []);
  return { ignore };
}
