import { describe, expect, it } from "vitest";
import { tradeGateCopy, tradeSeasonGate } from "./season-gate";

const BASE = { outWeek: null, carriesOver: false, complete: false, week: 8, tradeDeadline: 11 };

describe("tradeSeasonGate", () => {
  it.each([
    ["before the deadline", {}, "open"],
    ["the deadline week itself", { week: 11 }, "open"],
    ["after the deadline", { week: 12 }, "deadline-passed"],
    ["no deadline (99)", { week: 16, tradeDeadline: 99 }, "open"],
    ["no deadline (0)", { week: 16, tradeDeadline: 0 }, "open"],
    ["a finished league", { complete: true }, "season-over"],
    ["a final still being played in week 18", { week: 18, tradeDeadline: 99 }, "open"],
    ["after the last week has ended", { week: 19 }, "season-over"],
    ["dynasty or keeper past everything", { carriesOver: true, complete: true, week: 19 }, "open"],
    ["a chopped-out reader", { outWeek: 6 }, "chopped-out"],
  ])("%s", (_label, patch, state) => {
    expect(tradeSeasonGate({ ...BASE, ...patch }).state).toBe(state);
  });

  it("names the deadline week", () => {
    const copy = tradeGateCopy(tradeSeasonGate({ ...BASE, week: 16 }));
    expect(copy?.body).toContain("Trades closed after week 11");
  });
});
