"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { isTopDialog, lockPageScroll } from "@/lib/dialog-layer";

/**
 * What the focus trap counts as tabbable. Form fields are in the list because
 * leaving them out is a trap-escape bug waiting for the first sheet that holds
 * an input, not because any sheet holds one today.
 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tailwind's default screens, which this project does not override. */
const SCREEN_WIDTHS: Record<string, number> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536,
};

/** The media query under which a `<screen>:hidden` gate hides the sheet. */
function hiddenQuery(hideAboveClass: string): string | null {
  const width = SCREEN_WIDTHS[hideAboveClass.split(":")[0] ?? ""];
  return width ? `(min-width: ${width}px)` : null;
}

/**
 * Focus the first control near `from` that takes it. A control hidden at this
 * width refuses focus, so trying is the test.
 */
function focusNearest(from: HTMLElement) {
  const up = (node: Node) => node.parentNode as HTMLElement | null;
  for (let el = up(from); el && el !== document.body; el = up(el)) {
    for (const candidate of el.querySelectorAll<HTMLElement>(FOCUSABLE)) {
      candidate.focus();
      if (document.activeElement === candidate) return;
    }
  }
}

/**
 * Mobile-first bottom-sheet modal. Slides up from the viewport bottom, dims
 * the page behind, traps focus, closes on Esc or backdrop tap. Designed to
 * match the Signal Sheet: a ground-colored sheet with a flat ink drag handle
 * on top.
 *
 * A close button in the top-right corner comes as standard. Escape and a
 * backdrop tap both close the sheet too, but neither is visible, and a drag
 * handle is a hint rather than a control. Callers that draw their own close
 * button inside a header of their own pass `showClose={false}` so there is
 * exactly one.
 *
 * Render-time gated to a breakpoint so it never appears on desktop layouts,
 * desktop callers should provide a parallel UI (table cell, hover popover,
 * etc.) for the same content. The gate defaults to `md:hidden`; pass
 * `hideAboveClass` when the parallel desktop UI appears at a different width.
 * A sheet left open past that width (a phone turned sideways) closes itself, so
 * the scroll lock and focus trap never stay on something invisible.
 *
 * The focus effect reads `onClose` through a ref and never keys on it, as in
 * SlideUpDialog. Callers pass inline handlers, and keying on one would
 * move focus to the opener and back on every parent re-render. A caller that
 * removes the focused control from the sheet has to place focus itself.
 *
 * Usage:
 *   <BottomSheet open={open} onClose={...} label="Player details">
 *     ...content...
 *   </BottomSheet>
 */
