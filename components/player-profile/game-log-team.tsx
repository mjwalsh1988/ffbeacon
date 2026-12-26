import { NflTeamLogo } from "@/components/nfl-team-logo";

/**
 * Header classes for both game logs. Each column has a floor, and no header
 * wraps. The width is there because a table cell may ignore min-width alone.
 */
export const LOG_HEAD = {
  team: "w-24 min-w-24 whitespace-nowrap",
  opponent: "w-32 min-w-32 whitespace-nowrap",
  figure: "w-[4.5rem] min-w-[4.5rem] whitespace-nowrap",
} as const;

/** A game log's Team cell: the code, with the decorative logo beside it. */
export function GameLogTeam({ team }: { team: string | null | undefined }) {
  if (!team) return <>Not on record</>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <NflTeamLogo team={team} size={16} />
      {team}
    </span>
  );
}

/** The lines from teamNotes (lib/player-profile/team-weeks.ts) over a game log. */
export function TeamChangeNote({ notes }: { notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return <p className="py-3 text-sm leading-relaxed text-ink-muted">{notes.join(" ")}</p>;
}
