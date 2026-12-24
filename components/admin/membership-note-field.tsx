"use client";

import { useId } from "react";
import { ADMIN_FIELD, ADMIN_LABEL } from "./order-action";

/** The optional admin note every membership change takes. */
export function MembershipNoteField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={ADMIN_LABEL}>
        Note for the history, optional. The member never sees it.
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={2000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={ADMIN_FIELD}
      />
    </div>
  );
}
