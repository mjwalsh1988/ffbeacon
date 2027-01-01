/**
 * The Game Plan page for a signed-in reader without access, and for a member on
 * a team that is not theirs, or a reader whose membership could not be checked
 * (`member`), who are sold nothing. The one thing it takes from the reader's
 * real report is the overall grade. It sits inside LeagueShell, whose h1 is the
 * league, so headings here start at h2.
 */

import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { boardBenefitSentence, mockBoardsSentence } from "@/lib/membership/copy";
import type { LoadedGrade } from "@/lib/membership/locked-grade";
import type { LockedNotice } from "@/lib/membership/locked-notice";
import type { PlusPageModel } from "@/lib/membership/plus-page";
import { ExampleGamePlan } from "./example-game-plan";
import { GamePlanIncludes } from "./game-plan-includes";
import { LockedGradeText } from "./locked-grade-text";

export type LockedGrade =
  | LoadedGrade
  /** Being worked out. The rest of the page does not wait for it. */
  | { kind: "loading"; load: Promise<LoadedGrade> }
  /** No team matched the reader and none was asked for. */
  | { kind: "pick"; action: string; username: string | null; teams: { rosterId: number; name: string }[] }
  | { kind: "no-coverage" };

/** Why this team's plan does not open for a reader who has, or may have, Beacon Plus. */
export type MemberLock =
  /** A read failed, so we do not know whether they are a member. */
  | { kind: "unchecked" }
  /** A read failed, so we do not know which team is theirs. */
  | { kind: "team-unread" }
  /** Someone else's team. The link is to the member's own team here, when they have one. */
  | { kind: "other-team"; ownHref: string | null }
  /** No Sleeper account is saved, so we cannot tell which team is theirs. */
  | { kind: "unknown-team" };

const TEXT_LINK = "inline-flex min-h-11 items-center text-[15px] text-ink underline underline-offset-4";

