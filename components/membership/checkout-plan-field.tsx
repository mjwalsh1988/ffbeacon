"use client";

/** The plan radios. The whole label is the radio's name: plan, price, dates, review. */

import { CHOICE, Fieldset } from "@/components/commerce/checkout-parts";
import type { MembershipPlan } from "@/lib/membership/types";
import type { PlanChoice } from "./checkout-copy";

export function CheckoutPlanField({
  number,
  choices,
  plan,
  onPick,
  note,
}: {
  number: string;
  choices: PlanChoice[];
  plan: MembershipPlan;
  onPick: (plan: MembershipPlan) => void;
  /** Said in place of a plan that cannot be switched to yet. */
  note: { title: string; text: string } | null;
}) {
  return (
    <Fieldset number={number} title="Plan">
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
      {note && (
        <div className="mt-4">
          <h3 className="text-base font-bold text-ink">{note.title}</h3>
          <p className="mt-1 text-sm text-ink-muted">{note.text}</p>
        </div>
      )}
    </Fieldset>
  );
}
