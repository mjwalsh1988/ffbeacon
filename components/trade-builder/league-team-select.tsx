import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";

/** A labeled choice of one team in the league. */
export function LeagueTeamSelect({
  id,
  label,
  teams,
  value,
  placeholder,
  hint,
  onChange,
}: {
  id: string;
  label: string;
  teams: BuilderTeam[];
  /** Null shows the placeholder. */
  value: number | null;
  placeholder?: string;
  /** A line under the select, tied to it as its description. */
  hint?: string;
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
        aria-describedby={hint ? `${id}-hint` : undefined}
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
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-ink-muted">
          {hint}
        </p>
      )}
    </>
  );
}
