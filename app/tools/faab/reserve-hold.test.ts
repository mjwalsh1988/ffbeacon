import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ fetchMarketCell: vi.fn(), fetchPlayerOutlook: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

import { ManualResult } from "./manual-result";
import { RESERVE_UNCHECKED, reserveHold } from "./reserve-hold";

describe("reserveHold", () => {
  it("holds a reserve player until the server answers", () => {
    expect(reserveHold({ injuryStatus: "IR", answered: false, failed: false })).toBe("checking");
    expect(reserveHold({ injuryStatus: "PUP", answered: false, failed: true })).toBe("failed");
    expect(reserveHold({ injuryStatus: "IR", answered: true, failed: false })).toBe("none");
  });

  it("never holds anyone else", () => {
    for (const injuryStatus of [null, undefined, "Out", "Questionable"]) {
      expect(reserveHold({ injuryStatus, answered: false, failed: true })).toBe("none");
    }
    expect(RESERVE_UNCHECKED).not.toMatch(/\d/);
  });
});

/** The first paint, before the server has answered: effects do not run here. */
function render(injuryStatus: string | null, position = "RB"): string {
  return renderToStaticMarkup(
    createElement(ManualResult, {
      player: {
        slug: "some-runner",
        player_id: "p1",
        name: "Some Runner",
        position,
        team: "BUF",
        sleeper_id: "99",
        overall_rank: 40,
        position_rank: 12,
        value: 3000,
        injury_status: injuryStatus,
      },
      formatSlug: "redraft-1qb-ppr",
      formatName: "Redraft PPR",
      setup: {
        leagueType: "redraft",
        superflex: false,
        teams: 12,
        starters: 9,
        remainingBudget: 100,
        leagueBudget: 100,
        style: "typical",
        competition: "auto",
        need: "medium",
        startCount: 12,
        aliveCount: 12,
        danger: "midPack",
        platform: "sleeper",
      },
      budgetValid: true,
      settings: { goal: { defaultGoal: "value" }, manualReplacement: {}, copy: {} } as never,
      fallbackResult: {
        lowBid: 7,
        highBid: 11,
        lowPct: 7,
        highPct: 11,
        tierLabel: "Starter",
        explanation: "Ranked twelfth.",
      } as never,
    }),
  );
}

describe("Try again after a failed check", () => {
  const source = readFileSync(join(process.cwd(), "app", "tools", "faab", "manual-result.tsx"), "utf8");

  it("is a 44 px button that stays mounted and repeats the request", () => {
    expect(source).toContain('hold === "failed" || retrying ?');
    expect(source).toContain('className="ss-btn min-h-11"');
    expect(source).toContain("aria-disabled={retrying}");
    expect(source).toContain("[playerId, formatSlug, attempt]");
  });
});

describe("ManualResult before the server answers", () => {
  it("shows no bid figure for a player on a reserve list", () => {
    const html = render("IR");
    expect(html).not.toContain("FAAB</p>");
    expect(html).not.toContain("7 to 11");
    expect(html).toContain("Reading the rest-of-season outlook for Some Runner.");
  });

  it("leaves a healthy player's estimate as it was", () => {
    expect(render(null)).toContain("7 to 11 FAAB");
  });
});

describe("what a screen reader is told", () => {
  it("has one status region, and a named group around it for focus to land on", () => {
    const html = render(null);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/^<div tabindex="-1" role="group" aria-label="Bid result"/);
  });

  it("shows a defender's sentence without a second live region, and not before the answer", () => {
    const html = render(null, "LB");
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('<p class="sr-only" role="status" aria-live="polite"></p>');
    expect(html.match(/no value source ranks defenders/g)).toHaveLength(1);
  });
});
