"use client";

/**
 * Writing the review. Sections are drafts until Publish; attachments arrive through
 * the uploader. The preview renders through the same component the customer sees,
 * so what is previewed is what lands.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  deleteDeliverableAction,
  moveDeliverableAction,
  publishDeliveryAction,
  resendDeliveryEmailAction,
  saveDeliverableSectionAction,
} from "@/app/admin/orders/actions";
import type { OrderDeliverable } from "@/lib/commerce/types";
import { RULED } from "@/components/league-blueprint/sheet";
import { RichTextView } from "@/components/commerce/rich-text-view";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { StatusChip } from "@/components/commerce/status-chip";
import { AttachmentUploader } from "./attachment-uploader";
import {
  ActionStatus,
  ADMIN_BUTTON,
  ADMIN_DANGER,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  useOrderAction,
} from "./order-action";

const SUGGESTIONS = [
  "The short version",
  "Direction",
  "Position by position",
  "Buy, sell, hold",
  "Trades to pursue",
  "This week's lineup",
  "Draft capital",
  "Closing note",
];

const HINT = "Blank line for a paragraph, ## for a heading, - for a bullet";

function SectionForm({
  orderId,
  section,
  sortOrder,
  onDone,
  onUnsaved,
}: {
  orderId: string;
  section: OrderDeliverable | null;
  sortOrder: number;
  onDone: () => void;
  /** Told whether the fields differ from what is saved. */
  onUnsaved: (unsaved: boolean) => void;
}) {
  const key = section?.id ?? "new";
  const [title, setTitle] = useState(section?.title ?? "");
  const [body, setBody] = useState(section?.body ?? "");
  const { run, pending, status, failed } = useOrderAction();
  const unsaved = title !== (section?.title ?? "") || body !== (section?.body ?? "");
  useEffect(() => {
    onUnsaved(unsaved);
    // A form that leaves the page has nothing left to lose.
    return () => onUnsaved(false);
  }, [unsaved, onUnsaved]);
  // The form replaces the button that opened it, so focus would otherwise fall to
  // the document body and the reader would have to hunt for the fields.
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            saveDeliverableSectionAction({
              id: section?.id ?? null,
              orderId,
              title,
              body,
              sortOrder,
            }),
          onDone,
        );
      }}
      className="space-y-3 border-t border-line-soft pt-4"
    >
      <div>
        <label htmlFor={`section-title-${key}`} className={ADMIN_LABEL}>
          Title
        </label>
        <input
          id={`section-title-${key}`}
          ref={titleRef}
          type="text"
          list="section-title-suggestions"
          maxLength={120}
          value={title}
          readOnly={pending}
          onChange={(event) => setTitle(event.target.value)}
          className={`${ADMIN_FIELD} min-h-11`}
        />
        <datalist id="section-title-suggestions">
          {SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      <div>
        <label htmlFor={`section-body-${key}`} className={ADMIN_LABEL}>
          Body
        </label>
        <p id={`section-hint-${key}`} className="mt-1 text-xs text-ink-subtle">
          {HINT}
        </p>
        <textarea
          id={`section-body-${key}`}
          rows={12}
          maxLength={20000}
          value={body}
          readOnly={pending}
          aria-describedby={`section-hint-${key}`}
          onChange={(event) => setBody(event.target.value)}
          className={`${ADMIN_FIELD} font-mono`}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON}>
          {pending ? "Saving..." : "Save section"}
        </button>
        <button type="button" onClick={onDone} className={ADMIN_BUTTON}>
          Cancel
        </button>
      </div>
      <ActionStatus status={status} failed={failed} />
    </form>
  );
}

