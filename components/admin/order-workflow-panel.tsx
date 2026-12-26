"use client";

/**
 * Moving an order along. The select offers only what `transitions.ts` allows from
 * here. Emailing the customer requires a note, and the button says so by being
 * disabled until one is typed. Canceling the work is confirmed first, because it
 * moves no money and the order leaves the queue.
 */

import { useState } from "react";
import { setFulfillmentStatusAction } from "@/app/admin/orders/actions";
import { fulfillmentMovesFrom, FULFILLMENT_LABEL } from "@/lib/commerce/transitions";
import type { FulfillmentStatus } from "@/lib/commerce/types";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import {
  ActionStatus,
  ADMIN_BUTTON,
  ADMIN_DANGER,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  useOrderAction,
} from "./order-action";

export function OrderWorkflowPanel({
  orderId,
  status: current,
  paid,
  listed,
}: {
  orderId: string;
  status: FulfillmentStatus;
  paid: boolean;
  /** Canceled work would be listed under Needs attention: paid money, none refunded. */
  listed: boolean;
}) {
  // Delivery goes through Publish, and an unpaid order is cancelled from Payment.
  const moves =
    current === "pending_payment"
      ? []
      : fulfillmentMovesFrom(current).filter((s) => s !== "delivered" && (paid || s === "cancelled"));
  const [target, setTarget] = useState<FulfillmentStatus | "">(moves[0] ?? "");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { run, pending, status, failed } = useOrderAction();

  if (moves.length === 0) {
    return <p className="text-sm text-ink-muted">No status change is available here. Use the Payment panel, or Publish below.</p>;
  }
  const value = moves.includes(target as FulfillmentStatus) ? target : moves[0];

  const update = () =>
    run(() => setFulfillmentStatusAction(orderId, value, note, notify), () => {
      setNote("");
      setNotify(false);
    });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (value === "cancelled") setConfirming(true);
        else update();
      }}
      className="space-y-3"
    >
      <div>
        <label htmlFor="workflow-status" className={ADMIN_LABEL}>
          Change status to
        </label>
        <select
          id="workflow-status"
          value={value}
          onChange={(event) => setTarget(event.target.value as FulfillmentStatus)}
          className={`${ADMIN_FIELD} min-h-11`}
        >
          {moves.map((s) => (
            <option key={s} value={s}>
              {FULFILLMENT_LABEL[s].word}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="workflow-note" className={ADMIN_LABEL}>
          Note to the customer, shown on their order
        </label>
        <textarea
          id="workflow-note"
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={ADMIN_FIELD}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
        <input
          type="checkbox"
          checked={notify}
          onChange={(event) => setNotify(event.target.checked)}
          className="h-5 w-5 shrink-0 border-line bg-ground accent-accent"
        />
        Email the customer about this change
      </label>
      {notify && note.trim() === "" && (
        <p id="workflow-note-needed" className="text-xs text-ink-muted">
          Type a note to email the customer.
        </p>
      )}
      <button
        type="submit"
        disabled={pending || (notify && note.trim() === "")}
        aria-describedby={notify && note.trim() === "" ? "workflow-note-needed" : undefined}
        className={`${ADMIN_PRIMARY} w-full sm:w-auto`}
      >
        {pending ? "Updating..." : "Update status"}
      </button>
      <ActionStatus status={status} failed={failed} />
      <SlideUpDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        label="Cancel the work on this order?"
        labelledBy="cancel-work-title"
        describedBy="cancel-work-words"
        desktopPlacement="center"
      >
        <h2 id="cancel-work-title" className="text-lg font-bold text-ink">
          Cancel the work on this order?
        </h2>
        <p id="cancel-work-words" className="mt-2 text-sm leading-relaxed text-ink-muted">
          {!paid
            ? "No refund is made by this."
            : listed
              ? "No refund is made. The order stays marked paid and is listed under Needs attention. You can put it back in the queue later."
              : "No refund is made. The order stays marked paid. You can put it back in the queue later."}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              update();
            }}
            className={ADMIN_DANGER}
          >
            Cancel the work
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={ADMIN_BUTTON}>
            Keep the work
          </button>
        </div>
      </SlideUpDialog>
    </form>
  );
}
