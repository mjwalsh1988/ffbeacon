"use client";

/**
 * The reader's own switch for Google Analytics, in the footer of every page.
 *
 * A native checkbox, so its name, its state and its keyboard use come from the
 * browser. The result of a change is announced by the status line under it,
 * which is empty until the reader changes something.
 */

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import {
  analyticsOnNow,
  setAnalyticsChoice,
  subscribeToAnalyticsChoice,
} from "@/lib/analytics-consent";

export function AnalyticsControl({ initialOn }: { initialOn: boolean }) {
  const id = useId();
  const on = useSyncExternalStore(subscribeToAnalyticsChoice, analyticsOnNow, () => initialOn);
  const [status, setStatus] = useState("");

  const change = (wanted: boolean) => {
    const { on: now, saved } = setAnalyticsChoice(wanted);
    if (now !== wanted) {
      setStatus("Your browser did not save that choice. Check that it allows cookies.");
      return;
    }
    if (!now && !saved) {
      setStatus(
        "Google Analytics is off until you close or reload this page. Your browser did not save that choice. Check that it allows cookies.",
      );
      return;
    }
    setStatus(
      now
        ? "Google Analytics is on."
        : "Google Analytics is off. Its cookies are removed from this browser.",
    );
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12 max-w-[65ch] border-t border-line pt-6">
      <h2 id={`${id}-heading`} className="ss-label font-semibold text-accent">
        Analytics choices
      </h2>
      <label
        htmlFor={id}
        className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-bold text-ink"
      >
        <input
          id={id}
          type="checkbox"
          checked={on}
          onChange={(event) => change(event.target.checked)}
          aria-describedby={`${id}-help`}
          className="h-5 w-5 shrink-0 accent-violet"
        />
        Allow Google Analytics
      </label>
      <p id={`${id}-help`} className="text-sm text-ink-muted">
        It counts visits and page views, and it sets cookies. Your choice is saved in this browser.
      </p>
      <p>
        <Link
          href="/privacy#analytics"
          className="inline-flex min-h-11 items-center text-sm text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          What Google Analytics records
        </Link>
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-ink">
        {status}
      </p>
    </section>
  );
}
