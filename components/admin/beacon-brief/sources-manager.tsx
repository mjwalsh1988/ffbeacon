"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  createSource,
  deleteSource,
  toggleSource,
  updateSource,
} from "@/app/admin/beacon-brief/actions";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST_CHECK, LOST_CREATE, LOST_SAVE } from "@/lib/lost-connection";

export interface SourceView {
  id: string;
  admin_label: string;
  source_type: string;
  handle: string;
  is_active: boolean;
  last_poll_status: string | null;
  last_polled_at: string | null;
  last_poll_error: string | null;
}

const inputClass =
  "ss-field w-full";
const btnClass =
  "ss-btn ss-btn-outline ss-btn-sm";

export function SourcesManager({ sources }: { sources: SourceView[] }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ msg: string; error: boolean } | null>(
    null,
  );
  // The Delete or Deactivate button that was pressed. It is disabled while the
  // action runs, which drops focus in a browser, so focus is put back when it
  // finishes.
  const pressedButton = useRef<HTMLButtonElement | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const button = pressedButton.current;
    if (pending || !button) return;
    pressedButton.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && active !== button) return;
    // A deleted source takes its button with it. The detached row keeps its
    // own children, so ask whether the page still holds the button.
    if (document.body.contains(button)) button.focus();
    else listHeading.current?.focus();
  }, [pending]);
  const [label, setLabel] = useState("");
  const [handle, setHandle] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editHandle, setEditHandle] = useState("");

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
    lost: typeof LOST_CHECK = LOST_CHECK,
  ) =>
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(fn, lost);
      setStatus(
        res.ok
          ? { msg: okMsg, error: false }
          : { msg: `Failed: ${res.error}`, error: true },
      );
    });

  return (
    <div className="space-y-6">
      <p
        role="status"
        aria-live="polite"
        className="min-h-[1.25rem] text-sm text-ink-muted"
      >
        {status && !status.error ? status.msg : ""}
      </p>
      <p
        role="alert"
        aria-live="assertive"
        className="text-sm text-signal-danger"
      >
        {status && status.error ? status.msg : ""}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const res = await createSource(label, "x", handle);
            if (res.ok) {
              setLabel("");
              setHandle("");
            }
            return res;
          }, "Source added.", LOST_CREATE);
        }}
      >
        <h2 className="text-base font-semibold text-ink">Add a source</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">
              Internal label
            </span>
            <input
              className={inputClass}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Source type</span>
            <select
              className={`${inputClass} disabled:opacity-60`}
              defaultValue="x"
              aria-label="Source type (only X is supported today)"
              disabled
            >
              <option value="x">X (Twitter)</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">
              X handle (without @)
            </span>
            <input
              className={inputClass}
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              required
            />
          </label>
        </div>
        <button type="submit" disabled={pending} className={`mt-3 ${btnClass}`}>
          {pending ? "Saving..." : "Add source"}
        </button>
      </form>

      <section aria-labelledby="src-list">
        <h2
          id="src-list"
          ref={listHeading}
          tabIndex={-1}
          className="text-base font-semibold text-ink"
        >
          Sources
        </h2>
        {sources.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No sources yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {sources.map((s) => (
              <li
                key={s.id}
                className="border-t border-line-soft pt-4"
              >
                {editId === s.id ? (
                  <div className="space-y-3">
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium text-ink">
                        Internal label
                      </span>
                      <input
                        className={inputClass}
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium text-ink">
                        X handle (without @)
                      </span>
                      <input
                        className={inputClass}
                        value={editHandle}
                        onChange={(e) => setEditHandle(e.target.value)}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        className={btnClass}
                        onClick={() =>
                          run(async () => {
                            const res = await updateSource(
                              s.id,
                              editLabel,
                              editHandle,
                            );
                            if (res.ok) setEditId(null);
                            return res;
                          }, "Source updated.", LOST_SAVE)
                        }
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className={btnClass}
                        onClick={() => setEditId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-ink">
                        {s.admin_label}{" "}
                        <span className="ml-2 text-xs text-ink-muted">
                          {s.is_active ? "Active" : "Inactive"}
                        </span>
                      </p>
                      <p className="mt-1 text-sm text-ink-muted">
                        {s.source_type.toUpperCase()} @{s.handle}
                      </p>
                      <p className="mt-1 text-xs text-ink-subtle">
                        Last poll:{" "}
                        {s.last_polled_at ? (
                          <span
                            className={
                              s.last_poll_status === "error"
                                ? "text-signal-danger"
                                : "text-ink-muted"
                            }
                          >
                            {s.last_poll_status ?? "unknown"} at{" "}
                            {formatEastern(s.last_polled_at)}
                            {s.last_poll_error ? ` (${s.last_poll_error})` : ""}
                          </span>
                        ) : (
                          "never"
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={btnClass}
                        onClick={() => {
                          setEditId(s.id);
                          setEditLabel(s.admin_label);
                          setEditHandle(s.handle);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        className={btnClass}
                        aria-pressed={s.is_active}
                        onClick={(e) => {
                          pressedButton.current = e.currentTarget;
                          run(
                            () => toggleSource(s.id, !s.is_active),
                            s.is_active ? "Deactivated." : "Activated.",
                          );
                        }}
                      >
                        {s.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        className={`${btnClass} hover:border-signal-danger`}
                        onClick={(e) => {
                          if (
                            confirm(
                              `Delete source "${s.admin_label}"? This removes the source and its stored post history. A source that produced Relays cannot be deleted; deactivate it instead.`,
                            )
                          ) {
                            pressedButton.current = e.currentTarget;
                            run(() => deleteSource(s.id), "Source deleted.");
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
