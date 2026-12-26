import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";

/** Source text with JSX line breaks collapsed, so sentences can be matched. */
const page = readFileSync(join(__dirname, "page.tsx"), "utf8")
  .replace(/\{" "\}/g, " ")
  .replace(/\s+/g, " ");

describe("how FF Beacon works, claims checked against the code", () => {
  it("does not say trade grades follow the chosen value source", () => {
    expect(page).not.toContain("including trade grades");
    expect(page).toContain("Some places use FF Beacon values whichever source you pick");
    for (const place of ["FAAB calculator", "Waivers page", "On The Clock", "Game Plan"]) {
      expect(page).toContain(place);
    }
    expect(page).toContain("Trade tools price every pick from FF Beacon values.");
  });

  it("says receivers and quarterbacks get no matchup adjustment by default", () => {
    const reliability = DEFAULT_POWER_PULSE_SETTINGS.opponent.positionReliability;
    expect(reliability.WR).toBe(0);
    expect(reliability.QB).toBe(0);
    expect(page).toContain("receivers and quarterbacks get no matchup adjustment at all");
    expect(page).not.toContain("moves less than a running back");
  });
});
