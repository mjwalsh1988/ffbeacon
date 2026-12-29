import { ArrowDown, ArrowRight, Trophy } from "lucide-react";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { BracketGameStatus, BracketSlot } from "@/lib/league-schedule/bracket";
import { ownerLine } from "@/lib/team-label";
import { CHIP, fmtPoints } from "./format";

/**
 * One side of a bracket game. The team that advances has a side bar, heavier
 * type and a tag in words. Server component.
 */
export function BracketTeamRow({
  slot,
  status,
  own,
  seed,
  tag,
  titleGame,
  toilet,
}: {
  slot: BracketSlot;
  status: BracketGameStatus;
  own: boolean;
  seed: number | null;
  /** What advancing meant, on the advancing team's row only. */
  tag: string | null;
  titleGame: boolean;
  toilet: boolean;
}) {
  const { team } = slot;
  if (!team) {
    return (
      <div className="flex items-start gap-x-2 border-l-6 border-transparent px-2 py-2">
        <span aria-hidden="true" className="h-7 w-7 shrink-0 border border-dashed border-line" />
        <p className="min-w-0 flex-1 text-sm text-ink-muted">{slot.placeholder}</p>
      </div>
    );
  }
  const owner = ownerLine(team.teamName, team.ownerHandle);
  const missing = status === "final" ? "Score not available" : "Not played yet";
  const advancing = tag !== null;
  const edge = advancing ? (titleGame ? "border-lamp" : "border-ink") : "border-transparent";
  const weight = advancing
    ? "font-extrabold text-ink"
    : status === "final"
      ? "font-medium text-ink-muted"
      : "font-semibold text-ink";
  const figure = `ss-fig text-right ${titleGame ? "text-2xl" : "text-xl"}`;
  const champion = tag === "Champion";
  const Arrow = toilet ? ArrowDown : ArrowRight;

  return (
    // The points drop to their own line when a column is too narrow for both.
    <div
      className={`flex flex-wrap items-start gap-x-2 gap-y-1 border-l-6 px-2 py-2 ${edge} ${own ? "ss-row-mine" : ""}`}
    >
      {/* The name follows, so the picture is not read a second time. */}
      <span aria-hidden="true" className="shrink-0">
        <SleeperAvatar avatarId={team.avatarId} title={team.teamName} size={28} />
      </span>
      <div className="min-w-[7rem] flex-1">
        <p className={`break-words ${titleGame ? "text-lg" : "text-sm"} ${weight}`}>
          {seed !== null && (
            <>
              <span className="ss-tag mr-1.5">
                <span className="sr-only">Seed </span>
                {seed}
              </span>{" "}
            </>
          )}
          {team.teamName}
        </p>
        {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
        {(tag || own) && (
          <p className="mt-1 flex flex-wrap gap-1.5">
            {tag && (
              <span
                className={`ss-tag inline-flex items-center gap-1 ${champion ? "ss-tag-lamp" : "ss-tag-ink"}`}
              >
                {champion ? (
                  <Trophy aria-hidden="true" className="h-3 w-3" />
                ) : tag === "Moves on" ? (
                  <Arrow aria-hidden="true" className="h-3 w-3" />
                ) : null}
                {tag}
              </span>
            )}
            {own && <span className={CHIP}>Your team</span>}
          </p>
        )}
      </div>
      <div className={`ml-auto shrink-0 text-right ${weight}`}>
        {slot.weeks.length === 1 ? (
          slot.total === null ? (
            <p className="text-xs font-normal text-ink-muted">{missing}</p>
          ) : (
            <p className={figure}>
              {fmtPoints(slot.total)}
              <span className="sr-only"> points</span>
            </p>
          )
        ) : (
          <>
            {slot.weeks.map((w) => (
              <p key={w.week} className="ss-fig text-xs font-normal text-ink-muted">
                {w.points === null
                  ? `Week ${w.week}: ${missing.toLowerCase()}`
                  : `Week ${w.week}: ${fmtPoints(w.points)}`}
              </p>
            ))}
            {slot.total !== null && (
              <p className={figure}>
                <span className="ss-label">
                  {slot.weeks.every((w) => w.points !== null) ? "Total" : "So far"}
                </span>{" "}
                {fmtPoints(slot.total)}
                <span className="sr-only"> points</span>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
