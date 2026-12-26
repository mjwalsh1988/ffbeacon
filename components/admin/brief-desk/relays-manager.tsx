"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { editRelay, hideRelay, publishRelayAnyway, retractRelay, saveRelayBadge, unhideRelay } from "@/app/admin/brief-desk/actions";
import type { GroundingFailure } from "@/lib/relays/grounding";
import {
  RELAY_AVAILABILITIES,
  RELAY_AVAILABILITY_LABELS,
  RELAY_FACT_LABEL_MAX,
  RELAY_FACT_VALUE_MAX,
  RELAY_HEADLINE_MAX,
  RELAY_HEADLINE_MIN,
  RELAY_KIND_LABELS,
  RELAY_MAX_FACTS,
  isRelayAvailability,
  isRelayKind,
  relayAvailabilityLabel,
  type RelayAvailability,
  type RelayFact,
} from "@/lib/relays/types";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST, LOST_CREATE, LOST_SAVE } from "@/lib/lost-connection";

export interface RelayAdminRow {
  id: string;
  slug: string;
  headline: string;
  kind: string;
  season: string;
  week: number | null;
  status: string;
  statusReason: string | null;
  sourceHandle: string;
  sourceUrl: string;
  sourcePostedAt: string;
  facts: RelayFact[];
  timeline: string | null;
  briefId: string | null;
  updatedAt: string;
  /** The stored status badge value; null and "none" are no badge. */
  availability: string | null;
  /**
   * Present when the Relay is waiting for the owner's review: it failed the
   * grounding check and nobody has decided it yet. Carries what the owner needs
   * to decide without leaving the page: the post, and the words that failed.
   */
  review?: RelayReview;
}

export interface RelayReview {
  heldAt: string;
  postText: string;
  /** The quoted or retweeted post, which the check also reads. */
  quotedText: string | null;
  failures: GroundingFailure[];
}

type Status = { msg: string; error: boolean } | null;
type Panel = "hide" | "keep" | "retract" | "edit" | null;

const btnClass =
  "ss-btn ss-btn-outline ss-btn-sm";
const inputClass =
  "ss-field w-full";
const areaClass =
  "ss-field w-full leading-relaxed";

function statusLabel(status: string): string {
  if (status === "published") return "Published";
  if (status === "hidden") return "Hidden";
  if (status === "retracted") return "Retracted";
  return status;
}

function weekLabel(week: number | null, season: string): string {
  if (week === null) return `${season}, week unassigned`;
  if (week === 0) return `${season} off-season`;
  return `${season} week ${week}`;
}

function FailureItem({ failure }: { failure: GroundingFailure }) {
  if (failure.check === "lookup") {
    return <li>The player names in this Relay could not be looked up. Try again in a few minutes.</li>;
  }
  return (
    <li>
      &quot;{failure.token}&quot; ({failure.check} check, in the {failure.where})
    </li>
  );
}

/** The failures that are words, not a lookup that did not answer. */
function wordCount(failures: GroundingFailure[]): number {
  return failures.filter((f) => f.check !== "lookup").length;
}

/** "Still hidden" and why, shared by the list and the announcement. */
function hiddenReason(failures: GroundingFailure[]): string {
  const words = wordCount(failures);
  if (words === 0) return "the player names could not be looked up.";
  return `${words} ${words === 1 ? "word is" : "words are"} not in the source post.`;
}

function FailureList({ failures }: { failures: GroundingFailure[] }) {
  if (failures.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="text-sm font-medium text-ink">
        Still hidden: {hiddenReason(failures)}
      </p>
      <ul role="list" className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
        {failures.map((f, i) => (
          <FailureItem key={i} failure={f} />
        ))}
      </ul>
    </div>
  );
}

