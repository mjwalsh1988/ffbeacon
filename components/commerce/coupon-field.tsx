"use client";

/**
 * "Have a code?" A disclosure holding one input and one button. The result is
 * announced in a status region inside the disclosure. Applying is a button rather
 * than a keystroke because the preview is rate limited.
 */

import { useId, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { previewCouponAction } from "@/app/actions/commerce";
import { formatMoney } from "@/lib/commerce/constants";

export type AppliedCoupon = { code: string; discountCents: number; amountCents: number };

const BUTTON =
  "ss-btn ss-btn-outline ss-btn-sm";

export function CouponField({
  productSlug,
  applied,
  onApply,
}: {
  productSlug: string;
  applied: AppliedCoupon | null;
  onApply: (coupon: AppliedCoupon | null) => void;
}) {
  const inputId = useId();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const apply = () => {
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof previewCouponAction>>;
      try {
        result = await previewCouponAction(productSlug, code);
      } catch (err) {
        unstable_rethrow(err);
        setMessage("The code could not be checked. Try again in a moment.");
        return;
      }
      if (result.ok) {
        onApply({
          code: result.code,
          discountCents: result.discountCents,
          amountCents: result.amountCents,
        });
        setMessage("");
      } else {
        onApply(null);
        setMessage(result.message);
      }
    });
  };

  const remove = () => {
    onApply(null);
    setCode("");
    setMessage("Code removed.");
  };

  // Read from the applied code, so it goes when the form drops the code itself.
  const appliedLine = applied
    ? `${applied.code} applied: ${formatMoney(applied.discountCents)} off. New total ${formatMoney(applied.amountCents)}.`
    : "";

  return (
    <details className="border-t border-line py-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink">
        Have a code?
      </summary>
      <div className="mt-2 max-w-md">
        <label htmlFor={inputId} className="ss-field-label">
          Code
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id={inputId}
            type="text"
            value={code}
            maxLength={24}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => setCode(event.target.value)}
            className="ss-field ss-fig min-w-0 flex-1 uppercase"
          />
          <button
            type="button"
            onClick={apply}
            disabled={pending || code.trim() === ""}
            className={BUTTON}
          >
            {pending ? "Checking..." : "Apply"}
          </button>
          {applied && (
            <button type="button" onClick={remove} className={BUTTON}>
              Remove
            </button>
          )}
        </div>
        <p role="status" className="mt-2 min-h-5 text-sm text-ink-muted">
          {message || appliedLine}
        </p>
      </div>
    </details>
  );
}
