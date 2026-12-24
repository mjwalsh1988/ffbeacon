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
import { requestFocusHandoff, takeFocusHandoff } from "./focus-handoff";

vi.mock("@/app/tools/trade-calculator/league-picker-actions", () => ({
  findCalculatorLeagues: vi.fn(),
  syncCalculatorLeague: vi.fn(),
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});

Object.assign(FakeElement.prototype, { scrollIntoView() {} });
const store = new Map<string, string>();
Object.assign(fakeWindow, {
  matchMedia: () => ({ matches: true }),
  sessionStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
});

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
    Object.assign(fakeWindow, { location: { assign: useRouter().push } });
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
    expect(active().textContent).toBe("Pick a league of @a fan");
    expect(pageText()).not.toContain("Your league");

    await click(all().filter((el) => el instanceof FakeInput && el.type === "radio")[1]!);
    expect(syncCalculatorLeague).not.toHaveBeenCalled();
    await click(byRole("button", "Use this league"));
    await tick();
    expect(takeFocusHandoff("league")).toBe(true);
    expect(syncCalculatorLeague).toHaveBeenCalledWith({ sleeperLeagueId: "2", sleeperUserId: "9" });
    expect(useRouter().push).toHaveBeenCalledWith(
      "/tools/trade-calculator?league=2&username=a%20fan&user=9",
    );
  });

  it("takes focus on its heading after No league, and not on a first load", async () => {
    const heading = () => all().find((el) => el.localName === "h2")!;
    expect(active()).not.toBe(heading());
    await unmount();
    requestFocusHandoff("picker");
    await mount(createElement(CalculatorLeaguePicker, { initialUsername: null, notice: null }));
    expect(active()).toBe(heading());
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

  it("moves focus to the username input on a lookup error", async () => {
    vi.mocked(findCalculatorLeagues).mockResolvedValue({
      ok: false,
      error: "Nope.",
      reason: "unknown-user",
    });
    await look("fan");
    expect(active()).toBe(input());
    expect(input().getAttribute("aria-describedby")).toContain("-connect-error");
    expect(byRole("alert").textContent).toBe("Nope.");
    expect(queryRole("button", "Use this league")).toBeNull();
  });

  it("says so when the lookup never comes back", async () => {
    vi.mocked(findCalculatorLeagues).mockRejectedValue(new Error("offline"));
    await look("fan");
    expect(byRole("alert").textContent).toBe(
      "We could not reach the server. Check your connection and try again.",
    );
    expect(active()).toBe(input());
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
      "/tools/trade-calculator?league=1&username=a%20fan&user=9",
    );
    expect(queryRole("alert")).toBeNull();
  });
});
