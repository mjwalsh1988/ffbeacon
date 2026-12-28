/**
 * One player the way every Game Plan list draws him: the photo, the name, and
 * under it the position, the team logo with its code, and anything else the
 * list adds. The photo and logo are decorative; the words beside them name both.
 */

import type { ReactNode } from "react";
import { PositionChip } from "@/components/position-chip";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { PlayerAvatar } from "@/components/season-pulse/bits";
import type { SeasonPosition } from "@/lib/season-pulse/types";
import type { BlueprintPlayer } from "@/lib/league-blueprint/types";
import { NoMarketValue } from "./call-tag";
import { fmtValue } from "./bits";

export function PlayerPhoto({ p, size = 44 }: { p: BlueprintPlayer; size?: number }) {
  return <PlayerAvatar position={p.position as SeasonPosition} sleeperId={p.sleeperId} team={p.team} size={size} />;
}

/**
 * The team code with its logo. A team defense's photo is already the logo, so
 * it is not drawn twice. Carolina's is black, so by night it gets a light tile.
 */
export function TeamLine({ p, size = 20 }: { p: BlueprintPlayer; size?: number }) {
  if (!p.team) return <span className="text-ink-subtle">Free agent</span>;
  return (
    <span className="inline-flex items-center gap-1 text-ink-subtle">
      {p.position !== "DEF" && (
        <span className={`inline-flex ${p.team === "CAR" ? "dark:bg-ink" : ""}`}>
          <NflTeamLogo team={p.team} size={size} />
        </span>
      )}
      {p.team}
    </span>
  );
}

export function PlayerCell({
  p,
  size = 44,
  extra,
  children,
}: {
  p: BlueprintPlayer;
  size?: number;
  /** Beside the team, on the same line. */
  extra?: ReactNode;
  /** Under that line. */
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <PlayerPhoto p={p} size={size} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-base font-semibold leading-snug text-ink">{p.name}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
          <PositionChip position={p.position} className="!border-line" />
          <TeamLine p={p} />
          {extra}
        </p>
        {children}
      </div>
    </div>
  );
}

/** The value at the right end of a row, with whatever belongs under it. */
export function ValueStack({ value, children }: { value: number | null; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
      {value === null ? (
        <NoMarketValue />
      ) : (
        <span className="whitespace-nowrap font-mono text-base font-extrabold leading-none tabular-nums text-ink">
          {fmtValue(value)}
          <span className="sr-only"> value</span>
        </span>
      )}
      {children}
    </div>
  );
}
