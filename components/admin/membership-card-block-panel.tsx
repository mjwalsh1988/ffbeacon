"use client";

/**
 * Card payments after a lost chargeback: off until the admin allows them, and off
 * again when the admin says so. Shown only for an account that has lost one.
 */

import { useState } from "react";
import { setMembershipCardBlockAction } from "@/app/admin/membership/actions";
import { MembershipConfirmDialog } from "./membership-confirm-dialog";
import { MembershipNoteField } from "./membership-note-field";
import { ActionStatus, ADMIN_BUTTON, ADMIN_DANGER, useOrderAction } from "./order-action";

export function MembershipCardBlockPanel({
  userId,
  blocked,
  lost,
  chargebackOpen,
}: {
  userId: string;
  blocked: boolean;
  /** The lost chargebacks this page was drawn with, which the choice is about. */
  lost: string[];
  /** Another one is still open, which keeps card payments closed by itself. */
  chargebackOpen: boolean;
}) {
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const { run, pending, status, failed } = useOrderAction();
  const label = blocked ? "Allow card payments" : "Turn card payments off";

  return (
    <div className="space-y-3 py-3">
      <p className="text-sm">
        {blocked
          ? "Card payments are off, because a chargeback on a membership payment was lost. The member cannot buy a membership by card, turn a renewal back on or change plan."
          : "A chargeback on a membership payment was lost, and you have allowed card payments since. Another lost chargeback turns them off again."}
      </p>
      <p className="text-sm text-ink-muted">
        PayPal and Venmo stay open to the member, because you confirm those payments yourself. The
        member is not emailed about a change here.
      </p>
      <MembershipNoteField value={note} onChange={setNote} />
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className={`${blocked ? ADMIN_BUTTON : ADMIN_DANGER} min-h-11`}
      >
        {label}
      </button>
      <ActionStatus status={status} failed={failed} />
      <MembershipConfirmDialog
        open={asking}
        title={blocked ? "Allow card payments?" : "Turn card payments off?"}
        body={
          blocked
            ? `The member can buy a membership by card again and turn a renewal back on${chargebackOpen ? " once the open chargeback closes" : ""}. No renewal is turned on by this.`
            : "The member can no longer buy a membership by card, turn a renewal back on or change plan. A renewal that is on now stays on until you turn it off under Card renewal."
        }
        confirmLabel={label}
        cancelLabel={blocked ? "Keep them off" : "Keep them allowed"}
        onClose={() => setAsking(false)}
        onConfirm={() =>
          run(
            () => setMembershipCardBlockAction({ userId, allowed: blocked, disputes: lost, note }),
            () => setNote(""),
          )
        }
      />
    </div>
  );
}
