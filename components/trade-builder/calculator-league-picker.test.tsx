import { FakeElement, FakeInput, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import {
  active,
  all,
  byRole,
  click,
  fire,
  mount,
  pageText,
  queryRole,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  findCalculatorLeagues,
  syncCalculatorLeague,
} from "@/app/tools/trade-calculator/league-picker-actions";
import { CalculatorLeaguePicker } from "./calculator-league-picker";

vi.mock("@/app/tools/trade-calculator/league-picker-actions", () => ({
  findCalculatorLeagues: vi.fn(),
  syncCalculatorLeague: vi.fn(),
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});

Object.assign(FakeElement.prototype, { scrollIntoView() {} });
Object.assign(fakeWindow, { matchMedia: () => ({ matches: true }) });

const FOUND = {
  ok: true as const,
  sleeperUserId: "9",
  username: "a fan",
  leagues: ["Alpha", "Bravo"].map((name, i) => ({
    sleeperLeagueId: String(i + 1),
    name,
    season: "2026",
    avatar: null,
    totalRosters: 12,
    categoryKey: "redraft" as never,
  })),
};

const form = () => all().find((el) => el.localName === "form")!;
const input = () => all().find((el) => el.id.endsWith("-username")) as FakeInput;

async function look(username: string) {
  await type(input(), username);
  await fire(form(), "submit");
  await tick();
}

describe("CalculatorLeaguePicker", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.resetAllMocks();
    await mount(
      createElement(CalculatorLeaguePicker, {
        initialUsername: null,
        notice: "That league is not stored yet.",
      }),
    );
  });
  afterEach(async () => {
    await tick();
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("looks up, syncs the picked league and opens it", async () => {
    vi.mocked(findCalculatorLeagues).mockResolvedValue(FOUND);
    vi.mocked(syncCalculatorLeague).mockResolvedValue({ ok: true });
    expect(pageText()).toContain("That league is not stored yet.");

    await look("  a fan ");
    expect(findCalculatorLeagues).toHaveBeenCalledWith({ username: "a fan" });
    expect(active().textContent).toBe("Pick your league");

    await click(all().filter((el) => el instanceof FakeInput && el.type === "radio")[1]!);
    expect(syncCalculatorLeague).not.toHaveBeenCalled();
    await click(byRole("button", "Use this league"));
    await tick();
    expect(syncCalculatorLeague).toHaveBeenCalledWith({ sleeperLeagueId: "2", sleeperUserId: "9" });
    expect(useRouter().push).toHaveBeenCalledWith(
      "/tools/trade-calculator?league=2&username=a%20fan&user=9",
    );
  });

  it("says what it is loading", async () => {
    vi.mocked(findCalculatorLeagues).mockResolvedValue(FOUND);
    vi.mocked(syncCalculatorLeague).mockReturnValue(new Promise(() => {}));
    await look("fan");
    await click(byRole("button", "Use this league"));
    await tick();
    expect(byRole("status").textContent).toBe("Loading Alpha.");
    expect(byRole("button", "Use this league").getAttribute("aria-disabled")).toBe("true");
  });

  it("moves focus to a lookup error", async () => {
    vi.mocked(findCalculatorLeagues).mockResolvedValue({
      ok: false,
      error: "Nope.",
      reason: "unknown-user",
    });
    await look("fan");
    expect(active()).toBe(byRole("alert"));
    expect(active().textContent).toBe("Nope.");
    expect(queryRole("button", "Use this league")).toBeNull();
  });

  it.each([
    ["is refused", () => Promise.resolve({ ok: false as const, error: "Wait." })],
    ["throws", () => Promise.reject(new Error("offline"))],
  ])("opens the league even when the sync %s", async (_name, sync) => {
    vi.mocked(findCalculatorLeagues).mockResolvedValue(FOUND);
    vi.mocked(syncCalculatorLeague).mockImplementation(sync);
    await look("fan");
    await click(byRole("button", "Use this league"));
    await tick();
    expect(useRouter().push).toHaveBeenCalledWith(
      "/tools/trade-calculator?league=1&username=a%20fan&user=9&sync=failed",
    );
    expect(queryRole("alert")).toBeNull();
  });
});
