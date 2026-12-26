"use client";

/**
 * The plan radios. The whole label is the radio's name: plan, price, dates, review.
 * When a code expires is said once under them, and describes the group.
 */

import { useId } from "react";
import { CHOICE, Fieldset } from "@/components/commerce/checkout-parts";
import type { MembershipPlan } from "@/lib/membership/types";
import type { PlanChoice } from "./checkout-copy";

export function CheckoutPlanField({
  number,
  choices,
  codeLife,
  plan,
  onPick,
}: {
  number: string;
  choices: PlanChoice[];
  codeLife: string;
  plan: MembershipPlan;
  onPick: (plan: MembershipPlan) => void;
}) {
  const lifeId = useId();
  const givesCode = choices.some((choice) => choice.givesCode);
  return (
    <Fieldset number={number} title="Plan" describedBy={givesCode ? lifeId : undefined}>
      <div className="grid gap-3">
        {choices.map((choice) => (
          <label key={choice.plan} className={CHOICE}>
            <input
              type="radio"
              name="plan"
              value={choice.plan}
              checked={plan === choice.plan}
              onChange={() => onPick(choice.plan)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-violet"
            />
            <span className="min-w-0">
              <span className="block font-bold text-ink">{choice.title}</span>
              <span className="block text-sm text-ink-muted">{choice.access}</span>
              {choice.review && <span className="block text-sm text-ink-muted">{choice.review}</span>}
            </span>
          </label>
        ))}
      </div>
      {givesCode && (
        <p id={lifeId} className="mt-3 text-sm text-ink-muted">
          {codeLife}
        </p>
      )}
    </Fieldset>
  );
}
