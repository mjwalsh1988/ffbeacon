/**
 * Filters that change only the query of their page: nothing loads on change,
 * one button loads the page and every other choice is kept.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
let search = "";

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/tools/who-should-i-start",
  useSearchParams: () => new URLSearchParams(search),
}));

import {
  renderInteractive,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { WeekSelect } from "@/app/tools/who-should-i-start/week-select";
import { isFocusFragment } from "@/components/fragment-focus";
import { ActivityFilters } from "@/components/league-activity/activity-filters";
import { TransactionFilters } from "@/components/transaction-filters";

beforeEach(() => {
  vi.stubGlobal("window", {
    location: { href: "https://example.test/x", pathname: "/x", search: "", assign },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const select = (n: TestNode) => n.tag === "select";
describe("filters that load the page", () => {
  it("Who Should I Start loads the week only from its button", () => {
    search = "p=1";
    const view = renderInteractive(<WeekSelect currentWeek={3} weeks={[3, 4]} />);
    const onChange = view.one(select, "week").props.onChange as (e: unknown) => void;
    onChange({ target: { value: "4" } });
    view.click({ tag: "button", children: [], props: { onClick: () => {} } });
    expect(assign).not.toHaveBeenCalled();

    const onSubmit = view.one((n) => n.tag === "form", "form").props.onSubmit as (
      e: unknown,
    ) => void;
    onSubmit({ preventDefault: vi.fn() });
    expect(assign).toHaveBeenCalledWith(
      "/tools/who-should-i-start?p=1&week=4#start-sit-week-show",
    );
  });

  it("Transactions keeps the type when the week changes", () => {
    search = "type=waiver&team=2";
    const view = renderInteractive(
      <TransactionFilters
        sleeperLeagueId="55"
        types={[{ value: "waiver", label: "Waivers", count: 1 }]}
        teams={[{ rosterId: 2, label: "Team 2" }]}
        weeks={[2, 1]}
        defaultType="trade"
        allTypesValue="all"
      />,
    );
    const onChange = view.one(select, "week").props.onChange as (e: unknown) => void;
    onChange({ target: { value: "2" } });
    view.click({ tag: "button", children: [], props: { onClick: () => {} } });
    expect(assign).not.toHaveBeenCalled();

    const onSubmit = view.one((n) => n.tag === "form", "form").props.onSubmit as (
      e: unknown,
    ) => void;
    onSubmit({ preventDefault: vi.fn() });
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/transactions?type=waiver&team=2&week=2#transaction-filters-show",
    );
  });

  it("each activity chip names itself, and only known fragments take focus", () => {
    const html = renderToStaticMarkup(
      <ActivityFilters
        state={{
          basePath: "/leagues/55",
          carry: { acat: "moves" },
          anchor: "#league-activity-title",
          category: "moves" as never,
          available: [],
          rosterId: null,
          teams: [{ rosterId: 2, label: "Team 2" }],
          showTeams: true,
        }}
      />,
    );
    expect(html).toContain("acat=moves&amp;ateam=2#activity-filter-team-2");
    expect(html).toContain('id="activity-filter-team-2"');
    expect(isFocusFragment("activity-filter-team-2")).toBe(true);
    expect(isFocusFragment("league-section-nav")).toBe(true);
    expect(isFocusFragment("anything-else")).toBe(false);
  });
});
