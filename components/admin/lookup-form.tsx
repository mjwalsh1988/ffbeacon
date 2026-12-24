"use client";

/**
 * An admin search that may hold a customer's email address. The text goes to a
 * server action and never into an address, so no email is in a log, the browser
 * history or analytics. The action answers with the page to open, or a sentence.
 */

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { ADMIN_FIELD, ADMIN_LABEL, ADMIN_PRIMARY } from "./order-action";

export type LookupResult = { href: string } | { error: string };

export function LookupForm({
  name,
  label,
  hint,
  button,
  type = "search",
  clearHref,
  action,
}: {
  /** What the search is called in a list of landmarks. */
  name: string;
  label: string;
  hint?: string;
  button: string;
  type?: "search" | "email";
  /** Set while results are showing: the page without them. */
  clearHref?: string;
  action: (text: string) => Promise<LookupResult>;
}) {
  const id = useId();
  const router = useRouter();
  const [text, setText] = useState("");
  /** A new object each time, so the same answer twice is still read twice. */
  const [answer, setAnswer] = useState<{ error: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const answerRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (answer) answerRef.current?.focus();
  }, [answer]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await action(text);
        if ("error" in result) return setAnswer(result);
        setAnswer(null);
        router.push(result.href as Route);
      } catch {
        setAnswer({ error: "The search did not finish. Try again." });
      }
    });
  };

  return (
    // method="post" keeps the text out of the address before the script loads.
    <form method="post" onSubmit={submit} role="search" aria-label={name} className="max-w-xl">
      <label htmlFor={id} className={ADMIN_LABEL}>
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-xs text-ink-muted">
          {hint}
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id={id}
          type={type}
          required
          maxLength={254}
          autoComplete="off"
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${ADMIN_FIELD} min-h-11 min-w-0 flex-1`}
        />
        <button type="submit" aria-disabled={pending} className={ADMIN_PRIMARY}>
          {button}
        </button>
        {clearHref && (
          <Link
            href={clearHref as Route}
            onClick={() => setText("")}
            className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-ink-muted underline underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Clear
          </Link>
        )}
      </div>
      <p role="status" className="sr-only">
        {pending ? "Working on it." : ""}
      </p>
      {/* Takes focus, so it is no live region. */}
      <p
        ref={answerRef}
        tabIndex={-1}
        className={answer ? "mt-3 text-sm font-medium text-signal-danger" : "sr-only"}
      >
        {answer?.error}
      </p>
    </form>
  );
}
