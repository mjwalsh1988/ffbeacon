"use client";

/** Add free time after the member's last period. */

import { useId, useState } from "react";
import { extendMembershipAction } from "@/app/admin/membership/actions";
import { MembershipNoteField } from "./membership-note-field";
import {
  ActionStatus,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  useOrderAction,
} from "./order-action";

export function MembershipExtendForm({
  userId,
  currentEnd,
  renewalOn,
}: {
  userId: string;
  /** The last period's end in Eastern words; null when there is nothing to extend. */
  currentEnd: string | null;
  renewalOn: boolean;
}) {
  const id = useId();
  const [by, setBy] = useState<"days" | "date">("days");
  const [days, setDays] = useState("7");
  const [endsOn, setEndsOn] = useState("");
  const [note, setNote] = useState("");
  const { run, pending, status, failed } = useOrderAction();

  if (renewalOn) {
    return (
      <p className="py-3 text-sm text-ink-muted">
        This member&apos;s card renewal is on, and extending would not move the charge date. Use
        Grant free access instead: it adds a free period after the current one.
      </p>
    );
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    run(
      () =>
        extendMembershipAction({
          userId,
          by,
          days: days.trim() ? Number(days) : undefined,
          endsOn,
          note,
        }),
      () => setNote(""),
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3 py-3">
      <p className="text-sm text-ink-muted">
        {currentEnd
          ? `Access now runs to ${currentEnd}. The extra time is added after it as a free period.`
          : "There is no current or coming access to extend."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor={`${id}-by`} className={ADMIN_LABEL}>
            Extend by
          </label>
          <select
            id={`${id}-by`}
            value={by}
            onChange={(event) => setBy(event.target.value as "days" | "date")}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="days">A number of days</option>
            <option value="date">A new last day</option>
          </select>
        </div>
        {by === "days" ? (
          <div>
            <label htmlFor={`${id}-days`} className={ADMIN_LABEL}>
              Days to add
            </label>
            <input
              id={`${id}-days`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1100}
              required
              value={days}
              onChange={(event) => setDays(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11 font-mono`}
            />
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-ends`} className={ADMIN_LABEL}>
              New last day, Eastern, included
            </label>
            <input
              id={`${id}-ends`}
              type="date"
              required
              value={endsOn}
              onChange={(event) => setEndsOn(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11`}
            />
          </div>
        )}
      </div>
      <MembershipNoteField value={note} onChange={setNote} />
      <button type="submit" disabled={pending || !currentEnd} className={ADMIN_PRIMARY}>
        Extend access
      </button>
      <ActionStatus status={status} failed={failed} />
    </form>
  );
}
