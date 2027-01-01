"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/**
 * A small toast stack (design spec 2, plan 13.2).
 *
 * A toast has one control, Dismiss. It leaves after 6 seconds, stays while the
 * pointer is over it or it holds focus, and starts again at 3 seconds after both
 * end. It has no role and no live region: the caller announces the words, so
 * nothing is read twice.
 */

export interface ToastInput {
  id: string;
  /** The plain name used in the Dismiss button. */
  from: string;
  title: ReactNode;
  body: ReactNode;
  /** A picture or initial tile. Hidden from screen readers. */
  media?: ReactNode;
  /** True for room news, which is not a message from anyone. */
  news?: boolean;
}

export interface ToastApi {
  show(toast: ToastInput): void;
  dismiss(id: string): void;
}

export const TOAST_MS = 6000;
export const TOAST_RESUME_MS = 3000;
export const MAX_TOASTS = 3;

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("A ToastProvider is needed above this component.");
  return api;
}

/** The heading of the view on screen, skipping views that are hidden. */
function viewHeading(): HTMLElement | null {
  const headings = Array.from(document.querySelectorAll<HTMLElement>("h2"));
  return (
    headings.find((heading) => {
      for (let node: Element | null = heading; node; node = node.parentElement) {
        if (node.hasAttribute("hidden") || node.getAttribute("aria-modal") === "true") return false;
      }
      return true;
    }) ?? null
  );
}

function ToastItem({
  toast,
  onGone,
  onHold,
}: {
  toast: ToastInput;
  onGone: (id: string) => void;
  onHold: (id: string, holding: boolean) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [entered, setEntered] = useState(false);
  const held = useRef(false);
  const holding = hovered || focused;
  const { id } = toast;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!holding) return;
    onHold(id, true);
    return () => onHold(id, false);
  }, [holding, id, onHold]);

  useEffect(() => {
    if (holding) {
      held.current = true;
      return;
    }
    const timer = window.setTimeout(() => onGone(id), held.current ? TOAST_RESUME_MS : TOAST_MS);
    return () => window.clearTimeout(timer);
    // The toast object changes when the same id is shown again, which restarts
    // the time.
  }, [holding, id, toast, onGone]);

  return (
    <div
      data-toast-id={id}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className={`flex items-center gap-3 border border-line border-l-[10px] border-l-violet bg-wash p-3 text-ink motion-safe:transition-transform ${
        entered ? "translate-y-0" : "motion-safe:translate-y-4"
      }`}
    >
      {toast.media ? (
        <span aria-hidden="true" className="shrink-0">
          {toast.media}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div>{toast.title}</div>
        <div className="line-clamp-2 break-words text-sm">{toast.body}</div>
      </div>
      <button type="button" onClick={() => onGone(id)} className="ss-btn ss-btn-outline ss-btn-sm">
        Dismiss<span className="sr-only"> {toast.news ? `${toast.from} news` : `message from ${toast.from}`}</span>
      </button>
    </div>
  );
}

export function ToastProvider({
  children,
  fallbackFocus = viewHeading,
}: {
  children: ReactNode;
  /** Where focus goes when nothing else can take it: the current view's h2. */
  fallbackFocus?: () => HTMLElement | null;
}) {
  const [toasts, setToasts] = useState<ToastInput[]>([]);
  const [mounted, setMounted] = useState(false);
  const toastsRef = useRef(toasts);
  toastsRef.current = toasts;
  const stackRef = useRef<HTMLElement>(null);
  /** What had focus before the reader moved into the stack. */
  const beforeRef = useRef<HTMLElement | null>(null);
  /** Toasts under the pointer or holding focus. They are never pushed out. */
  const heldRef = useRef(new Set<string>());
  const fallbackRef = useRef(fallbackFocus);
  fallbackRef.current = fallbackFocus;

  useEffect(() => setMounted(true), []);

  const actions = useMemo(() => {
    /** Moves focus off a toast that is about to go, so it never drops to body. */
    function moveFocus(leaving: string) {
      const stack = stackRef.current;
      const items = Array.from(stack?.querySelectorAll<HTMLElement>("[data-toast-id]") ?? []);
      const at = items.findIndex((item) => item.getAttribute("data-toast-id") === leaving);
      if (at < 0 || !items[at].contains(document.activeElement)) return;
      const next = items[at + 1]?.querySelector<HTMLElement>("button");
      if (next) {
        next.focus();
        return;
      }
      const before = beforeRef.current;
      if (before && before !== document.body && document.body.contains(before)) {
        before.focus();
        if (document.activeElement === before) return;
      }
      const heading = fallbackRef.current();
      if (!heading) return;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus();
    }

    function dismiss(id: string) {
      moveFocus(id);
      toastsRef.current = toastsRef.current.filter((t) => t.id !== id);
      if (toastsRef.current.length === 0) beforeRef.current = null;
      setToasts((list) => list.filter((t) => t.id !== id));
    }

    function hold(id: string, holding: boolean) {
      if (holding) heldRef.current.add(id);
      else heldRef.current.delete(id);
    }

    function show(toast: ToastInput) {
      const current = toastsRef.current;
      const next = current.some((t) => t.id === toast.id)
        ? current.map((t) => (t.id === toast.id ? { ...toast } : t))
        : [...current, { ...toast }];
      // The oldest leaves first, but never one the reader is on: focus would jump
      // because of another person's message. One toast at most has focus and one
      // the pointer, so there is always another to take.
      const leaving = next.length > MAX_TOASTS ? next.find((t) => !heldRef.current.has(t.id)) : undefined;
      toastsRef.current = next.filter((t) => t !== leaving);
      setToasts(toastsRef.current);
    }

    return { api: { show, dismiss }, hold };
  }, []);

  return (
    <ToastContext.Provider value={actions.api}>
      {children}
      {mounted && toasts.length > 0
        ? createPortal(
            <section
              ref={stackRef}
              aria-label={
                toasts.every((toast) => toast.news)
                  ? "Draft news"
                  : toasts.some((toast) => toast.news)
                    ? "New messages and draft news"
                    : "New messages"
              }
              onFocus={(event) => {
                const from = event.relatedTarget as HTMLElement | null;
                // Null when the reader came from the page itself, so an older
                // control is not kept as the way back.
                if (!from || !event.currentTarget.contains(from)) beforeRef.current = from;
              }}
              className="fixed right-4 z-30 flex w-[min(440px,calc(100vw-2rem))] flex-col gap-2"
              style={{ bottom: "calc(var(--tab-bar-h, 0px) + var(--md-toast-lift, var(--md-tray-h, 0px)) + 1rem)" }}
            >
              {toasts.map((toast) => (
                <ToastItem key={toast.id} toast={toast} onGone={actions.api.dismiss} onHold={actions.hold} />
              ))}
            </section>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}
