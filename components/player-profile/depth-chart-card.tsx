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
            className={`flex items-center gap-3 border-b border-line px-1 py-2 ${
              e.isViewed ? "bg-wash" : ""
            }`}
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center font-mono text-xs font-bold tabular-nums text-ink-muted"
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
                  className="text-sm font-medium text-ink underline underline-offset-2"
                >
                  {e.name}
                </Link>
              )}
            </div>
            {e.injuryStatus && (
              <span className="ss-tag ss-tag-flare shrink-0">
                {e.injuryStatus}
              </span>
            )}
            {e.role && (
              <span
                className={`shrink-0 ${roleBadgeClass(e.role)}`}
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
