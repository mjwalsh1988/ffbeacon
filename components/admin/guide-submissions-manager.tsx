"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, Check, Mail, Trash2, X } from "lucide-react";
import { mailtoHref } from "@/lib/mailto";
import { useAdminAnnouncer } from "@/components/admin/admin-controls";
import { denySubmission, deleteSubmission } from "@/app/admin/signal-guide/actions";
import { answerOr, LOST } from "@/lib/lost-connection";

export type SubmissionRow = {
  id: string;
  name: string;
  email: string | null;
  question: string;
  page_key: string;
  pageTitle: string;
  createdAtLabel: string;
  /** Not known to be a guide question: private, never published. */
  isMessage: boolean;
  /** Which form sent it was not recorded. */
  formUnknown: boolean;
  /** How and when it was closed, or null while it is waiting. */
  handledLabel: string | null;
};

/** The most rows drawn at once. A search reaches the rest. */
const SHOWN = 200;

/** Rows whose name, email or message holds the typed words, in any case. */
export function searchSubmissions(rows: SubmissionRow[], query: string): SubmissionRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter((r) =>
    [r.name, r.email ?? "", r.question].some((v) => v.toLowerCase().includes(needle)),
  );
}

function kindOf(sub: SubmissionRow): string {
  return sub.isMessage ? "message" : "question";
}

/**
 * Guide questions and contact messages. A waiting guide question can be:
 *   - Accepted: a link into that page's manager (?submission=id) where the admin
 *     writes the answer and publishes it (which marks the submission accepted).
 *   - Denied: removed from the queue. The record is deleted 12 months later
 *     by the cleanup in lib/guide/retention.ts.
 * A waiting contact message is answered by email and marked as handled; it has
 * no way to be published. Any row, waiting or handled, can be:
 *   - Deleted: removed permanently (guarded by an inline confirm).
 * Screen-reader-first: one re-announcing live region narrates every change, and
 * deletes/denies remove the row optimistically with focus management.
 */
export function GuideSubmissionsManager({
  initial,
  emptyText,
  view = "waiting",
}: {
  initial: SubmissionRow[];
  emptyText: string;
  view?: "waiting" | "handled";
}) {
  const [list, setList] = useState<SubmissionRow[]>(initial);
  const { announce, region } = useAdminAnnouncer();
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const yesDeleteRef = useRef<HTMLButtonElement>(null);
  // Held here only: the words are often an email address, kept out of the URL.
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (confirmingDelete) yesDeleteRef.current?.focus();
  }, [confirmingDelete]);

  const onDeny = (sub: SubmissionRow) => {
    const prev = list;
    setList((l) => l.filter((s) => s.id !== sub.id));
    startTransition(async () => {
      const res = await answerOr(() => denySubmission(sub.id), LOST);
      if (res.ok) {
        announce(
          sub.isMessage
            ? `Marked the message from ${sub.name} as handled.`
            : `Denied the question from ${sub.name}.`,
        );
      } else {
        setList(prev);
        announce(
          sub.isMessage
            ? `Could not mark as handled: ${res.error}`
            : `Could not deny: ${res.error}`,
        );
      }
    });
  };

  const onDelete = (sub: SubmissionRow) => {
    const prev = list;
    setList((l) => l.filter((s) => s.id !== sub.id));
    setConfirmingDelete(null);
    startTransition(async () => {
      const res = await answerOr(() => deleteSubmission(sub.id), LOST);
      if (res.ok) {
        announce(`Deleted the ${kindOf(sub)} from ${sub.name}.`);
      } else {
        setList(prev);
        announce(`Could not delete: ${res.error}`);
      }
    });
  };

  const matches = searchSubmissions(list, query);

  return (
    <div>
      {region}
      <div role="search" className="grid gap-1">
        <label htmlFor="submission-search" className="text-sm font-semibold text-ink">
          Search by name, email or words in the message
        </label>
        <input
          id="submission-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="ss-field max-w-md"
        />
      </div>
      <p aria-live="polite" className="mb-4 mt-4 text-sm text-ink-muted">
        {matches.length} {view}
        {query.trim() ? " matching your search" : ""}.
        {matches.length > SHOWN
          ? ` The newest ${SHOWN} are shown. Search to find an older one.`
          : ""}
      </p>
      {matches.length === 0 && (
        <p className="text-sm text-ink-muted">
          {query.trim() ? "Nothing matches that search." : emptyText}
        </p>
      )}
      <ul role="list" className="grid gap-4">
        {matches.slice(0, SHOWN).map((sub) => (
          <li
            key={sub.id}
            className="border-t border-line-soft pt-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{sub.name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                  {sub.email ? (
                    <span className="inline-flex items-center gap-1">
                      <Mail aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
                      <a className="hover:underline" href={mailtoHref(sub.email)}>
                        {sub.email}
                      </a>
                    </span>
                  ) : (
                    <span className="text-ink-muted">No email (no reply expected)</span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
                    {sub.createdAtLabel}
                  </span>
                </p>
              </div>
              <span className="ss-tag shrink-0">
                {sub.formUnknown
                  ? `Sent from ${sub.pageTitle}, form not recorded`
                  : `${sub.isMessage ? "Message from" : "Asked on"} ${sub.pageTitle}`}
              </span>
            </div>

            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-ink">
              {sub.question}
            </p>

            {sub.handledLabel && (
              <p className="mt-2 text-sm text-ink-muted">{sub.handledLabel}</p>
            )}

            {sub.formUnknown && (
              <p className="mt-2 text-sm text-ink">
                This one is not deleted automatically. Delete it when you are done with it.
              </p>
            )}

            {confirmingDelete === sub.id ? (
              <div
                role="group"
                aria-label={`Confirm deleting the ${kindOf(sub)} from ${sub.name}`}
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                <span className="text-sm text-ink-muted">
                  Delete this {kindOf(sub)} permanently? This cannot be undone.
                </span>
                <button
                  ref={yesDeleteRef}
                  type="button"
                  disabled={pending}
                  onClick={() => onDelete(sub)}
                  className="ss-btn ss-btn-flare ss-btn-sm"
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirmingDelete(null)}
                  className="ss-btn ss-btn-outline ss-btn-sm"
                >
                  Keep
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {sub.isMessage && sub.email && (
                  <a
                    href={mailtoHref(sub.email, "Your message to FF Beacon")}
                    aria-label={`Reply by email to ${sub.name}`}
                    className="ss-btn ss-btn-outline ss-btn-sm"
                  >
                    <Mail aria-hidden="true" className="h-4 w-4" />
                    Reply by email
                  </a>
                )}
                {!sub.handledLabel && !sub.isMessage && (
                  <Link
                    href={`/admin/signal-guide/${encodeURIComponent(sub.page_key)}?submission=${sub.id}`}
                    className="ss-btn ss-btn-outline ss-btn-sm"
                  >
                    <Check aria-hidden="true" className="h-4 w-4" />
                    Accept &amp; answer
                  </Link>
                )}
                {!sub.handledLabel && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onDeny(sub)}
                    aria-label={
                      sub.isMessage
                        ? `Mark as handled: message from ${sub.name}`
                        : `Deny the question from ${sub.name}`
                    }
                    className="ss-btn ss-btn-outline ss-btn-sm"
                  >
                    {sub.isMessage ? (
                      <Check aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <X aria-hidden="true" className="h-4 w-4" />
                    )}
                    {sub.isMessage ? "Mark as handled" : "Deny"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirmingDelete(sub.id)}
                  aria-label={`Delete the ${kindOf(sub)} from ${sub.name} permanently`}
                  className="ss-btn ss-btn-flare ss-btn-sm"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
