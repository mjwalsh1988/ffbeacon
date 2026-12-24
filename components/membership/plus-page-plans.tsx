import Link from "next/link";
import type { Route } from "next";
import { StatusChip } from "@/components/commerce/status-chip";
import type { PlusPageModel } from "@/lib/membership/plus-page";
import { PlanMonths } from "./plus-page-months";

const BODY = "text-[15px] leading-relaxed text-ink-muted";

/** The plans as ruled rows, so each one is heard whole before the next. */
export function PlusPagePlans({ model }: { model: PlusPageModel }) {
  return (
    <section id="plans" aria-labelledby="plans-title" className="ss-section">
      <h2 id="plans-title" tabIndex={-1} className="ss-display scroll-mt-24 text-[32px] text-ink sm:text-[40px]">
        Pick your dates
      </h2>
      {model.notice && <p className="mt-3 max-w-[65ch] text-base text-ink">{model.notice}</p>}
      {model.noPlans ? (
        <p className="mt-3 max-w-[65ch] text-base text-ink">{model.noPlans}</p>
      ) : (
        <>
          {model.plans.length > 1 && (
            <p className={`mt-3 max-w-[65ch] ${BODY}`}>
              {model.plans.length === 3 ? "All three plans" : "The plans"} open the same features. The difference is how
              long they last{model.reviewIncluded ? " and which team review comes with them" : ""}.
            </p>
          )}
          {model.accountNote && <p className="mt-3 max-w-[65ch] text-base text-ink">{model.accountNote}</p>}
          {model.offSale && <p className="mt-3 max-w-[65ch] text-base font-bold text-ink">{model.offSale}</p>}
          <div className="mt-6 border-t border-line">
            {model.plans.map((plan) => (
              <article
                key={plan.plan}
                className="border-b border-line-soft py-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_auto] lg:items-start lg:gap-x-10"
              >
                <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="ss-display text-[28px] text-ink sm:text-[32px]">{plan.name}</h3>
                    {plan.badge && <StatusChip chip={{ word: plan.badge, tone: "purple" }} />}
                  </div>
                  <p className="mt-2 text-ink">
                    <span className="ss-display text-[56px] tabular-nums">{plan.price}</span>{" "}
                    <span className="text-base text-ink-muted">{plan.unit}</span>
                  </p>
                  {plan.reductionLine && <p className="text-sm text-ink-muted">{plan.reductionLine}</p>}
                </div>
                <div className="mt-3 space-y-2 lg:col-start-2 lg:row-start-1 lg:mt-0">
                  <p className="text-lg font-bold text-ink">{plan.access}</p>
                  {plan.accessNote && <p className={BODY}>{plan.accessNote}</p>}
                  {plan.review && <p className={BODY}>{plan.review}</p>}
                  {plan.renewal && <p className={BODY}>{plan.renewal}</p>}
                </div>
                {plan.control && (
                  <div className="mt-4 lg:col-start-3 lg:row-start-1 lg:mt-0">
                    <Link
                      href={plan.control.href as Route}
                      className={`ss-btn w-full sm:w-auto ${plan.control.violet ? "ss-btn-violet" : "ss-btn-outline"}`}
                    >
                      {plan.control.label}
                    </Link>
                  </div>
                )}
                {plan.months.length > 0 && (
                  <div className="lg:col-start-2 lg:row-start-2">
                    <PlanMonths covered={plan.months} firstMonth={model.firstMonth} />
                  </div>
                )}
              </article>
            ))}
          </div>
          {model.manual && (
            <p className="mt-6 text-sm text-ink-muted">
              {model.manual.lead}
              <Link href={model.manual.href as Route} className="inline-flex min-h-11 items-center underline underline-offset-2">
                {model.manual.linkText}
              </Link>
              , one period at a time.
            </p>
          )}
        </>
      )}
    </section>
  );
}
