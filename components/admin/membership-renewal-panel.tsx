"use client";

/** Turn a member's card renewal off or on, or move it to a smaller plan. */

import { useId, useState } from "react";
import {
  changeMembershipPlanAction,
  setMembershipRenewalAction,
} from "@/app/admin/membership/actions";
import { MembershipNoteField } from "./membership-note-field";
import {
  ActionStatus,
  ADMIN_BUTTON,
  ADMIN_FIELD,
  ADMIN_LABEL,
  useOrderAction,
} from "./order-action";

export function MembershipRenewalPanel({
  userId,
  renewal,
}: {
  userId: string;
  renewal: {
    off: boolean;
    /** The renewal in words: plan, next charge and amount. */
    summary: string;
    smallerPlans: Array<{ value: string; label: string }>;
  } | null;
}) {
  const id = useId();
  const [plan, setPlan] = useState("");
  const [note, setNote] = useState("");
  const { run, pending, status, failed } = useOrderAction();
  const chosen = plan || renewal?.smallerPlans[0]?.value || "";
  const done = () => {
    setNote("");
    setPlan("");
  };

  return (
    <div className="space-y-3 py-3">
      {!renewal ? (
        <p className="text-sm text-ink-muted">This account has no card renewal.</p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">{renewal.summary}</p>
          <MembershipNoteField value={note} onChange={setNote} />
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(() => setMembershipRenewalAction({ userId, on: renewal.off, note }), done)
            }
            className={`${ADMIN_BUTTON} min-h-11`}
          >
            {renewal.off ? "Turn renewal back on" : "Turn renewal off"}
          </button>
          {renewal.smallerPlans.length > 0 && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                run(() => changeMembershipPlanAction({ userId, plan: chosen, note }), done);
              }}
            >
              <div>
                <label htmlFor={`${id}-plan`} className={ADMIN_LABEL}>
                  Renew as, from the next charge
                </label>
                <select
                  id={`${id}-plan`}
                  value={chosen}
                  onChange={(event) => setPlan(event.target.value)}
                  className={`${ADMIN_FIELD} min-h-11`}
                >
                  {renewal.smallerPlans.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={pending} className={`${ADMIN_BUTTON} min-h-11`}>
                Change renewal plan
              </button>
            </form>
          )}
        </>
      )}
      <ActionStatus status={status} failed={failed} />
    </div>
  );
}
