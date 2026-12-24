import type { Route } from "next";
import Link from "next/link";
import { StatusChip } from "@/components/commerce/status-chip";
import { Panel } from "@/components/dashboard-panel";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { MEMBER_STATUS_ID } from "./member-announcer";
import { MemberResumeButton } from "./member-resume-button";
import type { MemberState, WaitingOrder } from "./member-state";

const TEXT_LINK =
  "inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function MemberStatusPanel({
  state,
  waitingOrder,
  monthlyPrice,
  paywallDate,
  canSell,
  suspended,
}: {
  state: MemberState;
  waitingOrder: WaitingOrder | null;
  /** Already formatted; null when monthly is not sold. */
  monthlyPrice: string | null;
  /** Set while the paywall has not started. */
  paywallDate: string | null;
  canSell: boolean;
  suspended: boolean;
}) {
  const offer =
    canSell && (state.kind === "never" || state.kind === "ended" || state.kind === "refunded");
  return (
    <Panel eyebrow="Yours" title="Membership">
      {state.alert && (
        <div role="alert" className="mb-4 border border-flare-ink px-4 py-3">
          <p className="text-base leading-relaxed text-ink">{state.alert}</p>
          <p className="text-base leading-relaxed text-ink">
            To use a different card,{" "}
            <Link href="/contact" className={TEXT_LINK}>
              contact us
            </Link>
            .
          </p>
        </div>
      )}
      {state.tag && (
        <p className="mb-2">
          <StatusChip chip={state.tag} />
        </p>
      )}
      <p id={MEMBER_STATUS_ID} tabIndex={-1} className="text-2xl font-bold text-ink">
        {state.sentence}
      </p>
      {state.detail && <p className="mt-2 text-base text-ink-muted">{state.detail}</p>}

      {state.kind === "manual-waiting" && waitingOrder && (
        <div className="mt-4">
          {waitingOrder.reportedAt ? (
            <p className="max-w-[65ch] text-base leading-relaxed text-ink">
              You told us you sent it on {day(waitingOrder.reportedAt)}. We confirm payments by
              hand, within 24 hours. Your access starts then and we will email you.
            </p>
          ) : (
            <Link
              href={`/my-beacon/orders/${waitingOrder.id}` as Route}
              className="ss-btn ss-btn-violet"
            >
              Finish your payment
            </Link>
          )}
        </div>
      )}

      {state.facts && (
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
          {state.facts.map((fact) => (
            <div key={fact.label}>
              <dt className="ss-label text-ink-subtle">{fact.label}</dt>
              <dd className="mt-1 text-base text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {state.resume && !suspended && (
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <MemberResumeButton />
          <p className="text-base text-ink">{state.resume.sentence}</p>
        </div>
      )}

      {suspended && (
        <p className="mt-6 text-base leading-relaxed text-ink">
          This account is suspended, so your membership cannot be changed here. To stop a renewal,{" "}
          <Link href="/contact" className={TEXT_LINK}>
            contact us
          </Link>
          .
        </p>
      )}

      {offer && (
        <div className="mt-4">
          {monthlyPrice && (
            <p className="max-w-[65ch] text-base leading-relaxed text-ink">
              Beacon Plus opens the Game Plan for every league on your account, from {monthlyPrice} a
              month.
            </p>
          )}
          {paywallDate && (
            <p className="mt-2 text-base text-ink">
              Game Plan is free for everyone until {paywallDate}.
            </p>
          )}
          <Link href={"/plus" as Route} className="ss-btn ss-btn-violet mt-4">
            See the plans
          </Link>
        </div>
      )}
    </Panel>
  );
}
