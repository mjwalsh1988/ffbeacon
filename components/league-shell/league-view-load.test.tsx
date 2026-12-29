/**
 * The league controls that change only the query of their own page load it as
 * a full page: a client navigation for that was fetched and never shown.
 */
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const assign = vi.fn();
const reload = vi.fn();
const replaceState = vi.fn();

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/leagues/55/positional-war",
  useSearchParams: () => new URLSearchParams("username=dana"),
}));

import {
  nameOf,
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { BlueprintControls } from "@/components/league-blueprint/blueprint-controls";
import { LineupControls } from "@/components/league-lineups/lineup-controls";
import { ScheduleControls } from "@/components/league-schedule/schedule-controls";
import { RELEASE_AFTER_MS } from "@/components/use-full-page-load";
import { WarAxisToggle } from "@/components/league-war/war-axis-toggle";

const ORIGIN = "https://example.test";

function stubAddress(address: string) {
  const url = new URL(address, ORIGIN);
  vi.stubGlobal("window", {
    location: {
      href: url.href,
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
      assign,
      reload,
    },
    history: { state: null, replaceState },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

const teams = [1, 2].map((id) => ({
  sleeperRosterId: id,
  teamName: `Team ${id}`,
  ownerHandle: null,
  record: { wins: 1, losses: 0, ties: 0 },
}));
// Only the fields the controls read.
const scheduleTeams = teams as unknown as ComponentProps<typeof ScheduleControls>["teams"];
const lineupTeams = teams as unknown as ComponentProps<typeof LineupControls>["teams"];
const weeks = [1, 2, 3].map((week) => ({
  week,
  isFinal: week === 1,
  isCurrent: week === 2,
  isPlayoffWeek: false,
}));

const byId = (id: string) => (n: TestNode) => n.props.id === id;
const status = (n: TestNode) => n.props.role === "status";

type View = ReturnType<typeof renderInteractive>;

/** Submits the form holding the button, as a press or Enter would. */
function submit(view: View, buttonId: string) {
  const form = view.one((n) => n.tag === "form" && view.all(byId(buttonId), n).length === 1, "form");
  const preventDefault = vi.fn();
  view.change(
    {
      tag: "form",
      children: [],
      props: { onChange: () => (form.props.onSubmit as (e: unknown) => void)({ preventDefault }) },
    },
    "",
  );
  expect(preventDefault).toHaveBeenCalled();
}

const button = (view: View, id: string) => view.one(byId(id), id);

/** The text the button is described by, or null. */
function reasonOf(view: View, id: string) {
  const describedBy = button(view, id).props["aria-describedby"] as string | undefined;
  return describedBy ? textOf(view.one(byId(describedBy), "reason")) : null;
}

beforeEach(() => stubAddress("/leagues/55/matchups"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Matchups controls", () => {
  const render = () =>
    renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername="dana"
        view="week"
        week={2}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
      />,
    );

  it("only chooses when the select changes, and loads from the button", () => {
    const view = render();
    expect(nameOf(button(view, "schedule-week-show"))).toBe("Show week");
    expect(button(view, "schedule-week-show").props["aria-disabled"]).toBe(true);
    expect(reasonOf(view, "schedule-week-show")).toBe("Already showing week 2.");
    submit(view, "schedule-week-show");

    view.change(view.one(byId("schedule-week-select"), "week select"), "1");
    expect(assign).not.toHaveBeenCalled();
    expect(button(view, "schedule-week-show").props["aria-disabled"]).toBeUndefined();
    expect(reasonOf(view, "schedule-week-show")).toBeNull();

    submit(view, "schedule-week-show");
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=week&week=1&username=dana#schedule-week-show",
    );
    expect(button(view, "schedule-week-show").props["aria-disabled"]).toBe(true);
    expect(push).not.toHaveBeenCalled();

    const select = view.one(byId("schedule-week-select"), "week select");
    expect(select.props["aria-disabled"]).toBe(true);
    expect(select.props.value).toBe(1);
    expect(textOf(view.one(status, "status"))).toBe("Loading week 1.");

    view.click(view.one(byId("schedule-week-next"), "next"));
    view.change(select, "3");
    submit(view, "schedule-week-show");
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on the stepper, or the select when the stepper ends", () => {
    const view = render();
    view.click(view.one(byId("schedule-week-next"), "next"));
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=week&week=3&username=dana#schedule-week-select",
    );
  });

  it("loads the team view from the view button", () => {
    const view = render();
    view.click(view.one(byId("schedule-view-team"), "by team"));
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=team&roster=1&username=dana#schedule-view-team",
    );
  });

  it("offers the bracket only to a league with one, and loads it without a week", () => {
    expect(() => render().one(byId("schedule-view-bracket"), "bracket")).toThrow();
    stubAddress("/leagues/55/matchups?view=week&week=2&username=dana");
    const view = renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername="dana"
        view="week"
        week={2}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
        showBracket
      />,
    );
    view.click(view.one(byId("schedule-view-bracket"), "bracket"));
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=bracket&username=dana#schedule-view-bracket",
    );
  });

  it("reloads when only the fragment would differ", () => {
    stubAddress("/leagues/55/matchups?view=week&week=2&username=dana");
    const view = render();
    view.click(view.one(byId("schedule-view-week"), "by week"));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("focus on the new page", () => {
  const focus = vi.fn();
  const arrive = (hash: string, elements: Record<string, { disabled?: boolean }>) => {
    stubAddress(`/leagues/55/matchups?view=week&week=1#${hash}`);
    vi.stubGlobal("document", {
      getElementById: (id: string) =>
        elements[id] ? { ...elements[id], focus: () => focus(id) } : null,
    });
    return renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername={null}
        view="week"
        week={1}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
      />,
    );
  };

  it("focuses the named control once and drops the fragment", () => {
    const view = arrive("schedule-week-show", { "schedule-week-show": {} });
    view.change(view.one(byId("schedule-week-select"), "week select"), "2");
    expect(focus.mock.calls).toEqual([["schedule-week-show"]]);
    expect(replaceState.mock.calls).toEqual([
      [null, "", "/leagues/55/matchups?view=week&week=1"],
    ]);
  });

  it("uses the select when the stepper is disabled", () => {
    arrive("schedule-week-prev", {
      "schedule-week-prev": { disabled: true },
      "schedule-week-select": {},
    });
    expect(focus.mock.calls).toEqual([["schedule-week-select"]]);
  });

  it("leaves another control's fragment alone", () => {
    arrive("war-axis-depth", { "war-axis-depth": {} });
    expect(focus).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe("Lineups controls", () => {
  it("loads the week as a full page, once", () => {
    const view = renderInteractive(
      <LineupControls
        sleeperLeagueId="55"
        linkUsername={null}
        week={3}
        weeks={weeks}
        rosterId={2}
        teams={lineupTeams}
      />,
    );
    view.click(view.one(byId("lineup-week-prev"), "previous"));
    view.click(view.one(byId("lineup-week-prev"), "previous"));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/leagues/55/lineups?roster=2&week=2#lineup-week-prev");
    expect(push).not.toHaveBeenCalled();
  });

  it("loads another team as a full page", () => {
    const view = renderInteractive(
      <LineupControls
        sleeperLeagueId="55"
        linkUsername={null}
        week={3}
        weeks={weeks}
        rosterId={2}
        teams={lineupTeams}
      />,
    );
    expect(reasonOf(view, "lineup-team-show")).toBe("Already showing Team 2.");
    view.change(view.one(byId("lineup-team-select"), "team"), "1");
    expect(assign).not.toHaveBeenCalled();
    submit(view, "lineup-team-show");
    expect(assign).toHaveBeenCalledWith("/leagues/55/lineups?roster=1&week=3#lineup-team-show");
    expect(textOf(view.one(status, "status"))).toBe("Loading Team 1, week 3.");
  });
});

describe("two choices waiting at once", () => {
  const render = () =>
    renderInteractive(
      <LineupControls
        sleeperLeagueId="55"
        linkUsername={null}
        week={3}
        weeks={weeks}
        rosterId={2}
        teams={lineupTeams}
      />,
    );
  const pickBoth = (view: View) => {
    view.change(view.one(byId("lineup-team-select"), "team"), "1");
    view.change(view.one(byId("lineup-week-select"), "week"), "1");
  };

  it.each(["lineup-team-show", "lineup-week-show"])("%s loads both", (id) => {
    const view = render();
    pickBoth(view);
    submit(view, id);
    expect(assign).toHaveBeenCalledWith(`/leagues/55/lineups?roster=1&week=1#${id}`);
    expect(textOf(view.one(status, "status"))).toBe("Loading week 1 for Team 1.");
    expect(view.one(byId("lineup-team-select"), "team").props.value).toBe(1);
  });

  it("keeps the picked team when a stepper is pressed", () => {
    const view = render();
    view.change(view.one(byId("lineup-team-select"), "team"), "1");
    view.click(view.one(byId("lineup-week-prev"), "previous"));
    expect(assign).toHaveBeenCalledWith("/leagues/55/lineups?roster=1&week=2#lineup-week-prev");
    expect(textOf(view.one(status, "status"))).toBe("Loading week 2 for Team 1.");
  });

  it("loads a picked week from Show team", () => {
    const view = render();
    view.change(view.one(byId("lineup-week-select"), "week"), "1");
    expect(reasonOf(view, "lineup-team-show")).toBeNull();
    submit(view, "lineup-team-show");
    expect(assign).toHaveBeenCalledWith("/leagues/55/lineups?roster=2&week=1#lineup-team-show");
  });
});

describe("the rest of the address is kept", () => {
  it("on Matchups, dropping only the other view's param", () => {
    stubAddress("/leagues/55/matchups?view=week&week=2&source=ktc");
    const view = renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername={null}
        view="week"
        week={2}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
      />,
    );
    view.click(view.one(byId("schedule-view-team"), "by team"));
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=team&source=ktc&roster=1#schedule-view-team",
    );
  });

  it("on Lineups and Blueprint", () => {
    stubAddress("/leagues/55/lineups?source=ktc&username=dana");
    const lineups = renderInteractive(
      <LineupControls
        sleeperLeagueId="55"
        linkUsername={null}
        week={3}
        weeks={weeks}
        rosterId={2}
        teams={lineupTeams}
      />,
    );
    lineups.click(lineups.one(byId("lineup-week-prev"), "previous"));
    expect(assign).toHaveBeenLastCalledWith(
      "/leagues/55/lineups?source=ktc&username=dana&roster=2&week=2#lineup-week-prev",
    );

    stubAddress("/leagues/55/game-plan?source=ktc");
    const blueprint = renderInteractive(
      <BlueprintControls sleeperLeagueId="55" linkUsername={null} rosterId={1} teams={lineupTeams} />,
    );
    blueprint.change(blueprint.one(byId("blueprint-team-select"), "team"), "2");
    submit(blueprint, "blueprint-team-show");
    expect(assign).toHaveBeenLastCalledWith(
      "/leagues/55/game-plan?source=ktc&roster=2#blueprint-team-show",
    );
  });
});

describe("a select the browser restored", () => {
  it("is taken as the pick, so the button is not inert", () => {
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "schedule-week-select" ? { value: "3" } : null),
    });
    const view = renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername={null}
        view="week"
        week={2}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
      />,
    );
    const select = view.one(byId("schedule-week-select"), "week select");
    expect(select.props.value).toBe(3);
    expect(select.props.autoComplete).toBe("off");
    expect(reasonOf(view, "schedule-week-show")).toBeNull();
    submit(view, "schedule-week-show");
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/matchups?view=week&week=3#schedule-week-show",
    );
  });
});