function ReasonPanel({
  relayId,
  panelId,
  action,
  verb,
  onDone,
  onCancel,
}: {
  relayId: string;
  panelId: string;
  action: (id: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  verb: "Hide" | "Keep hidden" | "Retract";
  onDone: (res: { ok: boolean; error?: string }, okMsg: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  // The panel appears after the button row, so opening it without moving focus
  // leaves a keyboard reader tabbing past the remaining buttons to reach it.
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <form
      id={panelId}
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason.trim()) {
          setError(verb === "Keep hidden" ? "A reason is required to keep a Relay hidden." : `A reason is required to ${verb.toLowerCase()} a Relay.`);
          ref.current?.focus();
          return;
        }
        setError(null);
        startTransition(async () => {
          const res = await answerOr(() => action(relayId, reason), LOST_CREATE);
          onDone(
            res,
            verb === "Retract"
              ? "Retracted. The Discord card is being patched."
              : verb === "Keep hidden"
                ? "Kept hidden. It has left the review list."
                : "Hidden.",
          );
        });
      }}
    >
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        Reason to {verb.toLowerCase()} (required)
      </label>
      <textarea
        id={id}
        ref={ref}
        rows={2}
        required
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={areaClass}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (error && e.target.value.trim()) setError(null);
        }}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-signal-danger">
          {error}
        </p>
      ) : null}
      {verb === "Retract" ? (
        <p className="text-xs text-ink-subtle">
          A retraction is permanent. The Discord card is edited to say so, and if a published Brief cites this Relay a correction row opens against it.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={`${btnClass} hover:border-signal-danger`} disabled={pending}>
          {verb === "Retract" ? "Confirm retract" : verb === "Keep hidden" ? "Confirm keep hidden" : "Confirm hide"}
        </button>
        <button type="button" className={btnClass} disabled={pending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function EditPanel({
  relay,
  panelId,
  onDone,
  onBadge,
  onCancel,
}: {
  relay: RelayAdminRow;
  panelId: string;
  onDone: (
    res: { ok: boolean; error?: string; note?: string; warning?: string },
    okMsg: string,
    failures: GroundingFailure[],
  ) => void;
  /** Said after the badge alone was saved, or could not be. */
  onBadge: (res: { ok: boolean; error?: string }, okMsg: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const headlineRef = useRef<HTMLTextAreaElement>(null);
  const [headline, setHeadline] = useState(relay.headline);
  const [facts, setFacts] = useState<RelayFact[]>(() => {
    const list = relay.facts.slice(0, RELAY_MAX_FACTS);
    while (list.length < RELAY_MAX_FACTS) list.push({ label: "", value: "" });
    return list;
  });
  const [timeline, setTimeline] = useState(relay.timeline ?? "");
  const storedBadge: RelayAvailability = isRelayAvailability(relay.availability) ? relay.availability : "none";
  const [badge, setBadge] = useState<RelayAvailability>(storedBadge);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<GroundingFailure[]>([]);
  const [pending, startTransition] = useTransition();

  const setFact = (i: number, patch: Partial<RelayFact>) =>
    setFacts((prev) => prev.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));

  // Same reason as ReasonPanel: the form opens below the buttons that opened it.
  useEffect(() => {
    headlineRef.current?.focus();
  }, []);

  /** Writes the badge and nothing else; returns false when it was not saved. */
  const saveBadge = async (textFollows = false): Promise<boolean> => {
    const res = await answerOr(() => saveRelayBadge(relay.id, badge), LOST_SAVE);
    // Ahead of a text save, only a failure is reported: that save says the rest
    // and keeps the form open when the check fails.
    if (!(textFollows && res.ok)) onBadge(res, badge === "none" ? "Badge removed." : "Badge saved.");
    return res.ok;
  };

  // With only the badge changed, the main button must not run the text edit,
  // which can hide a published Relay or publish a hidden one.
  const textUnchanged = () =>
    headline === relay.headline &&
    timeline === (relay.timeline ?? "") &&
    JSON.stringify(facts.filter((f) => f.label || f.value)) === JSON.stringify(relay.facts.slice(0, RELAY_MAX_FACTS));

  return (
    <form
      id={panelId}
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const h = headline.trim();
        if (badge !== storedBadge && textUnchanged()) {
          startTransition(async () => void (await saveBadge()));
          return;
        }
        if (h.length < RELAY_HEADLINE_MIN) {
          setError(`The headline must be at least ${RELAY_HEADLINE_MIN} characters.`);
          return;
        }
        setError(null);
        startTransition(async () => {
          if (badge !== storedBadge && !(await saveBadge(true))) return;
          const res = await answerOr(
            () =>
              editRelay(relay.id, {
                headline: h,
                facts: facts.map((f) => ({ label: f.label.trim(), value: f.value.trim() })).filter((f) => f.label && f.value),
                timeline: timeline.trim() || null,
              }),
            { ...LOST_SAVE, failures: [] },
          );
          setFailures(res.failures);
          if (!res.ok) {
            onDone({ ok: false, error: res.error }, "", res.failures);
            return;
          }
          onDone(
            { ok: true, note: res.note, warning: res.warning },
            res.status === "published"
              ? "Saved. The Relay grounds against its source post and is published."
              : `Saved, but it stays hidden: ${hiddenReason(res.failures)}`,
            res.failures,
          );
        });
      }}
    >
      <label htmlFor={`${id}-h`} className="block text-sm font-medium text-ink">
        Headline ({RELAY_HEADLINE_MIN} to {RELAY_HEADLINE_MAX} characters)
      </label>
      <textarea
        id={`${id}-h`}
        ref={headlineRef}
        rows={2}
        maxLength={RELAY_HEADLINE_MAX}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={areaClass}
        value={headline}
        onChange={(e) => setHeadline(e.target.value)}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-signal-danger">
          {error}
        </p>
      ) : null}
      <fieldset>
        <legend className="text-sm font-medium text-ink">Facts, up to {RELAY_MAX_FACTS} label and value pairs. Leave a pair blank to drop it.</legend>
        <div className="mt-1 space-y-2">
          {facts.map((f, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr]">
              <label className="block text-xs">
                <span className="mb-1 block text-ink-muted">Fact {i + 1} label</span>
                <input className={inputClass} maxLength={RELAY_FACT_LABEL_MAX} value={f.label} onChange={(e) => setFact(i, { label: e.target.value })} />
              </label>
              <label className="block text-xs">
                <span className="mb-1 block text-ink-muted">Fact {i + 1} value</span>
                <input className={inputClass} maxLength={RELAY_FACT_VALUE_MAX} value={f.value} onChange={(e) => setFact(i, { value: e.target.value })} />
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${id}-t`} className="block text-sm font-medium text-ink">
        Timeline (optional)
      </label>
      <input id={`${id}-t`} className={inputClass} value={timeline} onChange={(e) => setTimeline(e.target.value)} />
      <label htmlFor={`${id}-b`} className="block text-sm font-medium text-ink">
        Status badge
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={`${id}-b`}
          className="ss-field"
          aria-describedby={`${id}-b-help`}
          value={badge}
          onChange={(e) => setBadge(e.target.value as RelayAvailability)}
        >
          <option value="none">No badge</option>
          {RELAY_AVAILABILITIES.map((value) =>
            value === "none" ? null : (
              <option key={value} value={value}>
                {RELAY_AVAILABILITY_LABELS[value]}
              </option>
            ),
          )}
        </select>
        <button type="button" className={btnClass} disabled={pending} onClick={() => startTransition(async () => void (await saveBadge()))}>
          Save badge
        </button>
      </div>
      <p id={`${id}-b-help`} className="text-xs text-ink-subtle">
        Save badge changes the badge alone. Nothing is published, hidden or sent to Discord.
      </p>
      <p className="text-xs text-ink-subtle">
        Every number and name must appear in the source post. Saving re-runs that check; a miss keeps it hidden and lists what failed. A pass publishes the Relay and updates its Discord card. With no card yet, one is sent, but a post over 24 hours old gets one only if the report was never public.
      </p>
      <FailureList failures={failures} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btnClass} disabled={pending}>
          Save and publish if grounded
        </button>
        <button type="button" className={btnClass} disabled={pending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * The source post and the check's verdict, shown on a Relay waiting for review
 * so the owner can compare the two on this page. Before 2026-09-29 the post
 * was only on the Moderation page and the edit form only here, so reviewing
 * one Relay meant two pages and, afterwards, a second click on Skip.
 */
function ReviewContext({ review }: { review: RelayReview }) {
  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm font-medium text-ink">
        Held for review {formatEastern(review.heldAt)}.
        {wordCount(review.failures) > 0
          ? ` The grounding check could not find ${wordCount(review.failures) === 1 ? "this word" : "these words"} in the source post:`
          : ""}
      </p>
      {review.failures.length > 0 ? (
        <ul role="list" className="list-disc space-y-0.5 pl-5 text-sm text-ink">
          {review.failures.map((f, i) => (
            <FailureItem key={i} failure={f} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">
          No failing words were recorded. The extraction fell back to the suggested title, which was never checked.
        </p>
      )}
      <p className="text-sm text-ink">
        Publishing sends its Discord card if it has none. A post over 24 hours old gets one only if the report was never
        public.
      </p>
      <figure>
        <figcaption className="text-xs font-medium text-ink-subtle">Source post</figcaption>
        {review.postText.trim() ? (
          <blockquote className="mt-1 whitespace-pre-wrap border-l-2 border-line pl-3 text-sm text-ink">{review.postText}</blockquote>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">The source post text was not stored. Use the source link below.</p>
        )}
      </figure>
      {review.quotedText ? (
        <figure>
          <figcaption className="text-xs font-medium text-ink-subtle">Quoted or reposted</figcaption>
          <blockquote className="mt-1 whitespace-pre-wrap border-l-2 border-line pl-3 text-sm text-ink">{review.quotedText}</blockquote>
        </figure>
      ) : null}
    </div>
  );
}

function RelayRow({
  relay,
  pending,
  announce,
}: {
  relay: RelayAdminRow;
  pending: boolean;
  announce: (res: { ok: boolean; error?: string; note?: string; warning?: string }, okMsg: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [lastFailures, setLastFailures] = useState<GroundingFailure[]>([]);
  const [unhiding, startUnhide] = useTransition();
  const retracted = relay.status === "retracted";
  const kindLabel = isRelayKind(relay.kind) ? RELAY_KIND_LABELS[relay.kind] : relay.kind;
  const rowId = useId();
  const panelId = `${rowId}-panel`;
  // Which button opened the panel, so Cancel hands focus back to it rather than
  // dropping it on <body> when the panel unmounts.
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const togglePanel = (next: Exclude<Panel, null>, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setPanel((cur) => (cur === next ? null : next));
  };
  const cancelPanel = () => {
    setPanel(null);
    triggerRef.current?.focus();
  };

  return (
    <li className="border-t border-line-soft pt-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
        <span
          className={`border px-2 py-0.5 ${
            relay.status === "published"
              ? "border-accent text-accent"
              : relay.status === "hidden"
                ? "border-signal-warning text-signal-warning"
                : "border-signal-danger text-signal-danger"
          }`}
        >
          {statusLabel(relay.status)}
        </span>
        <span className="text-ink-muted">{kindLabel}</span>
        <span className="text-ink-subtle">{weekLabel(relay.week, relay.season)}</span>
        {relayAvailabilityLabel(relay.availability) ? (
          <span className="text-ink-muted">{`Badge: ${relayAvailabilityLabel(relay.availability)}`}</span>
        ) : null}
      </div>
      <p id={`${rowId}-headline`} className="mt-2 font-medium text-ink">{relay.headline}</p>
      {relay.statusReason ? (
        <p className="mt-1 text-xs text-ink-muted">Status reason: {relay.statusReason}</p>
      ) : null}
      {relay.facts.length > 0 ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {relay.facts.map((f, i) => (
            <div key={i} className="contents">
              <dt className="text-ink-subtle">{f.label}</dt>
              <dd className="text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {relay.timeline ? <p className="mt-1 text-xs text-ink-muted">Timeline: {relay.timeline}</p> : null}
      <p className="mt-2 text-xs text-ink-subtle">
        Original report: @{relay.sourceHandle.replace(/^@/, "")} on X, {formatEastern(relay.sourcePostedAt)}.
        {relay.briefId ? " Cited by a published Brief." : ""}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <a
          href={`/brief/relay/${relay.slug}`}
          className="inline-flex min-h-[44px] items-center font-semibold text-accent underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
        >
          Permalink: {relay.headline}
        </a>
        {relay.sourceUrl ? (
          <a
            href={relay.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center font-semibold text-accent underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
          >
            Source post on X<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </p>

      {relay.review ? <ReviewContext review={relay.review} /> : null}

      <FailureList failures={panel === "edit" ? [] : lastFailures} />

      {retracted ? (
        <p className="mt-3 text-sm text-ink-muted">A retracted Relay stays retracted and cannot be edited.</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {relay.status === "published" ? (
            <button
              type="button"
              aria-describedby={`${rowId}-headline`}
              className={btnClass}
              disabled={pending}
              aria-expanded={panel === "hide"}
              aria-controls={panel === "hide" ? panelId : undefined}
              onClick={(e) => togglePanel("hide", e.currentTarget)}
            >
              Hide
            </button>
          ) : (
            <button
              type="button"
              aria-describedby={`${rowId}-headline`}
              className={btnClass}
              disabled={pending || unhiding}
              onClick={() =>
                startUnhide(async () => {
                  const res = await answerOr(() => unhideRelay(relay.id), LOST);
                  announce(res, "Unhidden and published.");
                })
              }
            >
              Unhide
            </button>
          )}
          {relay.status === "hidden" && (
            // The owner's override: publishes without the grounding re-check.
            // Unhide re-runs the check, which is right for a Relay nobody has
            // read; this is for one the owner HAS read against the post and is
            // overruling the check on.
            <button
              type="button"
              aria-describedby={`${rowId}-headline`}
              className={btnClass}
              disabled={pending || unhiding}
              onClick={() =>
                startUnhide(async () => {
                  const res = await answerOr(() => publishRelayAnyway(relay.id), LOST);
                  announce(res, "Published over the grounding check.");
                })
              }
            >
              Publish anyway
              <span className="sr-only">, skipping the grounding check because you have read the post</span>
            </button>
          )}
          {relay.review && (
            // Closes the review without publishing: the owner has read it and
            // it stays off the feed and off Discord.
            <button
              type="button"
              aria-describedby={`${rowId}-headline`}
              className={btnClass}
              disabled={pending}
              aria-expanded={panel === "keep"}
              aria-controls={panel === "keep" ? panelId : undefined}
              onClick={(e) => togglePanel("keep", e.currentTarget)}
            >
              Keep hidden
            </button>
          )}
          <button
            type="button"
              aria-describedby={`${rowId}-headline`}
            className={`${btnClass} hover:border-signal-danger`}
            disabled={pending}
            aria-expanded={panel === "retract"}
            aria-controls={panel === "retract" ? panelId : undefined}
            onClick={(e) => togglePanel("retract", e.currentTarget)}
          >
            Retract
          </button>
          <button
            type="button"
              aria-describedby={`${rowId}-headline`}
            className={btnClass}
            disabled={pending}
            aria-expanded={panel === "edit"}
            aria-controls={panel === "edit" ? panelId : undefined}
            onClick={(e) => togglePanel("edit", e.currentTarget)}
          >
            Edit
          </button>
        </div>
      )}

      {panel === "hide" ? (
        <ReasonPanel
          relayId={relay.id}
          panelId={panelId}
          verb="Hide"
          action={hideRelay}
          onDone={(res, okMsg) => {
            announce(res, okMsg);
            if (res.ok) setPanel(null);
          }}
          onCancel={cancelPanel}
        />
      ) : null}
      {panel === "keep" ? (
        <ReasonPanel
          relayId={relay.id}
          panelId={panelId}
          verb="Keep hidden"
          action={hideRelay}
          onDone={(res, okMsg) => {
            announce(res, okMsg);
            if (res.ok) setPanel(null);
          }}
          onCancel={cancelPanel}
        />
      ) : null}
      {panel === "retract" ? (
        <ReasonPanel
          relayId={relay.id}
          panelId={panelId}
          verb="Retract"
          action={retractRelay}
          onDone={(res, okMsg) => {
            announce(res, okMsg);
            if (res.ok) setPanel(null);
          }}
          onCancel={cancelPanel}
        />
      ) : null}
      {panel === "edit" ? (
        <EditPanel
          relay={relay}
          panelId={panelId}
          onDone={(res, okMsg, failures) => {
            setLastFailures(failures);
            announce(res, okMsg);
            if (res.ok && failures.length === 0) setPanel(null);
          }}
          onBadge={(res, okMsg) => {
            announce(res, okMsg);
            // Left open, the next press of Save would run the text edit.
            if (res.ok) setPanel(null);
          }}
          onCancel={cancelPanel}
        />
      ) : null}
    </li>
  );
}

/**
 * `emptyText` is rendered INSIDE the manager, beside its status region, so a
 * decision that empties the list does not unmount the region that is about to
 * announce it. `resultLabel` names that region, since a page can hold two.
 */
export function RelaysManager({
  relays,
  emptyText,
  resultLabel,
}: {
  relays: RelayAdminRow[];
  emptyText?: string;
  resultLabel?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);

  const announce = (res: { ok: boolean; error?: string; note?: string; warning?: string }, okMsg: string) => {
    setStatus(
      res.ok
        ? { msg: [okMsg, res.note, res.warning].filter(Boolean).join(" "), error: Boolean(res.warning) }
        : { msg: `Failed: ${res.error ?? "unknown error"}`, error: true },
    );
    resultRef.current?.focus();
    if (res.ok) router.refresh();
  };

  return (
    <div className="space-y-4">
      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        aria-label={resultLabel}
        className={`min-h-[1.25rem] text-sm focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus ${status?.error ? "text-signal-danger" : "text-ink-muted"}`}
      >
        {status ? status.msg : ""}
      </p>
      {relays.length === 0 ? (
        emptyText ? <p className="text-sm text-ink-muted">{emptyText}</p> : null
      ) : (
        <ul role="list" className="space-y-3">
          {relays.map((r) => (
            <RelayRow key={r.id} relay={r} pending={false} announce={announce} />
          ))}
        </ul>
      )}
    </div>
  );
}
