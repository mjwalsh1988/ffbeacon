/**
 * What a used pick became, shown directly under that pick in a trade: the
 * player drafted with it, what the team got for trading it on, or a sentence
 * saying we cannot tell.
 */

import Link from "next/link";
import { PlayerHeadshot } from "@/components/player-headshot";
import { formatEasternDate } from "@/lib/datetime";
import type { OutcomePlayer, PickOutcome } from "@/lib/pick-outcomes";

const UNKNOWN_TEXT = {
  "no-result": "We do not have this draft's result.",
  "no-trade-record": "We do not have the trade that moved this pick.",
  "read-failed": "We could not load what this pick became.",
} as const;

const LINK_CLASS =
  "inline-flex min-h-11 items-center gap-2 text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function PickOutcomeBlock({
  outcome,
  noLinks = false,
}: {
  outcome: PickOutcome;
  /** Plain text only, on a public page that must not lead to the league. */
  noLinks?: boolean;
}) {
  return (
    <div className="border-l-2 border-line pl-3 font-sans text-sm normal-case">
      {outcome.kind === "unknown" ? (
        <p className="text-xs text-ink-muted">{UNKNOWN_TEXT[outcome.reason]}</p>
      ) : outcome.kind === "drafted" ? (
        <>
          <p className="ss-label text-ink-subtle">Drafted with this pick</p>
          <Drafted player={outcome.player} noLinks={noLinks} />
        </>
      ) : (
        <>
          <p className="ss-label text-ink-subtle">Traded again for</p>
          <ul role="list" className="mt-1 space-y-1">
            {outcome.players.map((p) => (
              <li key={p.sleeperId ?? p.name} className="break-words text-ink">
                {p.name}
                <span className="text-xs text-ink-muted">{`, ${meta(p)}`}</span>
              </li>
            ))}
            {outcome.picks.map((label, i) => (
              <li key={`pick-${i}`} className="text-ink">
                {label}
              </li>
            ))}
            {outcome.faab > 0 && <li className="text-ink">{`$${outcome.faab} FAAB`}</li>}
            {outcome.players.length === 0 && outcome.picks.length === 0 && outcome.faab === 0 && (
              <li className="text-ink-muted">Nothing recorded in return.</li>
            )}
          </ul>
          {/* A plain anchor: the target is a fragment, often on this page. */}
          {!noLinks && (
            <a href={outcome.href} className={LINK_CLASS}>
              {outcome.tradedAt
                ? `See the trade from ${formatEasternDate(outcome.tradedAt)}`
                : "See the later trade"}
            </a>
          )}
        </>
      )}
    </div>
  );
}

function meta(player: OutcomePlayer): string {
  return [player.position, player.team ?? "No NFL team"].filter(Boolean).join(", ");
}

function Drafted({ player, noLinks }: { player: OutcomePlayer; noLinks: boolean }) {
  const body = (
    <>
      {/* Decorative: the name is text right beside it. */}
      <span aria-hidden="true" className="inline-flex shrink-0">
        <PlayerHeadshot sleeperId={player.sleeperId} name="" size={32} />
      </span>
      <span className="min-w-0 break-words">
        <span className="block font-medium">{player.name}</span>
        <span className="block text-xs text-ink-muted">{meta(player)}</span>
      </span>
    </>
  );
  return player.slug && !noLinks ? (
    <Link href={`/players/${player.slug}`} className={LINK_CLASS}>
      {body}
    </Link>
  ) : (
    <span className="inline-flex min-h-11 items-center gap-2 text-ink">{body}</span>
  );
}
