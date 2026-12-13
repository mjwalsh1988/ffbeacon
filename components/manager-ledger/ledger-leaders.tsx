/**
 * League leaders: one ruled block per superlative.
 *
 * The same shape as `components/power-pulse/pulse-leaders.tsx`, deliberately,
 * so a reader moving between Power Pulse and Decisions meets one visual
 * language rather than two. Each block opens on a 3 px rule, with the award in
 * a small mono label and the figure set large in the display face below it.
 *
 * COLOR IS NEVER THE MEANING. Awards differ by their words: the title says
 * what the award is, the figure is printed, and the blurb says why. A reader
 * who sees no color at all loses nothing: "Games given away, 5" says the whole
 * thing.
 */

import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { LedgerLeader } from "@/lib/manager-ledger/leaders";

export function LedgerLeaders({ leaders }: { leaders: LedgerLeader[] }) {
  if (leaders.length === 0) {
    return (
      <p className="text-base leading-relaxed text-ink-muted">
        Nothing has happened in this league yet that is worth calling out. These fill in as
        managers set lineups, make claims and trade.
      </p>
    );
  }

  return (
    <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
      {leaders.map((leader) => (
        <li key={leader.id} className="border-t border-line-soft pt-4">
          <h3 className="ss-label font-semibold text-accent">{leader.title}</h3>
          <p className="ss-display mt-2 text-[clamp(44px,6vw,64px)] text-ink">{leader.value}</p>

          <div className="mt-3 flex items-center gap-2.5">
            {/* Decorative: the team name is beside it. */}
            <SleeperAvatar avatarId={leader.team.ownerAvatarId} title="" size={32} />
            <p className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold text-ink">
                {leader.team.teamName}
              </span>
              {leader.team.ownerLabel ? (
                <span className="block truncate text-sm text-ink-subtle">
                  {leader.team.ownerLabel}
                </span>
              ) : null}
            </p>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{leader.blurb}</p>
        </li>
      ))}
    </ul>
  );
}
