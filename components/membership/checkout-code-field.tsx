"use client";

/**
 * "Have a code?" for a membership. The same shape as the review checkout's field,
 * but the form applies it, because a membership quote also depends on the plan,
 * the season and any credit. Applying is a button because it is rate limited.
 */

import { useEffect, useId, useRef, useState } from "react";

const BUTTON = "ss-btn ss-btn-outline ss-btn-sm min-h-11";

export function CheckoutCodeField({
  applied,
  message,
  invalid,
  pending,
  onApply,
  onRemove,
}: {
  applied: string;
  message: string;
  invalid: boolean;
  pending: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  // Only a check this field asked for. The same flag is up while a plan or an
  // add-on is priced, and that is not a code being checked.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!pending) setAsked(false);
  }, [pending]);
  const apply = () => {
    if (pending || code.trim() === "") return;
    setAsked(true);
    onApply(code);
  };

  return (
    <details className="border-t border-line py-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink">
        Have a code?
      </summary>
      <div className="mt-2 max-w-md">
        <label htmlFor={id} className="ss-field-label">
          Code
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            ref={inputRef}
            id={id}
            type="text"
            value={code}
            maxLength={24}
            autoCapitalize="characters"
            autoComplete="off"
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-status`}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              // Enter applies the code; it must not place the order.
              if (event.key === "Enter") {
                event.preventDefault();
                apply();
              }
            }}
            className="ss-field ss-fig min-w-0 flex-1 uppercase"
          />
          <button type="button" onClick={apply} aria-disabled={pending} className={BUTTON}>
            {pending ? "Checking" : "Apply"}
          </button>
          {applied && (
            <button
              type="button"
              onClick={() => {
                setCode("");
                // This button is about to go, and focus would go with it.
                inputRef.current?.focus();
                onRemove();
              }}
              className={BUTTON}
            >
              Remove
            </button>
          )}
        </div>
        <p id={`${id}-status`} role="status" className="mt-2 min-h-5 text-sm text-ink-muted">
          {pending && asked ? "Checking the code." : message}
        </p>
      </div>
    </details>
  );
}
