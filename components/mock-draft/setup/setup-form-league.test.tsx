/** The setup form when a league filled some of it in (design spec 5). */

import "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, active, click, description, fire, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, type AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DYNASTY_CPU_WEIGHTS } from "@/lib/mock-draft/kinds/dynasty-startup";
import type { FormatChoice } from "@/lib/mock-draft/types";
import { button, hasButton, tags, text } from "../draft/draft-fixtures";
import { LeagueProblemNotice } from "./league-problem-notice";
import { SetupForm, type SetupFormProps, type SetupPrefill } from "./setup-form";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => createElement("a", props),
}));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  onCreate.mockReset().mockResolvedValue({ ok: false, message: "No." });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const format = (slug: string, isSuperflex: boolean, isTePremium = false): FormatChoice => ({
  slug,
  displayName: slug,
  scoringType: "ppr",
  isSuperflex,
  isTePremium,
  tePremiumBonus: isTePremium ? 0.5 : 0,
});
const lineup = { QB: 1, RB: 2, WR: 3, TE: 2, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 };
const TEAMS_NOTE = "Your league has 32 teams. Mock drafts go up to 16, so this one has 16.";
const prefill: SetupPrefill = {
  leagueName: "Alpha Squad",
  leagueId: "1312",
  roomName: "Alpha Squad mock draft",
  formatSlug: "sf-tep",
  teams: 16,
  rounds: 28,
  lineup,
  notes: [
    { field: "teams", kind: "different", text: TEAMS_NOTE },
    { field: "formatSlug", kind: "about", text: "ABOUT TIGHT ENDS" },
    { field: "rounds", kind: "about", text: "ABOUT TAXI" },
  ],
};
const onCreate = vi.fn<SetupFormProps["onCreate"]>();
const props: SetupFormProps = {
  kindSlug: "dynasty-startup",
  cpuProfile: DYNASTY_CPU_WEIGHTS,
  formats: [format("one", false), format("sf", true), format("sf-tep", true, true)],
  memberName: "Jo",
  rookieClassYear: 2027,
  sourceName: "FF Beacon",
  adpDates: {},
  boardOffer: "buy",
  myBoards: [],
  staffBoards: [],
  prefill,
  onCreate,
};

const radio = (name: string) => tags("input").find((el) => accessibleName(el) === name)!;
const legends = () => tags("legend").map((el) => el.textContent);
const facts = () => tags("dd").map((el) => el.textContent.trim());
const toggle = () => tags("button").find((el) => el.textContent.includes("Change these settings"))!;
const submit = async () => {
  await fire(tags("form")[0]!, "submit");
  await tick();
};

const LEFT = [
  "Time per pick",
  "When time runs out",
  "Computer speed",
  "Draft order",
  "Next year's rookie picks",
  "Team order",
  "Who can watch",
  "Chat",
];

it("names the league, lists what it filled in and asks only what is left", async () => {
  await mount(<SetupForm {...props} />);
  expect(tags("h2")[0]!.textContent).toBe("Filled in from Alpha Squad");
  expect(facts().slice(0, 5)).toEqual([
    "Superflex, TE premium, PPR",
    "ABOUT TIGHT ENDS",
    "16",
    "28",
    "1 QB, 2 RB, 3 WR, 2 TE, 2 FLEX, 1 SUPERFLEX",
  ]);
  expect(tags("h3")[0]!.textContent).toBe("What is different from your league");
  expect(tags("h3")).toHaveLength(1);
  expect(tags("li").filter((el) => el.textContent.includes("ABOUT"))).toHaveLength(0);
  expect(text()).toContain("ABOUT TAXI");
  expect(text()).not.toContain("From your league");
  expect(text()).toContain(TEAMS_NOTE);
  // One name for the format on the page.
  expect(text()).not.toContain("sf-tep");
  expect(legends()).toEqual(LEFT);
  expect(text()).not.toContain("Or choose another length");
  expect(hasButton("1 Clock")).toBe(true);
  expect(hasButton("3 Invite")).toBe(true);
  expect(text()).toContain("Step 1 Set the clock");
  expect(text()).not.toContain("Pick a format");
});

it("says it once and leaves focus alone on arrival", async () => {
  await mount(<SetupForm {...props} />);
  expect(said).toEqual([
    "Some of your settings were filled in from Alpha Squad. One setting is different from your league.",
  ]);
  expect(active()?.tagName ?? "BODY").toBe("BODY");
});

it("opens the filled in questions in place, and puts focus back when done", async () => {
  await mount(<SetupForm {...props} />);
  const region = () => tags("div").find((el) => el.getAttribute("id") === toggle().getAttribute("aria-controls"))!;
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(toggle().getAttribute("type")).toBe("button");
  expect(region().hasAttribute("hidden")).toBe(true);
  await click(toggle());
  await tick();
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  expect(region().hasAttribute("hidden")).toBe(false);
  expect(active().textContent).toBe("Settings from your league");
  expect(legends()).toEqual(["Format", "Teams", "Rounds", ...LEFT]);
  await click(button("Done changing"));
  await tick();
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(active()).toBe(toggle());
  expect(legends()).toEqual(LEFT);
});

