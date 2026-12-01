"use client";

import { Eye, EyeOff } from "lucide-react";

/**
 * A labeled password input with a show or hide button. Shared by the account
 * password form and the reset password form. `describedBy` is a list of ids
 * (rules, status) the field points at with aria-describedby.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  visible,
  onToggleVisible,
  describedBy,
  minLength,
  trailingHint,
  invalid,
  inputRef,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  autoComplete: "current-password" | "new-password";
  visible: boolean;
  onToggleVisible: () => void;
  describedBy: string;
  minLength?: number;
  trailingHint?: React.ReactNode;
  /** Marks the field as the one at fault after a refused submit. */
  invalid?: boolean;
  /** Lets the form move focus to this field. */
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {/* Wrapping div is positioned so the eye toggle can overlay the
          right edge of the input without changing the input's box model.
          Padding-right on the input reserves space for the toggle. */}
      <div className="relative mt-2">
        <input
          ref={inputRef}
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid ? true : undefined}
          className="w-full rounded-card border border-line bg-base py-3 pl-3 pr-12 text-sm placeholder:text-ink-subtle focus:border-brand-purple focus:outline-none focus:ring-2 focus:ring-brand-purple/30"
        />
        <button
          type="button"
          onClick={onToggleVisible}
          aria-pressed={visible}
          aria-label={
            visible
              ? `Hide ${label.toLowerCase()}`
              : `Show ${label.toLowerCase()}`
          }
          aria-controls={id}
          className="absolute inset-y-0 right-0 inline-flex h-full w-11 items-center justify-center rounded-r-card text-ink-muted transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-cyan"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Eye aria-hidden="true" className="h-5 w-5" />
          )}
        </button>
      </div>
      {trailingHint}
    </div>
  );
}