export function BottomSheet({
  open,
  onClose,
  label,
  labelledBy,
  hideAboveClass = "md:hidden",
  showClose = true,
  closeLabel = "Close",
  title,
  titleRef,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the dialog (passed via aria-labelledby on the
   * sheet, applied to an sr-only span). Ignored when `labelledBy` is given. */
  label: string;
  /**
   * Id of a heading already inside `children` to name the dialog with. Prefer
   * this whenever the sheet has a visible title: without it the same words are
   * announced twice, once from the hidden name span and again from the heading.
   */
  labelledBy?: string;
  /**
   * Tailwind class that hides the sheet at and above the width where the
   * caller's parallel desktop UI takes over, e.g. "xl:hidden" for a layout
   * whose side rail only appears at xl.
   */
  hideAboveClass?: string;
  /**
   * Set false only when `children` already renders its own close button. The
   * default is on, so a sheet that forgets to draw one still has a way out
   * that is visible on the screen.
   */
  showClose?: boolean;
  /** Accessible name for the built-in close button. */
  closeLabel?: string;
  /**
   * Draws the sheet's h2 in the strip beside the close button and names the dialog with
   * it, so the strip is not empty. `labelledBy` is not needed with it.
   */
  title?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const labelId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Safari on iPhone does not focus a button on tap, so the opener reads as
  // body there. The last control tapped stands in for it.
  const lastTappedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) return;
    const onTap = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      lastTappedRef.current = target.closest?.<HTMLElement>("button, a[href]") ?? target;
    };
    document.addEventListener("click", onTap, true);
    return () => document.removeEventListener("click", onTap, true);
  }, [open]);

  useEffect(() => {
    const query = hiddenQuery(hideAboveClass);
    if (!open || !query || !window.matchMedia) return;
    const wide = window.matchMedia(query);
    const onWidth = () => {
      if (wide.matches) onCloseRef.current();
    };
    wide.addEventListener("change", onWidth);
    return () => wide.removeEventListener("change", onWidth);
  }, [open, hideAboveClass]);

  useEffect(() => {
    if (!open) return;
    setMounted(true);
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Defer focus until after the panel has mounted; otherwise the focus
    // jump happens before the sheet is visible and screen readers get a
    // stale tree.
    const focusTimer = window.setTimeout(() => {
      const focusables = sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      focusables?.[0]?.focus();
    }, 60);

    const onKey = (event: KeyboardEvent) => {
      // A dialog opened over the sheet is the top layer and takes its own keys.
      if (!isTopDialog(sheetRef.current?.parentNode ?? null)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab" && sheetRef.current) {
        const focusables = sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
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
    const unlock = lockPageScroll();
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      unlock();
      // Only if it is still in the document. When a breakpoint change unmounts
      // the sheet and its trigger together, focusing the removed node silently
      // dumps focus on <body> and the reader loses their place entirely.
      if (previouslyFocused?.isConnected) previouslyFocused.focus?.();
      // Closed by a wider screen: the trigger is often hidden there too.
      const query = hiddenQuery(hideAboveClass);
      if (!query || !window.matchMedia?.(query).matches) return;
      const opener =
        previouslyFocused && previouslyFocused !== document.body
          ? previouslyFocused
          : lastTappedRef.current;
      if (!opener || !document.body.contains(opener) || document.activeElement === opener) return;
      opener.focus?.();
      if (document.activeElement !== opener) focusNearest(opener);
    };
  }, [open, hideAboveClass]);

  if (!mounted || !open) return null;

  const portal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy ?? labelId}
      className={`fixed inset-0 z-50 flex items-end justify-center ${hideAboveClass}`}
    >
      {!labelledBy && !title && (
        <span id={labelId} className="sr-only">
          {label}
        </span>
      )}
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className={`absolute inset-0 bg-ground/80 transition-opacity duration-200 motion-reduce:transition-none ${
          entered ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={sheetRef}
        className={`relative flex max-h-[85vh] w-full max-w-2xl flex-col border border-line bg-ground text-ink transition-transform duration-300 ease-out motion-reduce:transition-none ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
        style={{
          paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
        }}
      >
        {/* Top bar: drag handle centered, close button on the right. The
            spacer on the left is what keeps the handle centered against the
            button's width without absolute positioning. */}
        <div
          className={`flex shrink-0 items-center pt-2 ${showClose ? "gap-2 px-2 pb-2" : "justify-center"}`}
        >
          {title ? (
            <h2
              id={labelId}
              ref={titleRef}
              tabIndex={-1}
              className="ss-display mr-auto min-w-0 break-words pl-2 text-[32px] text-ink"
            >
              {title}
            </h2>
          ) : (
            <>
              {showClose && <span aria-hidden="true" className="h-11 w-11 shrink-0" />}
              <span
                aria-hidden="true"
                className={`h-1.5 w-12 bg-ink ${showClose ? "mx-auto" : ""}`}
              />
            </>
          )}
          {showClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line text-ink hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
        {/* Scroll the content if it outgrows the sheet so nothing is clipped
            below the viewport. The drag handle above stays pinned. */}
        <div className="ss-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </div>
  );

  return createPortal(portal, document.body);
}
