/**
 * The Game Plan page for a signed-in reader without access, and for a member on
 * a team that is not theirs (`member`), who is sold nothing. The one thing it
 * takes from the reader's real report is the overall grade. It sits inside
 * LeagueShell, whose h1 is the league, so headings here start at h2.
 */

import Link from "next/link";
import type { Route } from "next";
import type { LockedNotice } from "@/lib/membership/locked-notice";
import { ExampleGamePlan } from "./example-game-plan";
import { GamePlanIncludes } from "./game-plan-includes";

export type LockedGrade =
  | { kind: "grade"; overall: number }
  /** No stored grade, and none could be worked out just now. */
  | { kind: "none" }
  /** No team matched the reader and none was asked for. */
  | { kind: "pick"; action: string; username: string | null; teams: { rosterId: number; name: string }[] }
  | { kind: "empty" }
  | { kind: "no-coverage" };

/** Why a member cannot open this team's plan. */
export type MemberLock =
  /** Someone else's team. The link is to the member's own team here, when they have one. */
  | { kind: "other-team"; ownHref: string | null }
  /** We could not tell which team is theirs. */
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
}: {
  teamName: string;
  leagueName: string;
  teamCount: number;
  /** The team is the reader's own. */
  own: boolean;
  grade: LockedGrade;
  monthlyPrice: string | null;
  notice: LockedNotice;
  /** Dynasty and keeper leagues also cover picks and age. */
  draftLine: boolean;
  /** Set for a reader who has Beacon Plus. */
  member?: MemberLock | null;
}) {
  const picking = grade.kind === "pick";
  const buyLabel = notice?.kind === "ended" ? "Start Beacon Plus again" : "Get Beacon Plus";
  return (
    <div className="mt-6">
      <section aria-labelledby="locked-title">
        <p className="ss-kicker">Game Plan, part of Beacon Plus</p>
        <h2 id="locked-title" className="ss-display mt-2 break-words text-[clamp(36px,4.5vw,52px)] text-ink">
          {picking ? "Game Plan" : teamName}
        </h2>

        {grade.kind === "grade" && (
          <>
            <p className="mt-3">
              <span className="ss-label">Overall grade: </span>
              <span className="ss-display mx-1 text-[clamp(56px,6vw,76px)] text-ink">{grade.overall.toFixed(1)}</span>
              <span className="ss-label"> out of 10</span>
            </p>
            <p className="mt-2 max-w-[65ch] text-[17px] leading-relaxed text-ink">
              {own ? "This is your real grade." : `This is the real grade for ${teamName}.`} It measures{" "}
              {own ? "your" : "the"} roster against the other {teamCount - 1} teams in {leagueName}.
            </p>
            <p className="mt-2 text-[15px] text-ink-muted">The rest of the Game Plan says why, and what to do about it.</p>
          </>
        )}
        {grade.kind === "none" && (
          <p className="mt-3 max-w-[65ch] text-[17px] text-ink">
            We do not have a grade for this team yet. Reload the page to try again.
          </p>
        )}
        {grade.kind === "empty" && (
          <p className="mt-3 text-[17px] text-ink">This team has no players yet, so it has no grade.</p>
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
            {notice?.kind === "pending" ? (
              <>
                <p className="max-w-[65ch] text-[15px] text-ink">
                  We have your order {notice.orderNumber}. We confirm PayPal and Venmo by hand, within 24 hours.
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
                    ? `From ${monthlyPrice} a month by card. It renews each month until you cancel.`
                    : "A card plan renews until you cancel."}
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
          {/* A member, and a reader whose order is waiting, are not asked to buy. */}
          {!member && notice?.kind !== "pending" && (
            <section aria-labelledby="open-title" className="ss-section mt-10">
              <h2 id="open-title" className="ss-display break-words text-[32px] text-ink sm:text-[40px]">
                {picking ? "Open your Game Plan" : `Open ${teamName}'s Game Plan`}
              </h2>
              <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
                {monthlyPrice
                  ? `Beacon Plus is ${monthlyPrice} a month by card and renews until you cancel. It covers every team you run, in every league.`
                  : "Beacon Plus covers every team you run, in every league."}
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

/** What a member reads in place of the offer. */
function MemberLockNote({ member, teamName }: { member: MemberLock; teamName: string | null }) {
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
