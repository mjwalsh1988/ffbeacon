"use client";

import { useNumberBox } from "@/lib/admin-number-box";

/** The id of a setting's input, from its path such as "limits.openRoomsPerMember". */
export function settingFieldId(path: string): string {
  return `mock-setting-${path.replaceAll(".", "-")}`;
}

export function SettingsNumberField({
  path,
  label,
  help,
  value,
  min,
  max,
  whole,
  error,
  groupErrorId,
  onChange,
}: {
  path: string;
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  whole: boolean;
  /** The server's words for what is wrong with this value. */
  error?: string;
  /** The id of a message about this box and its neighbors together. */
  groupErrorId?: string;
  onChange: (n: number) => void;
}) {
  const id = settingFieldId(path);
  const box = useNumberBox(value, onChange);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode={whole ? "numeric" : "decimal"}
        step={whole ? 1 : "any"}
        min={min}
        max={max}
        {...box}
        aria-invalid={error || groupErrorId ? true : undefined}
        aria-describedby={[error ? `${id}-error` : null, groupErrorId, `${id}-help`].filter(Boolean).join(" ")}
        className="ss-field mt-1 min-h-11 w-full"
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-bold text-flare-ink">
          {error}
        </p>
      )}
      <p id={`${id}-help`} className="mt-1 text-xs text-ink-subtle">
        {help} From {min} to {max}.
      </p>
    </div>
  );
}
