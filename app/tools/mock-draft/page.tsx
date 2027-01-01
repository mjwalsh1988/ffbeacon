/**
 * /tools/mock-draft: what a mock draft room is and the ways into one (design
 * spec section 16). Public and indexed while the switch is on, and a 404 while it
 * is off. It opens no room, because opening one joins the reader to it. A member's
 * own list is read by their browser (my-drafts.tsx), never while this is drawn.
 */

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { ComputerExplainer } from "@/components/mock-draft/computer-explainer";
import { gradesOn } from "@/components/mock-draft/grades-on";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import { isMockDraftEnabled, requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { TEAM_COUNT_OPTIONS } from "@/lib/mock-draft/types";
import { pageShareMetadata } from "@/lib/page-og";
import { JoinForm } from "./join-form";
import { MyDrafts } from "./my-drafts";
import { RoomFeatures } from "./room-features";
import { SampleBoard } from "./sample-board";

export const dynamic = "force-dynamic";

const PATH = "/tools/mock-draft";
const TITLE = "Dynasty Mock Draft Room";
const DESCRIPTION =
  "Run a live dynasty startup mock draft with friends or computer teams, ranked by FF Beacon values that update every morning.";

export async function generateMetadata(): Promise<Metadata> {
  if (!(await isMockDraftEnabled())) return {};
  return {
    alternates: { canonical: PATH },
    title: TITLE,
    description: DESCRIPTION,
    ...pageShareMetadata({ key: "mock-draft", title: TITLE, description: DESCRIPTION, path: PATH }),
  };
}

const STEPS: readonly (readonly [string, string])[] = [
  ["Set up the room", "Choose the format, size and clock."],
  ["Share the link", "Friends sign in and take a team."],
  ["Draft", "Everyone sees each pick right away."],
];
const GRADE_STEP = ["See your grade", "Every team gets a grade. Yours comes with a picture to share."] as const;
/** While grades are switched off, or the switch cannot be read. */
const RESULTS_STEP = ["See the results", "Look back at every pick and copy a picture to share."] as const;

const TERMS: readonly (readonly [string, string])[] = [
  [
    "Dynasty startup",
    "The first draft of a dynasty league, where you keep your players from one season to the next.",
  ],
  [
    "3RR",
    "Third round reversal. Round 3 runs in the same order as round 2, then the draft goes back and forth as usual.",
  ],
  ["ADP", "Average draft position: the average spot where a player is drafted."],
  ["Beat rate", "How often a player scored at least what he was projected to score."],
  ["Superflex", "A starting spot that takes a quarterback, running back, wide receiver or tight end."],
];

const H2 = "ss-display text-[32px] text-ink sm:text-[40px]";

export default async function MockDraftLandingPage() {
  // A failed read throws. "Not found" would tell a search engine that the page is gone.
  if (!(await requireMockDraftSettings()).feature.enabled) notFound();
  const [{ state }, graded] = await Promise.all([readerAccess(), gradesOn()]);
  const guest = state === "guest";
  const startHref = (guest ? "/login?next=%2Fmock-draft%2Fnew" : "/mock-draft/new") as Route;

  const jsonLd = webApplicationJsonLd({
    name: TITLE,
    description: DESCRIPTION,
    url: PATH,
    category: "SportsApplication",
  });

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PageBody>
        <div className="grid items-center gap-x-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
          <PageMasthead
            eyebrow="Tools"
            title="Mock draft with friends or on your own"
            description="Draft a dynasty startup in a live room. The computer runs any team nobody takes."
            chips={[{ label: "Free" }, { label: `${Math.min(...TEAM_COUNT_OPTIONS)} to ${Math.max(...TEAM_COUNT_OPTIONS)} teams` }]}
            actions={
              <>
                <Link href={startHref} prefetch={false} className="ss-btn ss-btn-lamp">
                  Start a mock draft
                </Link>
                <a href="#how" className="ss-btn ss-btn-outline">
                  How it works
                </a>
              </>
            }
          />
          <SampleBoard graded={graded} />
        </div>

        <div className="ss-stack mt-12 md:mt-16">
          {state === "active" && <MyDrafts />}

          <section
            aria-labelledby="mock-join"
            className="ss-form-box grid gap-x-12 gap-y-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <div>
              <h2 id="mock-join" className={H2}>
                Join a room
              </h2>
              {guest && <p className="mt-2 text-ink-muted">You need a free account to draft.</p>}
            </div>
            <JoinForm />
          </section>

          <section id="how" aria-labelledby="mock-how" className="scroll-mt-20">
            <h2 id="mock-how" className={H2}>
              How it works
            </h2>
            {/* Safari can drop a list drawn without markers. */}
            <ol role="list" className="mt-5 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
              {[...STEPS, graded ? GRADE_STEP : RESULTS_STEP].map(([title, body], index) => (
                <li key={title} className="flex gap-4 border-t border-line py-5 lg:flex-col lg:gap-3">
                  <span className="ss-display w-10 shrink-0 text-5xl text-accent lg:text-[64px]">
                    {index + 1}
                  </span>{" "}
                  <span className="min-w-0">
                    <span className="block text-lg font-bold text-ink">{title}</span>{" "}
                    <span className="mt-1 block text-ink-muted">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <RoomFeatures graded={graded} />

          <ComputerExplainer kind="dynasty-startup" />

          <section aria-labelledby="mock-terms">
            <h2 id="mock-terms" className={H2}>
              Good to know
            </h2>
            <dl className="mt-5 grid gap-x-12 md:grid-cols-2">
              {TERMS.map(([term, meaning]) => (
                <div key={term} className="border-t border-line-soft py-4">
                  <dt className="text-lg font-bold text-ink">{term}</dt>
                  <dd className="mt-1 text-ink-muted">{meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </PageBody>
    </main>
  );
}
