"use client";

/**
 * What happens to a monthly card renewal when a season pass is bought before the
 * season. Required, and nothing is preselected. Each radio's name is the choice,
 * and its description says every date and charge.
 */

import { useId, type RefObject } from "react";
import { CHOICE, Fieldset } from "@/components/commerce/checkout-parts";
import { formatEasternLongDate } from "@/lib/datetime";
import {
  MONTHLY_CHOICE_TITLE,
  monthlyChoiceText,
  type MonthlyChoice,
  type MonthlySwitch,
} from "@/lib/membership/season-switch";

const CHOICES: MonthlyChoice[] = ["month-end", "until-season"];

export function CheckoutMonthlyField({
  number,
  monthly,
  manual,
  choice,
  error,
  firstRef,
  onChange,
}: {
  number: string;
  monthly: MonthlySwitch;
  /** Paying with PayPal or Venmo: monthly only stops once we confirm it. */
  manual: boolean;
  choice: MonthlyChoice | null;
  /** Says that nothing is picked; empty when there is nothing to say. */
  error: string;
  /** The first choice, which takes focus when the form is sent without one. */
  firstRef: RefObject<HTMLInputElement | null>;
  onChange: (choice: MonthlyChoice) => void;
}) {
  const id = useId();
  return (
    <Fieldset number={number} title="Your monthly plan">
      <p className="mb-3 text-base text-ink">
        {`Your season pass starts ${formatEasternLongDate(monthly.seasonStartsAt)}, and your monthly plan renews before then. Pick what happens to it.`}
      </p>
      {/* No live region: focus goes to the first choice, which reads it. */}
      {error && (
        <p
          id={`${id}-error`}
          className="mb-3 border border-flare-ink px-4 py-3 text-sm font-semibold text-ink"
        >
          {error}
        </p>
      )}
      <div className="grid gap-3">
        {CHOICES.map((value, index) => (
          <label key={value} className={CHOICE}>
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name="monthlyChoice"
              value={value}
              required
              checked={choice === value}
              onChange={() => onChange(value)}
              aria-labelledby={`${id}-${value}`}
              aria-describedby={`${error ? `${id}-error ` : ""}${id}-${value}-text`}
              className="mt-0.5 h-5 w-5 shrink-0 accent-violet"
            />
            <span className="min-w-0">
              <span id={`${id}-${value}`} className="block font-bold text-ink">
                {MONTHLY_CHOICE_TITLE[value]}
              </span>
              <span id={`${id}-${value}-text`} className="mt-1 block text-sm text-ink">
                {monthlyChoiceText(value, monthly, manual)}
              </span>
            </span>
          </label>
        ))}
      </div>
    </Fieldset>
  );
}
