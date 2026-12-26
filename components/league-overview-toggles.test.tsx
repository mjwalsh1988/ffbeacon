/**
 * The Power Pulse / Team value toggle and the draft picks switch change only
 * the query of their own page, so they load it as a full page: a client
 * navigation for that was fetched and never shown.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
const reload = vi.fn();
let search = "";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/leagues/55",
  useSearchParams: () => new URLSearchParams(search),
}));

import {
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { PicksToggle } from "@/components/picks-toggle";
import { RankModeToggle } from "@/components/power-pulse/rank-mode-toggle";

const byId = (id: string) => (n: TestNode) => n.props.id === id;
const status = (n: TestNode) => n.props.role === "status";

beforeEach(() => {
  search = "";
  vi.stubGlobal("window", {
    location: {
      href: "https://example.test/leagues/55",
      pathname: "/leagues/55",
      search: "",
      hash: "",
      assign,
      reload,
    },
    history: { state: null, replaceState: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("RankModeToggle", () => {
  it("loads the team value page once, keeps the choice and says it is loading", () => {
    const view = renderInteractive(<RankModeToggle mode="pulse" pulseAvailable />);
    view.click(view.one(byId("rank-mode-value"), "value"));
    view.click(view.one(byId("rank-mode-value"), "value"));

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/leagues/55?rank=value#rank-mode-value");
    const value = view.one(byId("rank-mode-value"), "value");
    expect(value.props["aria-checked"]).toBe(true);
    expect(value.props.disabled).toBeUndefined();
    expect(textOf(view.one(status, "status"))).toBe("Loading the team value rankings.");
  });

  it("drops only the rank parameter going back to Power Pulse", () => {
    search = "rank=value&picks=off";
    const view = renderInteractive(<RankModeToggle mode="value" pulseAvailable />);
    view.click(view.one(byId("rank-mode-pulse"), "pulse"));

    expect(assign).toHaveBeenCalledWith("/leagues/55?picks=off#rank-mode-pulse");
  });
});

describe("PicksToggle", () => {
  it("loads the page without picks once and keeps focusable while loading", () => {
    search = "rank=value";
    const view = renderInteractive(<PicksToggle includePicks />);
    view.click(view.one(byId("picks-toggle"), "switch"));
    view.click(view.one(byId("picks-toggle"), "switch"));

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/leagues/55?rank=value&picks=off#picks-toggle");
    const control = view.one(byId("picks-toggle"), "switch");
    expect(control.props["aria-checked"]).toBe(false);
    expect(control.props["aria-disabled"]).toBe(true);
    expect(control.props.disabled).toBeUndefined();
    expect(textOf(view.one(status, "status"))).toBe("Loading values without draft picks.");
  });

  it("has one short name in both states, with the switch role carrying the state", () => {
    for (const includePicks of [true, false]) {
      const view = renderInteractive(<PicksToggle includePicks={includePicks} />);
      const control = view.one(byId("picks-toggle"), "switch");
      expect(control.props["aria-label"]).toBe("Include draft picks in power rankings");
      expect(control.props["aria-checked"]).toBe(includePicks);
    }
  });

  it("turns picks back on", () => {
    search = "picks=off";
    window.location.search = "?picks=off";
    const view = renderInteractive(<PicksToggle includePicks={false} />);
    view.click(view.one(byId("picks-toggle"), "switch"));

    expect(assign).toHaveBeenCalledWith("/leagues/55#picks-toggle");
  });
});
