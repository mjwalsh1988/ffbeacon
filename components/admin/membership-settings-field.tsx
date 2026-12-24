"use client";

/**
 * One labeled membership setting: a text, date or choice control with its help
 * sentence and, when a save refused it, its error, both tied to the control.
 */

export const membershipFieldId = (name: string) => `membership-${name.replace(/\./g, "-")}`;

export function MembershipSettingsField({
  name,
  label,
  help,
  error,
  value,
  onChange,
  options,
  type = "text",
  inputMode,
}: {
  name: string;
  label: string;
  help: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  /** Given, the control is a select. */
  options?: ReadonlyArray<{ value: string; label: string }>;
  type?: "text" | "date";
  inputMode?: "numeric" | "decimal";
}) {
  const id = membershipFieldId(name);
  const shared = {
    id,
    name,
    value,
    className: "ss-field mt-1",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-help ${id}-error` : `${id}-help`,
  };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="ss-field-label">
        {label}
      </label>
      {options ? (
        <select {...shared} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input {...shared} type={type} inputMode={inputMode} onChange={(event) => onChange(event.target.value)} />
      )}
      <p id={`${id}-help`} className="mt-1 text-sm text-ink-muted">
        {help}
      </p>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-bold text-flare-ink">
          {error}
        </p>
      )}
    </div>
  );
}
