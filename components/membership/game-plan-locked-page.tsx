import type { LockedLeaguePage } from "@/lib/league-locked-pages";
import { ExampleGamePlan } from "./example-game-plan";
import { GamePlanIncludes } from "./game-plan-includes";

/** Ends the signed-out link preview: a free account opens the grade, not the plan. */
export const PREMIUM_PREVIEW_CLOSING =
  "The overall grade is free to see with an account. The full plan is part of Beacon Plus.";

/**
 * The sign-in notice for the Game Plan once it is part of Beacon Plus. A
 * signed-out reader gets no league work and no grade; the example and the list
 * of parts are fixed text.
 */
export function premiumGamePlanLockedPage(
  base: LockedLeaguePage,
  monthlyPrice: string | null,
): LockedLeaguePage {
  return {
    ...base,
    kicker: "Part of Beacon Plus",
    summary: "A Game Plan grades one team, names who to sell and keep, and builds trades to offer.",
    highlights: [
      "Your overall grade is free to see with an account",
      `The full Game Plan is part of Beacon Plus${monthlyPrice ? `, from ${monthlyPrice} a month` : ""}`,
      "You can read an example before you pay",
    ],
    footnote: "An account is free. You come straight back to this page.",
    after: (
      <>
        <ExampleGamePlan />
        <GamePlanIncludes />
      </>
    ),
  };
}
