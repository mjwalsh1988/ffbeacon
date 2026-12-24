"use client";

/**
 * The shared shape of an admin control on the order page: run an action in a
 * transition, refresh, and say what happened. Every panel uses it, so a failure
 * always reads the same way.
 *
 * What a screen reader hears: "Working on it." the moment a button is pressed (the
 * button's own text changing while it is disabled is not read), then the result.
 * On a page with an order-heading h1 (an order, a member) focus goes to the
 * result, so its whole text is heard and nothing speaks over it. When the refresh
 * takes that panel away, focus goes on to the h1 and is not lost. A page without
 * that heading is a list the owner is working down, so its result is announced and
 * focus stays. After a failure the alert itself takes focus. The live regions are
 * persistent and separate, because some readers only announce an alert inserted
 * into an element that already had the role.
 *
 * An action whose answer never arrives (a lost connection, a timeout) may or may
 * not have been done. That is said in the alert, and the page and what was typed
 * stay as they are.
 */

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import type { ActionResult } from "@/app/admin/orders/actions";

export const ADMIN_BUTTON =
  "ss-btn ss-btn-outline ss-btn-sm";

export const ADMIN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center bg-violet px-4 py-2 text-sm font-bold text-on-violet transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60";

export const ADMIN_DANGER =
  "ss-btn ss-btn-flare ss-btn-sm";

export const ADMIN_FIELD =
  "ss-field mt-1 w-full";

export const ADMIN_LABEL = "block text-xs font-semibold text-ink-subtle";

/** The h1 of the admin order and member pages. */
export const ORDER_HEADING_ID = "order-heading";

export const WORKING = "Working on it.";
export const OUTCOME_UNKNOWN =
  "The answer did not arrive, so the change may or may not have been made. Reload the page to check before you try again.";
const focusHeading = () => document.getElementById(ORDER_HEADING_ID)?.focus();

export function useOrderAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);

  const run = (work: () => Promise<ActionResult>, onDone?: () => void) => {
    setFailed(false);
    setStatus(WORKING);
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await work();
      } catch (err) {
        // A redirect or a not found from the server is Next's to handle.
        unstable_rethrow(err);
        result = { ok: false, error: OUTCOME_UNKNOWN };
      }
      if (result.ok) {
        setStatus(result.message ?? "Done.");
        onDone?.();
        router.refresh();
        // The panel closed with its result, so nothing in it could take focus.
        requestAnimationFrame(() => {
          if (!document.activeElement || document.activeElement === document.body) focusHeading();
        });
      } else {
        setFailed(true);
        setStatus(result.error);
      }
    });
  };

  return { run, pending, status, failed };
}

export function ActionStatus({
  status,
  failed,
  busy = false,
}: {
  status: string;
  failed: boolean;
  /** Set while `status` is progress and not yet a result. */
  busy?: boolean;
}) {
  const alertRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const [hasHeading, setHasHeading] = useState(false);
  useEffect(() => setHasHeading(document.getElementById(ORDER_HEADING_ID) !== null), []);

  const result = hasHeading && !failed && !busy && status !== WORKING ? status : "";
  useEffect(() => {
    if (failed && status) alertRef.current?.focus();
  }, [failed, status]);
  useLayoutEffect(() => {
    if (!result) return;
    const shown = resultRef.current;
    shown?.focus();
    return () => {
      // Unmounting takes focus with it; a new status keeps the element in place.
      if (shown && document.activeElement === shown) focusHeading();
    };
  }, [result]);

  return (
    <>
      <p role="status" className={result ? "sr-only" : "min-h-5 text-sm text-ink-muted"}>
        {failed || result ? "" : status}
      </p>
      {/* Takes focus, so it is no live region. */}
      <p
        ref={resultRef}
        tabIndex={-1}
        className={
          result
            ? "text-sm font-medium text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            : "sr-only"
        }
      >
        {result}
      </p>
      <p
        ref={alertRef}
        role="alert"
        tabIndex={-1}
        className={`text-sm font-medium text-signal-danger focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
          failed && status ? "" : "sr-only"
        }`}
      >
        {failed ? status : ""}
      </p>
    </>
  );
}
