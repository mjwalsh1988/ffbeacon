/** The signed-in home pitch names the ranking boards only while their switch is on. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  state: "on" as "on" | "before",
  benefit: null as number | null,
  cost: null as string | null,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/membership/ad-state", () => ({
  loadAdWindow: async () => ({ state: h.state, startDate: "February 1, 2027" }),
  loadAdReader: async () => "sell",
  loadMonthlyCents: async () => 799,
  loadBoardBenefit: async () => h.benefit,
  loadBoardCost: async () => h.cost,
}));

import { PlusCockpitLine } from "./plus-cockpit-line";

const show = async () =>
  renderToStaticMarkup(await PlusCockpitLine({ data: Promise.resolve({ leagues: [{}] } as never) }));

beforeEach(() => {
  Object.assign(h, { state: "on", benefit: null, cost: null });
});

describe("PlusCockpitLine", () => {
  it("adds the board benefit once the date has arrived", async () => {
    expect(await show()).not.toContain("ranking board");
    h.benefit = 25;
    expect(await show()).toContain("a month. Beacon Plus also gives you up to 25 ranking boards. <a");
  });

  it("adds the board limits and their date before it", async () => {
    h.state = "before";
    expect(await show()).not.toContain("ranking board");
    h.cost = "An account can have up to 25 ranking boards until February 1, 2027.";
    expect(await show()).toContain(`part of Beacon Plus. ${h.cost} <a`);
  });
});
