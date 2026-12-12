/**
 * Small shared pieces for the Season Pulse pages: the position badge, the
 * player photo, a player link and the number formats.
 *
 * No hooks, so every one renders inside a server component and inside the
 * client leaders board alike.
 *
 * NOTHING HERE IS COLOR-ONLY. A position badge prints the position and the
 * rank as text and adds the spelled-out words for a screen reader inside the
 * same element; the hue repeats what the letters already say.
 */

import Link from "next/link";
import type { Route } from "next";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { PlayerHeadshot } from "@/components/player-headshot";
import { positionNoun } from "@/lib/site";
import type { SeasonPosition } from "@/lib/season-pulse/types";

/** Static class names, so Tailwind sees every one of them. Positions differ by fill or border as well as letters. */
export const POSITION_CHIP: Record<SeasonPosition, string> = {
  QB: "ss-tag-ink",
  RB: "ss-tag-violet",
  WR: "",
  TE: "ss-tag-lamp",
  K: "ss-tag-dashed",
  DEF: "ss-tag-dashed",
};

/** The house link: underlined ink, so it never reads by color alone in running text. */
export const PULSE_LINK = "font-medium text-ink underline underline-offset-[3px] hover:bg-wash";

/** One decimal, always: "26.0" lines up under "31.3". */
export function points(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "n/a" : value.toFixed(1);
}

/** "+7.2" or "-3.0". */
export function signed(value: number): string {
  const body = Math.abs(value).toFixed(1);
  return value > 0 ? `+${body}` : value < 0 ? `-${body}` : body;
}

/**
 * "WR7": a position and a rank as one chip.
 *
 * The letters are real text, never aria-hidden, with the spelled-out words
 * appended inside the same element. A hidden visible span with a spoken twin
 * beside it reads correctly line by line and goes silent the moment a reader
 * points at it (CLAUDE.md, Lineups), so nothing here is drawn twice: a screen
 * reader hears "WR7, wide receiver rank 7".
 */
export function PositionBadge({
  position,
  rank,
  size = "md",
  when = "",
}: {
  position: SeasonPosition;
  rank?: number | null;
  size?: "sm" | "md";
  /** What the rank is for when it is not the season, e.g. "that week". */
  when?: string;
}) {
  const hasRank = rank !== null && rank !== undefined;
  return (
    <span
      className={`ss-tag shrink-0 text-center tabular-nums ${
        size === "sm" ? "min-w-[2.6rem]" : "min-w-[3.1rem]"
      } ${POSITION_CHIP[position]}`}
    >
      {position}
      {hasRank ? rank : ""}
      <span className="sr-only">
        {hasRank ? `, ${positionNoun(position)} rank ${rank}${when ? ` ${when}` : ""}` : `, ${positionNoun(position)}`}
      </span>
    </span>
  );
}

/**
 * A player's photo, or his team's logo for a team defense (a defense has no
 * headshot). Decorative either way: the name is always the adjacent text.
 */
export function PlayerAvatar({
  position,
  sleeperId,
  team,
  size = 36,
}: {
  position: SeasonPosition;
  sleeperId: string | null;
  team: string | null;
  size?: number;
}) {
  if (position === "DEF") {
    return (
      <span
        className="flex shrink-0 items-center justify-center bg-wash"
        style={{ width: size, height: size }}
      >
        <NflTeamLogo team={team} size={Math.round(size * 0.72)} />
      </span>
    );
  }
  return <PlayerHeadshot sleeperId={sleeperId} name="" size={size} className="shrink-0" />;
}

/** A player's name as a link to his profile, with the 44px target the site uses. */
export function PlayerName({
  slug,
  name,
  className = "",
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  return (
    <Link
      href={`/players/${encodeURIComponent(slug)}` as Route}
      className={`inline-flex min-h-11 min-w-11 items-center break-words text-sm ${PULSE_LINK} ${className}`}
    >
      {name}
    </Link>
  );
}

/** A team code with its logo. The code is the text; the logo repeats it. */
export function TeamTag({ team, size = 16 }: { team: string | null; size?: number }) {
  if (!team) return <span className="text-ink-subtle">Free agent</span>;
  return (
    <span className="inline-flex items-center gap-1 text-ink-subtle">
      <NflTeamLogo team={team} size={size} />
      {team}
    </span>
  );
}

/** A figure against a projection: the sign is always printed, and a miss reads in flare ink with a minus. */
export function DiffChip({ value, context = "against the projection" }: { value: number; context?: string }) {
  return (
    <span
      className={`inline-block font-mono text-[11px] font-semibold tabular-nums ${
        value >= 0 ? "text-ink" : "text-flare-ink"
      }`}
    >
      {signed(value)}
      <span className="sr-only"> {context}</span>
    </span>
  );
}
