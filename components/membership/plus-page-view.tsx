import Link from "next/link";
import type { Route } from "next";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { FaqAccordion } from "@/components/faq-accordion";
import { faqPageJsonLd } from "@/components/tool-explainer";
import { serializeJsonLd } from "@/lib/json-ld";
import { boardBenefitSentence, GAME_PLAN_INCLUDES, mockBoardsSentence } from "@/lib/membership/copy";
import type { PlusPageModel } from "@/lib/membership/plus-page";
import { PlusPagePlans } from "./plus-page-plans";

const H2 = "ss-display text-[32px] text-ink sm:text-[40px]";

/** The /plus sales page (docs/beacon-plus-design.md section 1). */
export function PlusPageView({ model }: { model: PlusPageModel }) {
  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqPageJsonLd(model.faq)) }}
      />
      <PageBody flush>
        <PageMasthead
          eyebrow="Beacon Plus"
          title={
            <>
              Know what your team needs <span className="ss-mark">next</span>
            </>
          }
          titleLabel="Know what your team needs next"
          description={`Beacon Plus opens the Game Plan for every Sleeper team you run. It grades your roster against your own league, names the players to sell and keep, and builds trades you can send today.${
            model.boards ? ` ${boardBenefitSentence(model.boards.memberLimit)}` : ""
          }${model.mockBoards ? ` ${mockBoardsSentence(model.mockBoards.from)}` : ""}`}
          actions={
            model.member ? (
              <Link href={"/my-beacon/membership" as Route} className="ss-btn ss-btn-violet">
                Open your membership
              </Link>
            ) : (
              <>
                <a href="#plans-title" className="ss-btn ss-btn-violet">
                  See the plans
                </a>
                <Link href={"/plus/example" as Route} className="ss-btn ss-btn-outline">
                  Read an example
                </Link>
              </>
            )
          }
        >
          {model.mastheadLine && <p className="-mt-2 text-sm text-ink-muted">{model.mastheadLine}</p>}
        </PageMasthead>
      </PageBody>

      <div className="ss-page pb-24">
        <div className="ss-stack mt-8">
          <PlusPagePlans model={model} />

          <section aria-labelledby="includes-title" className="ss-section">
            <h2 id="includes-title" className={H2}>
              What is in a Game Plan
            </h2>
            <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
              One page for one team, built from your league&apos;s own rosters, scoring and values. A membership covers
              every team you run, in every league. Another manager's plan stays with that manager.
            </p>
            <ul role="list" className="mt-6 border-t border-line-soft">
              {GAME_PLAN_INCLUDES.map((row) => (
                <li
                  key={row.title}
                  className="border-b border-line-soft py-5 lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10"
                >
                  <h3 className="text-lg font-bold text-ink">{row.title}</h3>
                  <p className="text-[15px] leading-relaxed text-ink-muted">{row.text}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-ink-muted">
              {model.boards || model.mockBoards ? "" : "Game Plan is the first Beacon Plus feature. "}
              Anything we add to Beacon Plus later is included in every plan.
            </p>
          </section>

          {model.boards && (
            <section aria-labelledby="boards-title" id="ranking-boards" className="ss-section">
              <h2 id="boards-title" className={H2}>
                Up to {model.boards.memberLimit} ranking boards
              </h2>
              <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink">
                A ranking board is your own list of players, in your order. With Beacon Plus you can keep one for each
                league format and each position you rank, up to {model.boards.memberLimit}.{" "}
                {model.boards.from
                  ? `From ${model.boards.from} a free account has ${model.boards.freeLimit}.`
                  : `A free account has ${model.boards.freeLimit}.`}
              </p>
            </section>
          )}

          {model.mockBoards && (
            <section aria-labelledby="mock-drafts-title" id="mock-drafts" className="ss-section">
              <h2 id="mock-drafts-title" className={H2}>
                Your rankings in mock drafts
              </h2>
              <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink">
                A mock draft is a practice draft that does not count. Mock drafts are free with an account. With Beacon
                Plus you can use your own rankings, or a staff member&apos;s, as your player list.
                {model.mockBoards.from ? ` Until ${model.mockBoards.from}, every account can do this.` : ""}
              </p>
            </section>
          )}

          {model.reviewIncluded && (
            <section aria-labelledby="reviews-title" id="reviews" className="ss-section">
              <h2 id="reviews-title" className={H2}>
                The review that comes with it
              </h2>
              <div className="mt-4 max-w-[65ch] space-y-4 text-base leading-relaxed text-ink">
                <p>
                  A Game Plan is built by our model. A team review is written by a person who reads your roster and
                  answers your questions.
                </p>
                <p>{model.reviewIncluded}</p>
              </div>
            </section>
          )}

          <section aria-labelledby="questions-title" id="questions" className="ss-section">
            <h2 id="questions-title" className={`${H2} mb-6`}>
              Questions, answered
            </h2>
            <FaqAccordion items={model.faq} />
          </section>

          {model.close && (
            <section aria-labelledby="start-title" id="start" className="ss-section">
              <h2 id="start-title" className={H2}>
                Start with one month
              </h2>
              <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-ink">{model.close.text}</p>
              <Link
                href={(model.plans.find((p) => p.plan === "monthly")?.control?.href ?? "/plus/checkout?plan=monthly") as Route}
                className="ss-btn mt-4 w-full sm:w-auto"
              >
                Start monthly
              </Link>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