describe("focus already moved by the reader", () => {
  it("stays where it is, and the fragment is still dropped", () => {
    const focus = vi.fn();
    stubAddress("/leagues/55/matchups?view=week&week=1#schedule-week-show");
    vi.stubGlobal("document", {
      body: {},
      activeElement: {},
      getElementById: () => ({ focus }),
    });
    renderInteractive(<WarAxisToggle mode="rank" />);
    renderInteractive(
      <ScheduleControls
        sleeperLeagueId="55"
        linkUsername={null}
        view="week"
        week={1}
        rosterId={null}
        weeks={weeks}
        teams={scheduleTeams}
      />,
    );
    expect(focus).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/leagues/55/matchups?view=week&week=1");
  });
});

describe("a load that never arrives", () => {
  afterEach(() => vi.useRealTimers());

  it("releases the control and clears the sentence", () => {
    vi.useFakeTimers();
    const view = renderInteractive(<WarAxisToggle mode="rank" />);
    view.click(view.one(byId("war-axis-depth"), "depth"));
    expect(view.one(byId("war-axis-depth"), "depth").props["aria-checked"]).toBe(true);
    vi.advanceTimersByTime(RELEASE_AFTER_MS);
    // The harness renders again on an event; this repeat press is one.
    view.click(view.one(byId("war-axis-rank"), "rank"));
    const depth = view.one(byId("war-axis-depth"), "depth");
    expect(depth.props["aria-checked"]).toBe(false);
    expect(depth.props["aria-disabled"]).toBeUndefined();
    expect(textOf(view.one(status, "status"))).toBe("");
  });
});

describe("Blueprint controls and the chart axis", () => {
  it("loads another blueprint as a full page", () => {
    const view = renderInteractive(
      <BlueprintControls sleeperLeagueId="55" linkUsername={null} rosterId={1} teams={lineupTeams} />,
    );
    view.change(view.one(byId("blueprint-team-select"), "team"), "2");
    expect(assign).not.toHaveBeenCalled();
    submit(view, "blueprint-team-show");
    expect(assign).toHaveBeenCalledWith("/leagues/55/game-plan?roster=2#blueprint-team-show");
    expect(push).not.toHaveBeenCalled();
  });

  it("loads the other axis as a full page, once", () => {
    const view = renderInteractive(<WarAxisToggle mode="rank" />);
    view.click(view.one(byId("war-axis-depth"), "depth"));
    view.click(view.one(byId("war-axis-depth"), "depth"));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(
      "/leagues/55/positional-war?username=dana&war=depth#war-axis-depth",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
