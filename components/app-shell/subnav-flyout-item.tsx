"use client";

/**
 * One row of the section sub menu that has pages of its own (a league job and
 * its sections): the row's link, a button, and a panel that pops out to the
 * right of the row on a wide screen.
 *
 * The panel opens on hover and from the button, so it never depends on a
 * pointer. It stays open while the pointer is on the row or the panel, and
 * closes on Escape, on a press outside, when focus leaves, and when the page
 * scrolls with no focus inside it (WCAG 1.4.13). It is position: fixed, placed from the row's own box,
 * because the sidebar scrolls and would clip it.
 *
 * Below lg the sub menu is a row across the top of the window and the button
 * and the panel are not displayed (app/globals.css): the same pages are in the
 * section row on the page and in the phone menu.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ChevronRight } from "lucide-react";
import type { NavNode } from "@/lib/nav-types";
import { NavLabel } from "./nav-mark";

export function SubnavFlyoutItem({
  linkId,
  node,
  pathname,
  current,
  currentRowId,
  open,
  onOpen,
  onClose,
}: {
  /** The id of the row's own link. Same-path links end in it, so focus lands
   *  on the row after the page loads. */
  linkId: string;
  /** The row. It has an href and at least one child. */
  node: NavNode & { href: Route };
  pathname: string;
  current: "page" | "location" | "true" | undefined;
  /** The id of the child that is the page being shown, when one is. */
  currentRowId: string | null;
  /** One panel is open at a time, so the sub menu holds which. */
  open: boolean;
  onOpen: () => void;
  /** Closes this panel, and does nothing when another one is open. */
  onClose: () => void;
}) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | null>(null);
  // When a hover last opened the panel, so the press that follows it on a
  // mouse does not close what the pointer just opened.
  const hoverOpenedAt = useRef(0);
  const panelId = `${linkId}-pages`;

  const cancelTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => cancelTimer, [cancelTimer]);

  const focusInside = (element: HTMLElement | null) =>
    element !== null && element.contains(document.activeElement);

  // Only a mouse hovers. A short wait before opening, so a pointer crossing
  // this row on its way to another row's panel does not open this one.
  const onPointerEnter = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    cancelTimer();
    if (open) return;
    timer.current = window.setTimeout(() => {
      hoverOpenedAt.current = Date.now();
      onOpen();
    }, 120);
  };
  // A short wait before closing, so a pointer that slips off for a moment
  // does not close it. Never closed under keyboard focus.
  const onPointerLeave = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    cancelTimer();
    timer.current = window.setTimeout(() => {
      if (!focusInside(panelRef.current)) onClose();
    }, 180);
  };

  // Beside the row, moved up when it would run off the bottom.
  const placePanel = useCallback(() => {
    const item = itemRef.current;
    const panel = panelRef.current;
    if (!item || !panel) return;
    const box = item.getBoundingClientRect();
    const top = Math.max(8, Math.min(box.top, window.innerHeight - panel.offsetHeight - 8));
    setPlace({ left: box.right, top });
  }, []);

  useEffect(() => {
    if (open) placePanel();
    else setPlace(null);
  }, [open, placePanel]);

  useEffect(() => {
    if (!open) return;
    // The row moves when anything scrolls. With focus inside, the panel
    // follows the row; otherwise it closes.
    const onMove = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      if (focusInside(itemRef.current)) placePanel();
      else onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const inPanel = focusInside(panelRef.current);
      onClose();
      if (inPanel) buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !itemRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onMove, { capture: true, passive: true });
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onMove, { capture: true });
      window.removeEventListener("resize", onMove);
    };
  }, [open, onClose, placePanel]);

  // A link to this same path that changes only the query has to be a plain
  // anchor: a next/link for that fetched the new page and did not show it.
  const samePath = (href: string) => href.split(/[?#]/)[0] === pathname;
  const withFocus = (href: string) => (href.includes("#") ? href : `${href}#${linkId}`);
  const rows = (node.children ?? []).filter((row) => row.href);

  return (
    <li
      ref={itemRef}
      className="ss-subnav-has-more"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
    >
      {samePath(node.href) ? (
        <a id={linkId} href={withFocus(node.href)} aria-current={current} className="ss-subnav-link">
          <NavLabel label={node.label} mark={node.mark} />
        </a>
      ) : (
        <Link id={linkId} href={node.href} aria-current={current} className="ss-subnav-link">
          <NavLabel label={node.label} mark={node.mark} />
        </Link>
      )}
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          cancelTimer();
          if (!open) onOpen();
          else if (Date.now() - hoverOpenedAt.current > 600) onClose();
        }}
        className="ss-subnav-more text-ink-muted hover:bg-wash hover:text-ink aria-expanded:bg-wash aria-expanded:text-ink"
      >
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only">Pages in {node.label}</span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        role="group"
        aria-label={`Pages in ${node.label}`}
        data-open={open}
        className="ss-subnav-flyout border-2 border-line bg-ground"
        style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
      >
        <p className="ss-subnav-group">{node.label}</p>
        <ul>
          {rows.map((row) => {
            const href = row.href as string;
            const rowCurrent = row.id === currentRowId ? ("page" as const) : undefined;
            const inner = (
              <span className="min-w-0">
                <span className="block">{row.label}</span>
                <span className="block text-xs font-normal text-ink-muted">{row.hint}</span>
              </span>
            );
            return (
              <li key={row.id}>
                {samePath(href) ? (
                  <a
                    href={withFocus(href)}
                    aria-current={rowCurrent}
                    onClick={onClose}
                    className="ss-subnav-link"
                  >
                    {inner}
                  </a>
                ) : (
                  <Link
                    href={href as Route}
                    aria-current={rowCurrent}
                    onClick={onClose}
                    className="ss-subnav-link"
                  >
                    {inner}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}
