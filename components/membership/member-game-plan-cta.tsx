import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";

/**
 * The league overview's Game Plan block for a member with no team of their own
 * to open here. It sells nothing: they already have Beacon Plus. An h2 because
 * the overview's panels are h2 siblings.
 */
export function MemberGamePlanCta({
  known,
  readFailed = false,
  children,
}: {
  /** False when we could not tell which team is theirs. */
  known: boolean;
  /** With `known` false: a read failed, so the saved account may be fine. */
  readFailed?: boolean;
  /** The review row, last in the block. */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="blueprint-cta-heading" className="border-t border-line py-6">
      <p className="ss-kicker">Game Plan</p>
      <h2 id="blueprint-cta-heading" className="mt-2 text-[18px] font-bold leading-snug tracking-tight text-ink">
        {known ? "You have no team in this league" : "Which team is yours?"}
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {known
          ? "Beacon Plus opens the Game Plan for every team you run. The Sleeper account saved in My Beacon does not run a team here."
          : readFailed
            ? "Beacon Plus opens the Game Plan for every team you run. We could not check which team in this league is yours right now. Reload the page."
            : "Beacon Plus opens the Game Plan for every team you run. We could not tell which team in this league is yours, so check that your Sleeper username is saved in My Beacon."}
      </p>
      {!readFailed && (
        <Link href={"/my-beacon/sleeper-leagues" as Route} className="ss-btn ss-btn-outline mt-3">
          {known ? "Check your Sleeper account" : "Link your Sleeper account"}
        </Link>
      )}
      {children}
    </section>
  );
}
