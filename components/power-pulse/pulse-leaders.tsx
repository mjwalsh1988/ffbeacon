/**
 * Season Awards & Outlooks: one bright card per superlative. It was titled
 * "League leaders" until the Leaderboards section arrived, and two things
 * called leaders on one site is one too many.
 *
 * Modeled on the On The Clock draft awards, where each award gets its own icon
 * and accent so the grid reads as distinct callouts rather than a repeating
 * template. The point of this section is to surface the things a ranking table
 * cannot: who manages their lineup best, whose starters are most trustworthy,
 * who drew the gauntlet.
 */

import {
  Trophy,
  Target,
  Trash2,
  ShieldCheck,
  Flame,
  Swords,
  Layers,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ownerLine } from "@/lib/team-label";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { PulseLeader } from "@/lib/league-power-pulse-data";

const THEME: Record<string, { icon: LucideIcon; text: string }> = {
  "title-favorite": { icon: Trophy, text: "text-ink" },
  "lineup-efficiency": { icon: Target, text: "text-ink" },
  "lineup-waste": { icon: Trash2, text: "text-ink" },
  reliability: { icon: ShieldCheck, text: "text-ink" },
  underachiever: { icon: Flame, text: "text-ink" },
  schedule: { icon: Swords, text: "text-violet-ink" },
  depth: { icon: Layers, text: "text-ink" },
  overachiever: { icon: TrendingUp, text: "text-ink" },
};

const FALLBACK = { icon: Trophy, text: "text-ink" };

/**
 * The Power Pulse tab gives this panel the full width of its main column, so
 * three across is right there. The league overview gives it half of one, which
 * is why the track count is a prop: Tailwind's breakpoints read the viewport,
 * not the container, so a caller in a narrower slot has to say so.
 */
const DEFAULT_COLUMNS = "sm:grid-cols-2 xl:grid-cols-3";

export function PulseLeaders({
  leaders,
  columnsClassName = DEFAULT_COLUMNS,
}: {
  leaders: PulseLeader[];
  columnsClassName?: string;
}) {
  if (leaders.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        Season awards appear once Power Pulse has scored every team.
      </p>
    );
  }

  return (
    <ul className={`grid gap-x-6 gap-y-8 ${columnsClassName}`}>
      {leaders.map((leader) => {
        const theme = THEME[leader.id] ?? FALLBACK;
        const Icon = theme.icon;
        return (
          <li
            key={leader.id}
            className="border-t-[3px] border-line pt-4"
          >
            <div className="flex items-center gap-2">
              <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${theme.text}`} />
              <h3
                className={`ss-kicker ${theme.text}`}
              >
                {leader.title}
              </h3>
            </div>

            <div className="mt-3 flex items-center gap-2.5">
              <SleeperAvatar
                avatarId={leader.team.ownerAvatarId}
                initial={leader.team.teamName.charAt(0)}
                title={leader.team.teamName}
                size={32}
              />
              {/* Handle under the name, matching every other place a team is
                  identified on this tab. The award means nothing if the reader
                  cannot tell whose team won it. */}
              <p className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {leader.team.teamName}
                </span>
                {ownerLine(leader.team.teamName, leader.team.ownerHandle) && (
                  <span className="block truncate text-[11px] text-ink-subtle">
                    {ownerLine(leader.team.teamName, leader.team.ownerHandle)}
                  </span>
                )}
              </p>
              <p className={`shrink-0 font-mono text-base font-extrabold tabular-nums ${theme.text}`}>
                {leader.value}
              </p>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">{leader.blurb}</p>
          </li>
        );
      })}
    </ul>
  );
}
