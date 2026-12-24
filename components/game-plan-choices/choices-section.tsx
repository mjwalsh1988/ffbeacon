import { createAdminClient } from "@/lib/supabase/server";
import {
  loadChoiceOptions,
  loadLeftoverNames,
  type ChoiceLeague,
  type MemberChoices,
} from "@/lib/league-blueprint/choices-store";
import { ChoicesPanel } from "./choices-panel";

/**
 * The choices panel with what it needs to name and offer things. `member` comes
 * from loadMemberChoices, which has already proven the team is this account's;
 * for anybody else it is "none" and nothing is drawn.
 *
 * A read that failed is handed to the panel as null. The panel refreshes this
 * page after each save, so drawing something else in its place would take away
 * the control the member is on and the line that answers them.
 */
export async function ChoicesSection({
  member,
  league,
  rosterId,
  place,
  headingLevel,
  modelRead,
}: {
  member: MemberChoices;
  league: ChoiceLeague;
  rosterId: number;
  place: "game-plan" | "trade-ideas";
  headingLevel: 2 | 3;
  modelRead: string | null;
}) {
  if (member.kind === "none") return null;
  const saved = member.kind === "ready" ? member : null;
  const admin = createAdminClient();
  const loaded = saved
    ? await loadChoiceOptions(admin, league, rosterId)
        .then(async (options) => ({ options, names: await loadLeftoverNames(admin, saved.choices, options) }))
        .catch((err: unknown) => {
          console.error("[game-plan-choices] options read failed", err instanceof Error ? err.message : err);
          return null;
        })
    : null;
  return (
    <ChoicesPanel
      place={place}
      headingLevel={headingLevel}
      sleeperLeagueId={league.sleeper_league_id}
      rosterId={rosterId}
      initial={saved && { choices: saved.choices, passes: saved.passedKeys.length }}
      options={loaded?.options ?? null}
      leftoverNames={loaded?.names ?? {}}
      modelRead={modelRead}
    />
  );
}
