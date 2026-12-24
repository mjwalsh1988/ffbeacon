/** Somebody else's leagues on the Breakdown: named as theirs, with a way back. */
import "../trade-calculator/characterization-dom";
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
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaguePanel } from "./league-panel";
import { connectBreakdownLeagues } from "./actions";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

vi.mock("./actions", () => ({ connectBreakdownLeagues: vi.fn(), syncBreakdownLeague: vi.fn() }));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn(), clearSleeperHandle: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

const SAVED = {
  kind: "member-saved",
  handle: { username: "me", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null },
} satisfies HandleGateState;

const list = (...names: string[]) => ({
  ok: true,
  sleeperUserId: "1",
  leagues: names.map((name, i) => ({
    sleeperLeagueId: String(i + 1),
    name,
    season: "2026",
    rosterId: i === 0 ? 1 : null,
    synced: true,
    teams: 12,
    avatar: null,
    categoryKey: "redraft",
  })),
});
const answer = (value: unknown) => vi.mocked(connectBreakdownLeagues).mockResolvedValueOnce(value as never);
const box = () => all().find((el) => el.id.endsWith("-username"))!;
const submitButton = () => all().find((el) => el.getAttribute("type") === "submit")!;
const open = async (handleGate: HandleGateState) => {
  await mount(
    createElement(LeaguePanel, {
      active: null,
      handleGate,
      defaultSeason: "2026",
      applyHrefBase: "/tools/who-should-i-start",
      clearHref: "/tools/who-should-i-start",
    }),
  );
  await tick();
};
async function lookUp(name: string) {
  await type(box(), name);
  submitButton().focus();
  await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
  await tick();
}

describe("Who Should I Start panel, looking somebody else up", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("FormData", class {});
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    vi.mocked(connectBreakdownLeagues).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("names their leagues, lands on the heading, and goes back to the reader's own", async () => {
    answer(list("Home"));
    await open(SAVED);
    expect(pageText()).toContain("Your 2026 leagues");
    answer(list("Alpha", "Bravo"));
    await click(byRole("button", "Look up a username"));
    await lookUp("rival");
    expect(pageText()).toContain("Showing leagues for @rival");
    expect(pageText()).toContain("Loaded 2 leagues for @rival.");
    expect(pageText()).toContain("We could not find a team of @rival in it");
    expect(pageText()).not.toMatch(/Your 2026 leagues|your team/);
    expect(active().textContent).toBe("2026 leagues for @rival");

    answer(list("Home"));
    await click(byRole("button", "Show my own leagues"));
    await tick();
    expect(connectBreakdownLeagues).toHaveBeenLastCalledWith({ saved: true, season: "2026" });
    expect(active().textContent).toBe("Your 2026 leagues");
    expect(queryRole("button", "Show my own leagues")).toBeNull();
  });

  it("ties a failed lookup to its box, keeps focus in the form and the list on screen", async () => {
    answer(list("Home"));
    await open(SAVED);
    await click(byRole("button", "Look up a username"));
    let finish!: (value: unknown) => void;
    vi.mocked(connectBreakdownLeagues).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve as never;
      }) as never,
    );
    await lookUp("rivla");
    expect(submitButton().disabled).toBe(false);
    expect(submitButton().getAttribute("aria-disabled")).toBe("true");
    expect(active()).toBe(submitButton());
    await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
    expect(connectBreakdownLeagues).toHaveBeenCalledTimes(2);

    finish({ ok: false, reason: "not-found", error: "No such user." });
    await tick();
    const alert = byRole("alert");
    expect(alert.textContent).toBe("No such user.");
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(box().getAttribute("aria-describedby")).toBe(alert.id);
    expect(active()).toBe(box());
    expect(pageText()).toContain("Your 2026 leagues");
    expect(pageText().split("No such user.")).toHaveLength(2);
  });

  it("names a guest's lookup instead of calling it theirs", async () => {
    await open({ kind: "guest" });
    await click(byRole("button", "Connect a league"));
    answer(list("Alpha"));
    await lookUp("rival");
    expect(pageText()).toContain("2026 leagues for @rival");
    expect(pageText()).not.toContain("Your 2026 leagues");
    expect(active().textContent).toBe("2026 leagues for @rival");
  });
});
