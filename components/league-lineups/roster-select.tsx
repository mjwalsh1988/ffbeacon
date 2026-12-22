"use client";

/**
 * The team picker: one native select of every roster, each option reading
 * "Team name (6-2)" so the record lives in the text rather than in a tint.
 *
 * Extracted from LineupControls (components/league-lineups/lineup-controls.tsx)
 * so the Team Blueprint controls bar uses the identical control. The label is
 * sr-only by default because each option already says what the control is
 * for; `visibleLabel` shows it for a bar where the select stands alone.
 */

import { recordLabel } from "@/components/league-schedule/format";
import type { LineupTeamOption } from "@/lib/league-lineups/types";

export const CONTROL =
  "ss-field";

export function RosterSelect({
  id,
  rosterId,
  teams,
  onChange,
  visibleLabel = false,
  label = "Team",
  busy = false,
}: {
  id: string;
  rosterId: number;
  teams: LineupTeamOption[];
  onChange: (rosterId: number) => void;
  visibleLabel?: boolean;
  label?: string;
  /** A change is loading. The select keeps focus. */
  busy?: boolean;
}) {
  return (
    <>
      <label
        htmlFor={id}
        className={visibleLabel ? "ss-field-label" : "sr-only"}
      >
        {label}
      </label>
      <select
        id={id}
        value={rosterId}
        aria-disabled={busy || undefined}
        onChange={(event) => onChange(Number(event.target.value))}
        className={CONTROL}
      >
        {teams.map((team) => (
          <option key={team.sleeperRosterId} value={team.sleeperRosterId}>
            {team.teamName} ({recordLabel(team.record)})
          </option>
        ))}
      </select>
    </>
  );
}
