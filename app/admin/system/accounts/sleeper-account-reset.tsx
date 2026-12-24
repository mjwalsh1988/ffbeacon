"use client";

/**
 * Find an account by email or by its saved Sleeper username, then give it its
 * change back or clear the saved Sleeper account. Both ask first.
 *
 * One status region says every result. Each account is a heading, so a screen
 * reader can step between them, and each button names the account it acts on.
 */

import { useId, useRef, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { SleeperAccountEntry } from "@/lib/sleeper-handle/admin-accounts";
import { findSleeperAccountsAction, resetSleeperAccountAction } from "./sleeper-actions";

const nameOf = (entry: SleeperAccountEntry) => entry.email ?? `account ${entry.userId}`;

export function SleeperAccountReset() {
  const id = useId();
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<SleeperAccountEntry[]>([]);
  const [status, setStatus] = useState<{ text: string; failed: boolean }>({ text: "", failed: false });
  const [asking, setAsking] = useState<{ entry: SleeperAccountEntry; clear: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const headings = useRef(new Map<string, HTMLHeadingElement>());

  const say = (message: string) => setStatus({ text: message, failed: false });
  const fail = (message: string) => setStatus({ text: message, failed: true });

  function search(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    say("");
    startTransition(async () => {
      try {
        const result = await findSleeperAccountsAction(text);
        if (!result.ok) return fail(result.error);
        setEntries(result.entries);
        const count = result.entries.length;
        say(
          result.more
            ? `More than ${count} accounts match. The first ${count} are shown. Type more of the email address to narrow it.`
            : count === 0
              ? "No account found."
              : `${count} ${count === 1 ? "account" : "accounts"} found.`,
        );
      } catch {
        fail("The search did not finish. Try again.");
      }
    });
  }

  function reset({ entry, clear }: { entry: SleeperAccountEntry; clear: boolean }) {
    setAsking(null);
    say("");
    startTransition(async () => {
      try {
        const result = await resetSleeperAccountAction({ userId: entry.userId, clear });
        if (!result.ok) return fail(result.error);
        // The button that was pressed goes with the old state, so focus moves
        // to the account's own heading before it does.
        headings.current.get(entry.userId)?.focus();
        const next = result.entry;
        if (next) setEntries((all) => all.map((e) => (e.userId === next.userId ? next : e)));
        say(
          clear
            ? `The saved Sleeper account was cleared for ${nameOf(entry)}. Their next save is a first save.`
            : `${nameOf(entry)} can change their Sleeper account now.`,
        );
      } catch {
        fail("The reset did not finish. Search again to see where it stands.");
      }
    });
  }

  return (
    <div>
      {/* method="post" keeps an email out of the address before the script loads. */}
      <form method="post" onSubmit={search} role="search" aria-label="Saved Sleeper accounts" className="max-w-xl">
        <label htmlFor={`${id}-text`} className="ss-field-label">
          Email address or Sleeper username
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${id}-text`}
            type="search"
            required
            maxLength={254}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="ss-field min-w-0 flex-1"
          />
          <button type="submit" aria-disabled={pending || undefined} className="ss-btn">
            Find accounts
          </button>
        </div>
      </form>

      <p
        role="status"
        className={`mt-3 text-sm empty:mt-0 ${status.failed ? "text-signal-danger" : "text-ink"}`}
      >
        {pending ? "Working on it." : status.text}
      </p>

      {entries.length > 0 && (
        <ul role="list" className="mt-4 max-w-3xl space-y-4">
          {entries.map((entry) => (
            <li key={entry.userId} className="border-t border-line-soft pt-4">
              <h3
                ref={(node) => {
                  if (node) headings.current.set(entry.userId, node);
                  else headings.current.delete(entry.userId);
                }}
                tabIndex={-1}
                className="break-all text-base font-semibold text-ink"
              >
                {nameOf(entry)}
              </h3>
              <p className="mt-1 text-sm text-ink">
                {entry.username ? `Saved Sleeper account: @${entry.username}.` : "No Sleeper account is saved."}{" "}
                {entry.limit} {entry.lastReset}
              </p>
              {entry.resettable && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {entry.locked && (
                    <button
                      type="button"
                      aria-disabled={pending || undefined}
                      onClick={() => !pending && setAsking({ entry, clear: false })}
                      className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
                    >
                      Give the change back<span className="sr-only"> for {nameOf(entry)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-disabled={pending || undefined}
                    onClick={() => !pending && setAsking({ entry, clear: true })}
                    className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
                  >
                    Clear and start over<span className="sr-only"> for {nameOf(entry)}</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {asking && (
        <ConfirmDialog
          title={asking.clear ? "Clear this saved Sleeper account?" : "Give this change back?"}
          description={
            asking.clear
              ? `${nameOf(asking.entry)} will have no Sleeper account saved, and any Beacon Plus benefits stop applying to a team until they save one. Their next save counts as a first save.`
              : `${nameOf(asking.entry)} can change their saved Sleeper account once, starting now. The saved account stays as it is.`
          }
          confirmLabel={asking.clear ? "Clear and start over" : "Give the change back"}
          tone={asking.clear ? "danger" : "default"}
          onConfirm={() => reset(asking)}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}
