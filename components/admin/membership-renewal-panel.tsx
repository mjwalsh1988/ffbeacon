"use client";

/**
 * Turn a member's card renewal off or on, or move it to a smaller plan. A season
 * pass renewal that waits for monthly to stop is turned off here as well.
 *
 * What starts charges again, changes the next one or ends access at once is asked
 * about first.
 */

import { useId, useState } from "react";
import {
  changeMembershipPlanAction,
  setMembershipRenewalAction,
} from "@/app/admin/membership/actions";
import { MembershipConfirmDialog } from "./membership-confirm-dialog";
import { MembershipNoteField } from "./membership-note-field";
import {
  ActionStatus,
  ADMIN_BUTTON,
  ADMIN_FIELD,
  ADMIN_LABEL,
  useOrderAction,
} from "./order-action";

interface Question {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  go: () => void;
}

const ENDS_NOW =
  "The last card payment was declined, so turning this renewal off ends it at once, along with any grace days of access.";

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
    /** The last payment was declined, so turning it off ends grace access now. */
    declined: boolean;
    /** What an open chargeback has done to it, in words, or null. */
    hold?: string | null;
    /** A chargeback is open, or one was lost, so it cannot be turned on or changed. */
    locked?: boolean;
    /** Locked because one was lost, until the admin allows card payments again. */
    blocked?: boolean;
    /** Off for now and coming back by itself, so it can still be turned off for good. */
    held?: boolean;
    /** The renewal in words: plan, next charge and amount. */
    summary: string;
    smallerPlans: Array<{ value: string; label: string }>;
  } | null;
}) {
  const id = useId();
  const [plan, setPlan] = useState("");
  const [note, setNote] = useState("");
  const [question, setQuestion] = useState<Question | null>(null);
  const { run, pending, status, failed } = useOrderAction();
  const chosen = plan || renewal?.smallerPlans[0]?.value || "";
  const done = () => {
    setNote("");
    setPlan("");
  };

  const turn = (on: boolean, scope: "current" | "season" | "both") =>
    run(() => setMembershipRenewalAction({ userId, on, scope, note }), done);
  const turnOff = (scope: "current" | "both") => {
    if (!renewal?.declined) return turn(false, scope);
    setQuestion({
      title: "End the renewal now?",
      body: `${ENDS_NOW} The member is emailed.`,
      confirmLabel: "End it now",
      cancelLabel: "Leave it on",
      go: () => turn(false, scope),
    });
  };
  const canTurnOff =
    renewal !== null && (!renewal.off || renewal.stopping || renewal.held === true);
  const locked = renewal?.locked === true;
  // Nothing here can be changed, so nothing is asked for and no email is promised.
  const nothingLeft = renewal !== null && locked && !canTurnOff && !seasonRenewal;
  const offWords = renewal?.off && renewal.held ? "off for good" : "off";

  return (
    <div className="space-y-3 py-3">
      {!renewal && !seasonRenewal ? (
        <p className="text-sm text-ink-muted">This account has no card renewal.</p>
      ) : (
        <>
          {renewal && <p className="text-sm text-ink-muted">{renewal.summary}</p>}
          {renewal?.blocked && (
            <p className="text-sm">
              {canTurnOff
                ? "Card payments are off for this member, so this renewal can be turned off here but not turned on or changed."
                : "Card payments are off for this member, so this renewal cannot be turned back on."}
            </p>
          )}
          {renewal?.hold && <p className="text-sm">{renewal.hold}</p>}
          {seasonRenewal && <p className="text-sm text-ink-muted">{seasonRenewal}</p>}
          {renewal?.declined && <p className="text-sm">{ENDS_NOW}</p>}
          {!nothingLeft && (
            <>
              <p className="text-sm text-ink-muted">
                Each change here emails the member what changed, the next charge if there is one,
                and how to cancel.
              </p>
              <MembershipNoteField value={note} onChange={setNote} />
            </>
          )}
          <div className="flex flex-wrap gap-3">
            {renewal?.off && !renewal.stopping && !locked && (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  setQuestion({
                    title: "Turn renewal back on?",
                    body: "The member's card will be charged again on the next charge date. The member is emailed the date and the amount.",
                    confirmLabel: "Turn it back on",
                    cancelLabel: "Leave it off",
                    go: () => turn(true, "current"),
                  })
                }
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                Turn renewal back on
              </button>
            )}
            {canTurnOff && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turnOff("current")}
                className={`${ADMIN_BUTTON} min-h-11`}
              >
                {seasonRenewal ? `Turn monthly renewal ${offWords}` : `Turn renewal ${offWords}`}
              </button>
            )}
            {canTurnOff && seasonRenewal && (
              <button
                type="button"
                disabled={pending}
                onClick={() => turnOff("both")}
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
          {renewal && !locked && renewal.smallerPlans.length > 0 && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const label = renewal.smallerPlans.find((p) => p.value === chosen)?.label ?? chosen;
                setQuestion({
                  title: `Change the renewal to ${label}?`,
                  body: "The next charge will be for this plan. You cannot undo it here, but the member can keep their current plan from their membership page. The member is emailed the date and the amount.",
                  confirmLabel: "Change the plan",
                  cancelLabel: "Keep the current plan",
                  go: () =>
                    run(() => changeMembershipPlanAction({ userId, plan: chosen, note }), done),
                });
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
      <MembershipConfirmDialog
        open={question !== null}
        title={question?.title ?? ""}
        body={question?.body ?? ""}
        confirmLabel={question?.confirmLabel ?? ""}
        cancelLabel={question?.cancelLabel}
        onClose={() => setQuestion(null)}
        onConfirm={() => question?.go()}
      />
    </div>
  );
}
