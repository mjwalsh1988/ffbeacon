"use client";

/**
 * Turn a member's card renewal off or on, or move it to a smaller plan. A season
 * pass renewal that waits for monthly to stop is turned off here as well.
 */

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
  seasonRenewal,
}: {
  userId: string;
  /** The waiting season pass renewal in words, or null. */
  seasonRenewal: string | null;
  renewal: {
    off: boolean;
    /** Set to stop for a season pass, so it cannot be turned back on. */
    stopping: boolean;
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

  const turn = (on: boolean, scope: "current" | "season" | "both") =>
    run(() => setMembershipRenewalAction({ userId, on, scope, note }), done);
  const canTurnOff = renewal !== null && (!renewal.off || renewal.stopping);

  return (
    <div className="space-y-3 py-3">
      {!renewal && !seasonRenewal ? (
        <p className="text-sm text-ink-muted">This account has no card renewal.</p>
      ) : (
        <>
          {renewal && <p className="text-sm text-ink-muted">{renewal.summary}</p>}
          {seasonRenewal && <p className="text-sm text-ink-muted">{seasonRenewal}</p>}
          <MembershipNoteField value={note} onChange={setNote} />
          <div className="flex flex-wrap gap-3">
            {renewal?.off && !renewal.stopping && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turn(true, "current")}
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                Turn renewal back on
              </button>
            )}
            {canTurnOff && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turn(false, "current")}
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                {seasonRenewal ? "Turn monthly renewal off" : "Turn renewal off"}
              </button>
            )}
            {canTurnOff && seasonRenewal && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turn(false, "both")}
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                Turn both renewals off
              </button>
            )}
            {seasonRenewal && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turn(false, "season")}
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                Turn season pass renewal off
              </button>
            )}
          </div>
          {renewal && renewal.smallerPlans.length > 0 && (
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