it("sends the league's settings and the room name as they are", async () => {
  await mount(<SetupForm {...props} />);
  await submit();
  expect(onCreate.mock.calls[0]![0]).toMatchObject({
    roomName: "Alpha Squad mock draft",
    formatSlug: "sf-tep",
    teams: 16,
    rounds: 28,
    lineup,
    pickTimerSeconds: 60,
    draftOrder: "snake",
  });
  expect(onCreate.mock.calls[0]![0]).not.toHaveProperty("notes");
  expect(onCreate.mock.calls[0]![0]).not.toHaveProperty("leagueName");
});

it("sends a changed setting, marks it and drops its sentence, after closing too", async () => {
  await mount(<SetupForm {...props} />);
  await click(toggle());
  await click(radio("14"));
  await click(button("Done changing"));
  expect(facts()[2]).toBe("14 Changed");
  expect(text()).not.toContain(TEAMS_NOTE);
  await submit();
  expect(onCreate.mock.calls[0]![0]).toMatchObject({ teams: 14, rounds: 28, lineup });
});

it("keeps the league's spots when the format changes, and says which one had to move", async () => {
  const MOVED = "The starting lineup changed to fit this format: 1 superflex spot removed. The other spots are the same.";
  const spots = () => facts().find((fact) => fact.includes(" RB, "));
  await mount(<SetupForm {...props} />);
  await click(toggle());
  said.length = 0;
  await click(radio("Superflex"));
  expect(spots()).toBe("1 QB, 2 RB, 3 WR, 2 TE, 2 FLEX, 1 SUPERFLEX");
  expect(text()).not.toContain("ABOUT TIGHT ENDS");
  expect(said).toEqual([]);
  await click(radio("1QB"));
  expect(spots()).toBe("1 QB, 2 RB, 3 WR, 2 TE, 2 FLEX Changed");
  expect(said).toEqual([MOVED]);
  expect(text().split(MOVED)).toHaveLength(2);
  await click(button("Done changing"));
  expect(text().split(MOVED)).toHaveLength(2);
  await submit();
  expect(onCreate.mock.calls[0]![0]).toMatchObject({ formatSlug: "one", lineup: { ...lineup, SUPER_FLEX: 0 } });
});

it("keeps the tight end sentence in a format with the same bonus", async () => {
  await mount(<SetupForm {...props} formats={[...props.formats, format("one-tep", false, true)]} />);
  await click(toggle());
  await click(radio("1QB, TE premium"));
  expect(text()).toContain("ABOUT TIGHT ENDS");
  await click(radio("1QB"));
  expect(text()).not.toContain("ABOUT TIGHT ENDS");
});

it("says when the league's own lineup is back", async () => {
  await mount(<SetupForm {...props} />);
  await click(toggle());
  await click(radio("1QB"));
  await click(radio("Superflex, TE premium"));
  expect(said.at(-1)).toBe("The starting lineup is the one from your league again.");
  expect(text()).not.toContain("changed to fit this format");
});

it("keeps what it could not tell apart from what is different", async () => {
  const CHECK = "We could not tell how many teams your league has, so check the number.";
  await mount(<SetupForm {...props} prefill={{ ...prefill, notes: [{ field: "teams", kind: "check", text: CHECK }] }} />);
  expect(tags("h3").map((el) => el.textContent)).toEqual(["What to check"]);
  expect(said).toEqual(["Some of your settings were filled in from Alpha Squad. One setting needs a look."]);
});

it("has a way back to the league", async () => {
  await mount(<SetupForm {...props} />);
  expect(tags("a").find((el) => el.textContent === "Back to Alpha Squad")?.getAttribute("href")).toBe("/leagues/1312");
});

it("opens by itself when a filled in setting is refused, and links to it", async () => {
  const message = "Teams must be 10, 12, 14 or 16.";
  onCreate.mockResolvedValue({ ok: false, message: "Fix these.", errors: [{ field: "teams", message }] });
  await mount(<SetupForm {...props} />);
  await submit();
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  expect(description(radio("16"))).toContain(message);
  await click(tags("a").find((el) => el.textContent === message)!);
  await tick();
  expect(active()).toBe(radio("16"));
});

it("walks the three steps that are left", async () => {
  await mount(<SetupForm {...props} />);
  expect(hasButton("Back")).toBe(false);
  expect(hasButton("Create the room now")).toBe(true);
  await click(button("Next: Extras"));
  expect(active().textContent).toBe("Step 2 Add extras");
  await click(button("Back"));
  expect(active().textContent).toBe("Step 1 Set the clock");
});

it.each([
  [{ code: "failed" as const, leagueId: "1312" }, "We could not load that league just now", ["/mock-draft/new?league=1312"]],
  [{ code: "not_found" as const }, "We could not find that league", []],
  [{ code: "not_dynasty" as const, leagueName: "DARN" }, "nothing was filled in from DARN", []],
])("says why a league was not used, once: %o", async (problem, words, links) => {
  await mount(<LeagueProblemNotice problem={problem} />);
  expect(text()).toContain(words);
  expect(said).toHaveLength(1);
  expect(tags("a").map((el) => el.getAttribute("href"))).toEqual(links);
});
