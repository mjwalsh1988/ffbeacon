"use client";

/** End access now. Stays mounted after a removal, so the result is heard. */

import { useState } from "react";
import { removeMembershipAction } from "@/app/admin/membership/actions";
import { RULED } from "@/components/league-blueprint/sheet";
import { MembershipConfirmDialog } from "./membership-confirm-dialog";
import { MembershipNoteField } from "./membership-note-field";
import { ActionStatus, ADMIN_DANGER, useOrderAction } from "./order-action";

export function MembershipRemovePanel({
  userId,
  periods,
  renewing,
}: {
  userId: string;
  /** Current and coming periods, each already described in words. */
  periods: Array<{ id: string; label: string }>;
  /** True when a card renewal is live, even with no access left to remove. */
  renewing: boolean;
}) {
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<{ id: string; label: string } | null>(null);
  const { run, pending, status, failed } = useOrderAction();
  const all = {
    id: "all",
    label: "all current and coming access, and the card renewal",
  };

  return (
    <div className="space-y-3 py-3">
      <p className="text-sm text-ink-muted">
        Removing ends access now and switches off the review codes those orders issued. It cancels a
        card renewal that belongs to what is removed, and Stripe may then send the member the
        membership ended email. No refund is made here: record one on the order.
      </p>
      {periods.length === 0 && !renewing ? (
        <p className="text-sm text-ink-muted">There is no access to remove.</p>
      ) : (
        <>
          <MembershipNoteField value={note} onChange={setNote} />
          <ul role="list" className={RULED}>
            {periods.map((period) => (
              <li key={period.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="text-sm">{period.label}</span>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove ${period.label}`}
                  onClick={() => setAsking(period)}
                  className={`${ADMIN_DANGER} min-h-11`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending}
            onClick={() => setAsking(all)}
            className={`${ADMIN_DANGER} min-h-11`}
          >
            Remove all access
          </button>
        </>
      )}
      <ActionStatus status={status} failed={failed} />
      <MembershipConfirmDialog
        open={asking !== null}
        title="Remove access?"
        body={`This ends ${asking?.label ?? ""} now. It cannot be undone, and no money is refunded.`}
        confirmLabel="Remove access"
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (!asking) return;
          const periodId = asking.id;
          run(
            () => removeMembershipAction({ userId, periodId, note }),
            () => setNote(""),
          );
        }}
      />
    </div>
  );
}
