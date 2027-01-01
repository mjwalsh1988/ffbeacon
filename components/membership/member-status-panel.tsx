import type { Route } from "next";
import Link from "next/link";
import { StatusChip } from "@/components/commerce/status-chip";
import { Panel } from "@/components/dashboard-panel";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { boardBenefitSentence, mockBoardsSentence } from "@/lib/membership/copy";
import { hoursWords } from "@/lib/membership/default-settings";
import type { PlusPageModel } from "@/lib/membership/plus-page";
import { MemberCardButton } from "./member-card-button";
import { MemberResumeButton } from "./member-resume-button";
import type { MemberState, WaitingOrder } from "./member-state";

export function MemberStatusPanel({
  state,
  waitingOrder,
  monthlyPrice,
  paywallDate,
  canSell,
  suspended,
  canCancel,
  hasCardRenewal,
  activationHours,
  boardLimit = null,
  mockBoards = null,
}: {
  state: MemberState;
  waitingOrder: WaitingOrder | null;
  /** Already formatted; null when monthly is not sold. */
  monthlyPrice: string | null;
  /** Set while the paywall has not started. */
  paywallDate: string | null;
  canSell: boolean;
  suspended: boolean;
  /** The page has a cancel button for the renewal. */
  canCancel: boolean;
  /** A live renewal at Stripe whose card can still be charged. */
  hasCardRenewal: boolean;
  /** How long we allow ourselves to confirm PayPal and Venmo. */
  activationHours: number;
  /** A member's ranking board limit. Null while every account has the same limit. */
  boardLimit?: number | null;
  /** Ranking boards in mock drafts, when they are sold. */
  mockBoards?: PlusPageModel["mockBoards"];
}) {
  // A suspended account can stop its renewal and nothing else.
  const cardButton = hasCardRenewal && !suspended;
  const offer =
    canSell && (state.kind === "never" || state.kind === "ended" || state.kind === "refunded");
  return (
    <Panel eyebrow="Yours" title="Membership">
      {state.alert && (
        <div className="mb-4 border border-flare-ink px-4 py-3">
          {/* The button stays outside the alert, or its own changes read it again. */}
          <p id="membership-alert" role="alert" className="text-base leading-relaxed text-ink">
            {state.alert}
          </p>
          {cardButton && (
            <div className="mt-3">
              <MemberCardButton describedBy="membership-alert" />
            </div>
          )}
        </div>
      )}
      {state.tag && (
        <p className="mb-2">
          <StatusChip chip={state.tag} />
        </p>
      )}
      <p className="text-2xl font-bold text-ink">{state.sentence}</p>
      {state.detail && <p className="mt-2 text-base text-ink-muted">{state.detail}</p>}

      {state.dispute && (
        <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-ink">{state.dispute}</p>
      )}

      {state.kind === "manual-waiting" && waitingOrder && (
        <div className="mt-4">
          {waitingOrder.reportedAt ? (
            <p className="max-w-[65ch] text-base leading-relaxed text-ink">
              You told us you sent it on {day(waitingOrder.reportedAt)}. We confirm payments by
              hand, within {hoursWords(activationHours)}.{" "}
              {waitingOrder.laterStart
                ? `${waitingOrder.laterStart} We will email you when we confirm it.`
                : "Your access starts then and we will email you."}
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
          {/* Before the button, because pressing it asks nothing more. */}
          <p className="text-base text-ink">{state.resume.sentence}</p>
          <MemberResumeButton />
        </div>
      )}

      {/* A declined card already has its button in the alert above. */}
      {cardButton && !state.alert && (
        <div className="mt-4">
          <MemberCardButton quiet />
        </div>
      )}

      {suspended && (
        <p className="mt-6 text-base leading-relaxed text-ink">
          This account is suspended, so your plan cannot be changed here.
          {canCancel && " You can still cancel your renewal."}
        </p>
      )}

      {offer && (
        <div className="mt-4">
          {monthlyPrice && (
            <p className="max-w-[65ch] text-base leading-relaxed text-ink">
              Beacon Plus opens the Game Plan for every team you run, from {monthlyPrice} a
              month.{boardLimit === null ? "" : ` ${boardBenefitSentence(boardLimit)}`}
              {mockBoards ? ` ${mockBoardsSentence(mockBoards.from)}` : ""}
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
