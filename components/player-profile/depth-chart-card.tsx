/**
 * Depth chart card (overview). Shows the whole position room for the player's
 * team, ordered starter-first by Sleeper's depth_chart_order, with the viewed
 * player highlighted and every player tagged with a plain-language role via the
 * shared RoleBadge. Teammate names link to their own profiles. The parent hides
 * this card entirely when no depth data exists, so it never renders empty.
 * Server component.
 */

import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import { PlayerHeadshot } from "@/components/player-headshot";
import { RoleBadge, roleBadgeClass } from "@/components/player-profile/role-badge";
import type { DepthChartEntry } from "@/lib/player-profile";

export function DepthChartCard({
  room,
  viewedRole,
  position,
  playerName,
  roomLabel = null,
}: {
  room: DepthChartEntry[];
  viewedRole: string | null;
  position: string;
  playerName: string;
  /** A defender's sub-position in words ("left inside linebacker"): his room. */
  roomLabel?: string | null;
}) {
  return (
    <Panel
      eyebrow="Situation"
      title="Depth chart"
      helper={
        roomLabel
          ? `Where ${playerName} sits on the depth chart at ${roomLabel}`
          : `Where ${playerName} sits in the ${position} room`
      }
      action={viewedRole ? <RoleBadge role={viewedRole} /> : undefined}
    >
      <ol className="space-y-1.5">
        {room.map((e) => (
          <li
            key={e.slug}
            className={`flex items-center gap-3 border px-3 py-2 ${
              e.isViewed ? "border-accent/60 bg-accent/[0.06]" : "border-line bg-ground/40"
            }`}
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center border border-line bg-surface font-mono text-xs font-bold tabular-nums text-ink-muted"
            >
              {e.order ?? "-"}
            </span>
            <PlayerHeadshot sleeperId={e.sleeperId} name="" size={32} className="shrink-0" />
            <div className="min-w-0 flex-1">
              {e.isViewed ? (
                <span className="text-sm font-semibold text-ink">
                  {e.name}
                  <span className="sr-only"> (this player)</span>
                </span>
              ) : (
                <Link
                  href={`/players/${e.slug}`}
                  className="text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {e.name}
                </Link>
              )}
            </div>
            {e.injuryStatus && (
              <span className="shrink-0 bg-signal-warning/15 px-2 py-0.5 text-[11px] font-medium text-signal-warning">
                {e.injuryStatus}
              </span>
            )}
            {e.role && (
              <span
                className={`shrink-0 px-2 py-0.5 text-[11px] font-semibold ${roleBadgeClass(
                  e.role,
                )}`}
              >
                {e.role}
              </span>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}
