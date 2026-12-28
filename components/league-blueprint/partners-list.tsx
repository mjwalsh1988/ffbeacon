/**
 * Ideal trade partners (plan 9.13, 6.11): two ruled entries, the team, the
 * handle, the status and one sentence naming why, each linking to the
 * builder with that team on the other side. The first carries the one beacon
 * top bar the design allows here.
 */

import Link from "next/link";
import type { Route } from "next";
import { leagueHrefWithParams, withUsername } from "@/lib/league-links";
import { NO_PARTNERS } from "@/lib/league-blueprint/partners";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { LINK, type TeamAvatars } from "./bits";

export function PartnersList({
  view,
  linkUsername,
  linkSource,
  leftOut = false,
  avatars = {},
}: {
  /** Each team's picture id, by roster id. */
  avatars?: TeamAvatars;
  view: BlueprintView;
  linkUsername: string | null;
  /** The reader's own `source` address parameter, for links only. */
  linkSource: string | null;
  /** The member left some teams out as trade partners. */
  leftOut?: boolean;
}) {
  if (view.tradesClosed) return <p className="mt-2 text-sm text-ink-muted">{view.tradesClosed}</p>;
  if (view.partners.length === 0) {
    return (
      <p className="mt-2 text-sm text-ink-muted">
        {leftOut ? "No partner to suggest without the teams you left out." : NO_PARTNERS}
      </p>
    );
  }
  return (
    <ul role="list" className="mt-3 grid gap-3 body-md:grid-cols-2">
      {view.partners.map((p, i) => {
        const qs = new URLSearchParams({ mode: "build", with: String(p.rosterId), roster: String(view.rosterId) });
        if (linkSource) qs.set("source", linkSource);
        const href = withUsername(leagueHrefWithParams(view.sleeperLeagueId, "/trade-ideas", qs), linkUsername);
        return (
          <li key={p.rosterId} className="flex min-w-0 flex-col bg-wash p-5">
            <div className="flex items-center gap-3">
              <SleeperAvatar avatarId={avatars[p.rosterId]} title="" size={48} />
              <div className="min-w-0">
            <p className="break-words text-lg font-bold leading-snug text-ink">
              <span className="mr-2 font-mono text-xs text-ink-subtle">{i + 1}.</span>
              {p.teamName}
            </p>
            <p className="text-sm text-ink-muted">
              {[
                p.ownerHandle && !p.teamName.includes(`@${p.ownerHandle}`) ? `@${p.ownerHandle}` : null,
                p.statusLabel,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
              </div>
            </div>
            <p className="mb-2 mt-3 text-base leading-relaxed text-ink-muted">{p.reason}</p>
            <Link href={href as Route} className={`mt-auto self-start ${LINK}`}>
              Build a trade<span className="sr-only"> with {p.teamName}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
