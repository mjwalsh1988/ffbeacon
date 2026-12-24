"use client";

import { membershipFieldId } from "./membership-settings-field";

/** One on or off membership setting with its help sentence. */
export function MembershipSettingsToggle({
  name,
  label,
  help,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = membershipFieldId(name);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2.5 font-bold text-ink">
        <input
          id={id}
          name={name}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={`${id}-help`}
          className="h-5 w-5 shrink-0 accent-violet"
        />
        {label}
      </label>
      <p id={`${id}-help`} className="text-sm text-ink-muted">
        {help}
      </p>
    </div>
  );
}