export function DeliverableEditor({
  orderId,
  deliverables,
  disputeOpen,
  delivered,
  everDelivered,
  unfinished = false,
  paid,
}: {
  orderId: string;
  deliverables: OrderDeliverable[];
  disputeOpen: boolean;
  delivered: boolean;
  everDelivered: boolean;
  /** The last publish stopped half way, so the customer has not been told. */
  unfinished?: boolean;
  paid: boolean;
}) {
  const sections = deliverables.filter((d) => d.kind === "section");
  const attachments = deliverables.filter((d) => d.kind === "attachment");
  const pendingUploads = attachments.filter((d) => d.upload_state === "pending");
  const ready = attachments.filter((d) => d.upload_state === "ready");

  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  // The section asked for while the open one has unsaved text.
  const [switchTo, setSwitchTo] = useState<string | null>(null);
  const open = (key: string) => (unsaved ? setSwitchTo(key) : setEditing(key));
  // A save that answers late closes its own form, never one opened since.
  const close = (key: string) => setEditing((current) => (current === key ? null : current));
  const editingTitle = sections.find((s) => s.id === editing)?.title;
  // A save that answers while the question is open leaves nothing to ask about.
  useEffect(() => {
    if (switchTo === null || unsaved) return;
    setEditing(switchTo);
    setSwitchTo(null);
  }, [switchTo, unsaved]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [notify, setNotify] = useState(false);
  // What a Remove button asked to delete, until the dialog is answered.
  const [removing, setRemoving] = useState<{
    id: string;
    name: string;
    kind: "section" | "file";
    published: boolean;
  } | null>(null);
  const { run, pending, status, failed } = useOrderAction();

  const nextSort = (sections.at(-1)?.sort_order ?? 0) + 10;
  const blockedByUpload = pendingUploads.length > 0;
  const canPublish =
    paid &&
    sections.length > 0 &&
    !blockedByUpload &&
    !unsaved &&
    (!disputeOpen || acknowledged);
  const publishReason = !paid
    ? "Only a paid order can be delivered."
    : sections.length === 0
      ? "Add at least one section first."
      : blockedByUpload
        ? "An upload did not finish. Retry or remove it first."
        : unsaved
          ? "Save or cancel the section you are editing first."
          : disputeOpen && !acknowledged
            ? "Tick the box above first."
            : "";

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-bold text-ink">Sections</h3>
        {sections.length === 0 ? (
          <p className="mt-1 text-sm text-ink-muted">No sections yet.</p>
        ) : (
          <ul role="list" className={`mt-2 ${RULED}`}>
            {sections.map((section, i) => (
              <li key={section.id} className="py-2">
                {editing === section.id ? (
                  <SectionForm
                    orderId={orderId}
                    section={section}
                    sortOrder={section.sort_order}
                    onDone={() => close(section.id)}
                    onUnsaved={setUnsaved}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 break-words text-sm font-semibold text-ink">
                      {section.title}
                    </span>
                    <StatusChip
                      chip={
                        section.status === "published"
                          ? { word: "Published", tone: "positive" }
                          : { word: "Draft", tone: "muted" }
                      }
                    />
                    <span className="flex gap-1">
                      <button
                        type="button"
                        disabled={pending || i === 0}
                        aria-label={`Move ${section.title} up`}
                        onClick={() => run(() => moveDeliverableAction(orderId, section.id, "up"))}
                        className={`${ADMIN_BUTTON} w-11 px-0`}
                      >
                        <ChevronUp aria-hidden="true" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={pending || i === sections.length - 1}
                        aria-label={`Move ${section.title} down`}
                        onClick={() => run(() => moveDeliverableAction(orderId, section.id, "down"))}
                        className={`${ADMIN_BUTTON} w-11 px-0`}
                      >
                        <ChevronDown aria-hidden="true" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${section.title}`}
                        onClick={() => open(section.id)}
                        className={ADMIN_BUTTON}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        aria-label={`Remove ${section.title}`}
                        onClick={() =>
                          setRemoving({
                            id: section.id,
                            name: section.title,
                            kind: "section",
                            published: section.status === "published",
                          })
                        }
                        className={ADMIN_DANGER}
                      >
                        Remove
                      </button>
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          {editing === "new" ? (
            <SectionForm
              orderId={orderId}
              section={null}
              sortOrder={nextSort}
              onDone={() => close("new")}
              onUnsaved={setUnsaved}
            />
          ) : (
            <button type="button" onClick={() => open("new")} className={ADMIN_BUTTON}>
              Add section
            </button>
          )}
        </div>
      </div>

      <div>
        <AttachmentUploader orderId={orderId} pendingRows={pendingUploads} />
        {ready.length > 0 && (
          <ul role="list" className={`mt-3 ${RULED}`}>
            {ready.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
                <a
                  href={`/api/orders/${orderId}/files/${file.id}`}
                  className="inline-flex min-h-11 min-w-0 flex-1 items-center break-all text-sm font-semibold text-accent underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {file.file_name ?? file.title}
                </a>
                <StatusChip
                  chip={
                    file.status === "published"
                      ? { word: "Published", tone: "positive" }
                      : { word: "Draft", tone: "muted" }
                  }
                />
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove ${file.file_name ?? file.title}`}
                  onClick={() =>
                    setRemoving({
                      id: file.id,
                      name: file.file_name ?? file.title,
                      kind: "file",
                      published: file.status === "published",
                    })
                  }
                  className={ADMIN_DANGER}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {sections.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
            Preview what the customer sees
          </summary>
          <div className="mt-2 space-y-6 border-t border-line-soft pt-4">
            {sections.map((section) => (
              <div key={section.id}>
                <h3 className="text-base font-bold text-ink">{section.title}</h3>
                <div className="mt-1">
                  <RichTextView text={section.body ?? ""} headingLevel={4} />
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="space-y-3 border-t border-line-soft pt-4">
        {disputeOpen && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="h-5 w-5 shrink-0 accent-accent"
            />
            I understand a chargeback is open on this order
          </label>
        )}
        {everDelivered && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={notify}
              onChange={(event) => setNotify(event.target.checked)}
              className="h-5 w-5 shrink-0 accent-accent"
            />
            Email the customer about this update
          </label>
        )}
        {unfinished && (
          <p id="publish-unfinished" className="text-sm font-semibold text-ink">
            The last publish did not finish. Publish again to show the review and email the
            customer.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canPublish || pending}
            aria-describedby={
              [unfinished && "publish-unfinished", publishReason && "publish-reason"]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onClick={() =>
              run(() =>
                publishDeliveryAction(orderId, { acknowledgeChargeback: acknowledged, notify }),
              )
            }
            className={`${ADMIN_PRIMARY} w-full sm:w-auto`}
          >
            {pending
              ? "Publishing..."
              : unfinished
                ? "Publish again"
                : everDelivered
                  ? "Save changes"
                  : "Publish and mark delivered"}
          </button>
          {delivered && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => resendDeliveryEmailAction(orderId))}
              className={ADMIN_BUTTON}
            >
              Re-send the delivery email
            </button>
          )}
        </div>
        {publishReason && (
          <p id="publish-reason" className="text-xs text-ink-muted">
            {publishReason}
          </p>
        )}
        <ActionStatus status={status} failed={failed} />
      </div>

      {switchTo !== null && unsaved && (
        <ConfirmDialog
          focusCancel
          tone="danger"
          title="Discard unsaved changes?"
          description={
            editing === "new"
              ? "What you typed in the new section is not saved."
              : `What you typed in "${editingTitle}" is not saved.`
          }
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => {
            setEditing(switchTo);
            setSwitchTo(null);
          }}
          onCancel={() => setSwitchTo(null)}
        />
      )}

      <SlideUpDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        label={`Remove ${removing?.name ?? ""}?`}
        labelledBy="remove-deliverable-title"
        describedBy="remove-deliverable-words"
        desktopPlacement="center"
      >
        <h2 id="remove-deliverable-title" className="break-words text-lg font-bold text-ink">
          Remove {removing?.name}?
        </h2>
        <p id="remove-deliverable-words" className="mt-2 text-sm leading-relaxed text-ink-muted">
          {removing?.kind === "file" ? "The file is deleted." : "The section and its text are deleted."}{" "}
          {removing?.published && "It also leaves the customer's page. "}
          This cannot be undone.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              const target = removing;
              setRemoving(null);
              if (target) run(() => deleteDeliverableAction(target.id));
            }}
            className={ADMIN_DANGER}
          >
            Remove {removing?.kind}
          </button>
          <button type="button" onClick={() => setRemoving(null)} className={ADMIN_BUTTON}>
            Keep it
          </button>
        </div>
      </SlideUpDialog>
    </div>
  );
}