export function LockedGamePlan({
  teamName,
  leagueName,
  teamCount,
  own,
  grade,
  monthlyPrice,
  notice,
  draftLine,
  member = null,
  boardLimit = null,
  mockBoards = null,
}: {
  teamName: string;
  leagueName: string;
  teamCount: number;
  /** The team is the reader's own. */
  own: boolean;
  grade: LockedGrade;
  monthlyPrice: string | null;
  notice: LockedNotice;
  /** True where draft capital is graded (dynasty): adds the picks and age sentence. */
  draftLine: boolean;
  /** Set for a reader who has, or may have, Beacon Plus. */
  member?: MemberLock | null;
  /** A member's ranking board limit. Null while every account has the same limit. */
  boardLimit?: number | null;
  /** Ranking boards in mock drafts, when they are sold. */
  mockBoards?: PlusPageModel["mockBoards"];
}) {
  const picking = grade.kind === "pick";
  const about = { teamName, leagueName, teamCount, own };
  const buyLabel = notice?.kind === "ended" ? "Start Beacon Plus again" : "Get Beacon Plus";
  return (
    <div className="mt-6">
      <section aria-labelledby="locked-title">
        <p className="ss-kicker">Game Plan, part of Beacon Plus</p>
        <h2 id="locked-title" className="ss-display mt-2 break-words text-[clamp(36px,4.5vw,52px)] text-ink">
          {picking ? "Game Plan" : teamName}
        </h2>

        {(grade.kind === "grade" || grade.kind === "none" || grade.kind === "empty") && (
          <LockedGradeText grade={grade} {...about} />
        )}
        {grade.kind === "loading" && (
          // The live region stays put, so the grade is announced once when it arrives.
          <div aria-live="polite">
            <Suspense fallback={<p className="mt-3 text-[17px] text-ink">Working out this team&apos;s grade.</p>}>
              <AwaitedGrade load={grade.load} {...about} />
            </Suspense>
          </div>
        )}
        {grade.kind === "no-coverage" && (
          <p className="mt-3 max-w-[65ch] text-[17px] text-ink">
            We do not have values for this league&apos;s format yet, so there is no Game Plan to open here.
          </p>
        )}
        {grade.kind === "pick" && (
          <form action={grade.action} method="get" className="mt-3 flex flex-wrap items-end gap-3">
            <p className="w-full text-[17px] text-ink">{member ? "Pick a team to see its grade." : "Pick your team to see its grade."}</p>
            {grade.username && <input type="hidden" name="username" value={grade.username} />}
            <label className="min-w-0 flex-1 basis-56 sm:max-w-md">
              <span className="ss-label block text-ink-subtle">{member ? "Team" : "Your team"}</span>
              <select name="roster" className="mt-1 min-h-11 w-full border border-line bg-ground px-3 text-base text-ink">
                {grade.teams.map((t) => (
                  <option key={t.rosterId} value={t.rosterId}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="ss-btn ss-btn-outline">
              Show grade
            </button>
          </form>
        )}

        {member && <MemberLockNote member={member} teamName={picking ? null : teamName} />}
        {!member && grade.kind !== "no-coverage" && notice?.kind === "ended" && (
          <p className="mt-3 text-[17px] text-ink">Your membership ended on {notice.through}.</p>
        )}
        {!member && grade.kind !== "no-coverage" && (
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            {notice?.kind === "unread" ? (
              <p className="max-w-[65ch] text-[17px] leading-relaxed text-ink">
                We could not check your orders and membership right now. Reload the page.
              </p>
            ) : notice?.kind === "pending" ? (
              <>
                <p className="max-w-[65ch] text-[15px] text-ink">
                  We have your order {notice.orderNumber}. We confirm PayPal and Venmo by hand, within{" "}
                  {notice.withinHours === 1 ? "1 hour" : `${notice.withinHours} hours`}.
                </p>
                <Link href={`/my-beacon/orders/${notice.orderId}` as Route} className={TEXT_LINK}>
                  Open your order
                </Link>
              </>
            ) : notice?.kind === "between" ? (
              <>
                <p className="text-[15px] text-ink">Your season pass starts on {notice.startsOn}.</p>
                <Link href={"/plus" as Route} className="ss-btn ss-btn-outline">
                  Get access before then
                </Link>
              </>
            ) : (
              <>
                <Link href={"/plus" as Route} className="ss-btn ss-btn-violet">
                  {buyLabel}
                </Link>
                <span className="text-sm text-ink-muted">
                  {monthlyPrice
                    ? `From ${monthlyPrice} a month by card or bank. It renews each month until you cancel.`
                    : "A plan paid by card or bank renews until you cancel."}
                </span>
              </>
            )}
            <a href="#example-title" className={TEXT_LINK}>
              Read an example first
            </a>
          </div>
        )}
      </section>

      {grade.kind !== "no-coverage" && (
        <>
          <ExampleGamePlan />
          <GamePlanIncludes draftLine={draftLine} />
          {/* A member, and a reader whose order is or may be waiting, are not asked to buy. */}
          {!member && notice?.kind !== "pending" && notice?.kind !== "unread" && (
            <section aria-labelledby="open-title" className="ss-section mt-10">
              <h2 id="open-title" className="ss-display break-words text-[32px] text-ink sm:text-[40px]">
                {picking ? "Open your Game Plan" : `Open ${teamName}'s Game Plan`}
              </h2>
              <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
                {monthlyPrice
                  ? `Beacon Plus is ${monthlyPrice} a month by card or bank and renews until you cancel. It covers every team you run, in every league.`
                  : "Beacon Plus covers every team you run, in every league."}
                {boardLimit === null ? "" : ` ${boardBenefitSentence(boardLimit)}`}
                {mockBoards ? ` ${mockBoardsSentence(mockBoards.from)}` : ""}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                {notice?.kind === "between" ? (
                  <Link href={"/plus" as Route} className="ss-btn ss-btn-outline">
                    Get access before then
                  </Link>
                ) : (
                  <Link href={"/plus" as Route} className="ss-btn">
                    {buyLabel}
                  </Link>
                )}
                <Link href={"/plus#plans-title" as Route} className={TEXT_LINK}>
                  Compare the three plans
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

async function AwaitedGrade({
  load,
  ...about
}: { load: Promise<LoadedGrade> } & Omit<Parameters<typeof LockedGradeText>[0], "grade">) {
  return <LockedGradeText grade={await load} {...about} />;
}

/** What a member, or a reader who may be one, reads in place of the offer. */
function MemberLockNote({ member, teamName }: { member: MemberLock; teamName: string | null }) {
  if (member.kind === "unchecked") {
    return (
      <p className="mt-5 max-w-[65ch] text-[17px] leading-relaxed text-ink">
        We could not check your membership right now. Reload the page.
      </p>
    );
  }
  if (member.kind === "team-unread") {
    return (
      <p className="mt-5 max-w-[65ch] text-[17px] leading-relaxed text-ink">
        You have Beacon Plus, and it opens the Game Plan for every team you run. We could not check which team in this
        league is yours right now. Reload the page.
      </p>
    );
  }
  if (member.kind === "unknown-team") {
    return (
      <div className="mt-5">
        <p className="max-w-[65ch] text-[17px] leading-relaxed text-ink">
          You have Beacon Plus, and it opens the Game Plan for every team you run. We could not tell which team in this
          league is yours. Check that your Sleeper username is saved in My Beacon, then reload this page.
        </p>
        <Link href={"/my-beacon/sleeper-leagues" as Route} className="ss-btn ss-btn-violet mt-3">
          Link your Sleeper account
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-5">
      <p className="max-w-[65ch] text-[17px] leading-relaxed text-ink">
        You have Beacon Plus, and it opens the Game Plan for every team you run.{" "}
        {teamName ? `The full plan for ${teamName} is for that team's manager.` : "Other plans are for each team's manager."}
        {member.ownHref ? "" : " The Sleeper account saved in My Beacon does not run a team in this league."}
      </p>
      {member.ownHref ? (
        <Link href={member.ownHref as Route} className="ss-btn ss-btn-violet mt-3">
          Open your own Game Plan
        </Link>
      ) : (
        <Link href={"/my-beacon/sleeper-leagues" as Route} className={`mt-1 ${TEXT_LINK}`}>
          Check your Sleeper account in My Beacon
        </Link>
      )}
    </div>
  );
}
