"use client";

/** Give an account access with no payment. Dates are Eastern calendar days. */

import { useId, useState } from "react";
import { grantMembershipAction } from "@/app/admin/membership/actions";
import { MembershipNoteField } from "./membership-note-field";
import {
  ActionStatus,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  useOrderAction,
} from "./order-action";

type Length = "month" | "year" | "season" | "until" | "custom";

export function MembershipGrantForm({
  userId,
  seasons,
}: {
  /** The account to grant; without it the form asks for an email address. */
  userId?: string;
  seasons: Array<{ year: number; label: string }>;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [length, setLength] = useState<Length>("month");
  const [seasonYear, setSeasonYear] = useState(seasons[0]?.year ?? 0);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [note, setNote] = useState("");
  const { run, pending, status, failed } = useOrderAction();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = {
      ...(userId ? { userId } : { email }),
      length,
      seasonYear,
      startsOn,
      endsOn,
      note,
    };
    run(
      () => grantMembershipAction(payload),
      () => setNote(""),
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3 py-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!userId && (
          <div>
            <label htmlFor={`${id}-email`} className={ADMIN_LABEL}>
              Account email
            </label>
            <input
              id={`${id}-email`}
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11`}
            />
          </div>
        )}
        <div>
          <label htmlFor={`${id}-length`} className={ADMIN_LABEL}>
            How long
          </label>
          <select
            id={`${id}-length`}
            value={length}
            onChange={(event) => setLength(event.target.value as Length)}
            className={`${ADMIN_FIELD} min-h-11`}
          >
            <option value="month">One month</option>
            <option value="year">One year</option>
            <option value="season">One season</option>
            <option value="until">Until a date</option>
            <option value="custom">Custom dates</option>
          </select>
        </div>
        {length === "season" && (
          <div>
            <label htmlFor={`${id}-season`} className={ADMIN_LABEL}>
              Season
            </label>
            <select
              id={`${id}-season`}
              value={seasonYear}
              onChange={(event) => setSeasonYear(Number(event.target.value))}
              className={`${ADMIN_FIELD} min-h-11`}
            >
              {seasons.map((season) => (
                <option key={season.year} value={season.year}>
                  {season.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {length === "custom" && (
          <div>
            <label htmlFor={`${id}-starts`} className={ADMIN_LABEL}>
              First day, Eastern
            </label>
            <input
              id={`${id}-starts`}
              type="date"
              required
              value={startsOn}
              onChange={(event) => setStartsOn(event.target.value)}
              className={`${ADMIN_FIELD} min-h-11`}
            />
          </div>
        )}
        {(length === "until" || length === "custom") && (
          <div>
            <label htmlFor={`${id}-ends`} className={ADMIN_LABEL}>
              Last day, Eastern, included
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
      <p className="text-sm text-ink-muted">
        {length === "custom"
          ? "Custom dates are used as typed and may not overlap access the account already has."
          : "Access starts when the account's current access ends, or now, and never before the paywall date."}
      </p>
      <button type="submit" disabled={pending} className={ADMIN_PRIMARY}>
        Grant free access
      </button>
      <ActionStatus status={status} failed={failed} />
    </form>
  );
}
