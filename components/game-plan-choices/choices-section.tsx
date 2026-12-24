import { createAdminClient } from "@/lib/supabase/server";
import {
  loadChoiceOptions,
  loadLeftoverNames,
  type ChoiceLeague,
  type MemberChoices,
} from "@/lib/league-blueprint/choices-store";
import { ChoicesPanel } from "./choices-panel";
import { CHOICES_PANEL_ID } from "./ids";

function Unreadable({ headingLevel, text }: { headingLevel: 2 | 3; text: string }) {
  const Heading = `h${headingLevel}` as "h2" | "h3";
  return (
    <section aria-labelledby={CHOICES_PANEL_ID} className="ss-section mt-6">
      <Heading id={CHOICES_PANEL_ID} tabIndex={-1} className="ss-display scroll-mt-24 text-[28px] text-ink sm:text-[32px]">
        Your choices for this team
      </Heading>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{text}</p>
    </section>
  );
}

/**
 * The choices panel with what it needs to name and offer things. `member` comes
 * from loadMemberChoices, which has already proven the team is this account's;
 * for anybody else it is "none" and nothing is drawn.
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
  if (member.kind === "failed") {
    return (
      <Unreadable
        headingLevel={headingLevel}
        text="Any choices you saved for this team could not be read just now. Nothing was changed. Reload the page to see them."
      />
    );
  }
  const admin = createAdminClient();
  const loaded = await loadChoiceOptions(admin, league, rosterId)
    .then(async (options) => ({ options, names: await loadLeftoverNames(admin, member.choices, options) }))
    .catch((err: unknown) => {
      console.error("[game-plan-choices] options read failed", err instanceof Error ? err.message : err);
      return null;
    });
  if (!loaded) {
    return (
      <Unreadable
        headingLevel={headingLevel}
        text="Your choices are saved and in use, but the lists to change them could not be loaded. Reload the page to try again."
      />
    );
  }
  return (
    <ChoicesPanel
      place={place}
      headingLevel={headingLevel}
      sleeperLeagueId={league.sleeper_league_id}
      rosterId={rosterId}
      initial={{ choices: member.choices, passes: member.passedKeys.length }}
      options={loaded.options}
      leftoverNames={loaded.names}
      modelRead={modelRead}
    />
  );
}
