import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";

/** A labeled choice of one team in the league. */
export function LeagueTeamSelect({
  id,
  label,
  teams,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  teams: BuilderTeam[];
  /** Null shows the placeholder. */
  value: number | null;
  placeholder?: string;
  onChange: (rosterId: number) => void;
}) {
  return (
    <>
      <label htmlFor={id} className="ss-field-label">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(Number.parseInt(e.target.value, 10))}
        className="ss-field"
      >
        {value === null && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {/* teamName already carries the owner's handle when there is one. */}
        {teams.map((team) => (
          <option key={team.rosterId} value={team.rosterId}>
            {team.teamName}
          </option>
        ))}
      </select>
    </>
  );
}
