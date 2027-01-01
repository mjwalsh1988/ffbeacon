import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  fire,
  mount,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { redirect } from "next/navigation";
import { createElement, type AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getKind } from "@/lib/mock-draft/kinds";
import { DYNASTY_CPU_WEIGHTS } from "@/lib/mock-draft/kinds/dynasty-startup";
import type { FormatChoice, RoomSettings } from "@/lib/mock-draft/types";
import { button, hasButton, tags, text } from "../draft/draft-fixtures";
import { formatTiles, lineupText, SetupForm, type SetupEditProps, type SetupFormProps } from "./setup-form";

const said: string[] = [];
const push = vi.fn();
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push }),
}));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => createElement("a", props),
}));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  push.mockReset();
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

const props: SetupFormProps = {
  kindSlug: "dynasty-startup",
  cpuProfile: DYNASTY_CPU_WEIGHTS,
  formats: [format("dynasty-ppr-1qb", false), format("dynasty-ppr-sflex", true)],
  memberName: "Jo",
  rookieClassYear: 2027,
  sourceName: "FF Beacon",
  adpDates: {},
  boardOffer: "buy",
  myBoards: [],
  staffBoards: [],
  onCreate: async () => ({ ok: true, code: "abc" }),
};

const radio = (name: string) => tags("input").find((el) => accessibleName(el) === name)!;
const nameField = () => tags("input").find((el) => el.getAttribute("type") === "text")!;
const submit = async () => {
  await fire(tags("form")[0]!, "submit");
  await tick();
};
const summary = () => tags("div").find((el) => el.getAttribute("role") === "group" && el.getAttribute("tabindex") === "-1")!;

it("labels every control and submits the defaults", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  await mount(<SetupForm {...props} onCreate={onCreate} />);
  for (const control of [...tags("input"), ...tags("select")]) expect(accessibleName(control)).not.toBe("");
  expect(accessibleName(nameField())).toBe("Room name");
  expect(accessibleName(tags("select")[0]!)).toBe("Or choose another length");
  expect(tags("legend").map((el) => el.textContent)).toEqual([
    "Format",
    "Teams",
    "Rounds",
    "Time per pick",
    "When time runs out",
    "Computer speed",
    "Draft order",
    "Next year's rookie picks",
    "Team order",
    "Who can watch",
    "Chat",
  ]);
  await submit();
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({ formatSlug: "dynasty-ppr-sflex", teams: 12, rounds: 20 }),
    { id: "values", formatSlug: null },
  );
  expect(push).toHaveBeenCalledWith("/mock-draft/abc");
  // Busy until the page leaves, and a second press does nothing.
  expect(button("Creating").getAttribute("aria-disabled")).toBe("true");
  await submit();
  expect(onCreate).toHaveBeenCalledOnce();
});

it("shows conditional choices and updates the room panel", async () => {
  await mount(<SetupForm {...props} />);
  await click(radio("Wait"));
  expect(text()).not.toContain("Computer speed");
  await click(radio("Include"));
  await click(radio("3RR"));
  expect(text()).toContain("Rounds of rookie picks");
  expect(text()).toContain("48 picks, 2027 1.01 to 4.12");
  expect(text()).toContain("Snake with 3RR");
  expect(text()).toContain("Draft waits");
});

it("resets the lineup with the format until a spot is edited", async () => {
  await mount(<SetupForm {...props} />);
  expect(text()).toContain("1 QB, 2 RB, 3 WR, 1 TE, 2 FLEX, 1 SUPERFLEX");
  await click(radio("1QB"));
  expect(text()).toContain("1 QB, 2 RB, 3 WR, 1 TE, 2 FLEX");
  expect(text()).not.toContain("SUPERFLEX,");
  await click(button("Add one Running back spot"));
  await click(radio("Superflex"));
  expect(text()).toContain("1 QB, 3 RB, 3 WR, 1 TE, 2 FLEX");
  expect(text()).not.toContain("1 SUPERFLEX");
});

it("focuses the error summary, ties each message to its field and links to it", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  await mount(<SetupForm {...props} onCreate={onCreate} />);
  await type(nameField(), "   ");
  await submit();
  expect(onCreate).not.toHaveBeenCalled();
  expect(active()).toBe(summary());
  expect(accessibleName(summary())).toBe("Fix 1 thing before you create the room");
  expect(nameField().getAttribute("aria-invalid")).toBe("true");
  expect(description(nameField())).toBe("Room name must be 1 to 60 characters.");
  expect(hasButton("5 Invite, has an error Fix")).toBe(true);
  await click(tags("a").find((el) => el.textContent === "Room name must be 1 to 60 characters.")!);
  expect(active()).toBe(nameField());
  await type(nameField(), "Ours");
  await tick();
  expect(nameField().hasAttribute("aria-invalid")).toBe(false);
});

it("reports a lineup that cannot be filled", async () => {
  await mount(<SetupForm {...props} />);
  for (const slot of ["Quarterback", "Running back", "Wide receiver", "Tight end", "Flex (RB, WR or TE)"]) {
    for (let i = 0; i < 6; i += 1) await click(button(`Add one ${slot} spot`));
  }
  await submit();
  expect(text()).toContain("The starting lineup cannot have more spots than there are rounds.");
});

it("shows server field errors, and links to the checked radio", async () => {
  await mount(
    <SetupForm {...props} onCreate={async () => ({ ok: false, message: "Fix these.", errors: [{ field: "teams", message: "Teams must be 10, 12, 14 or 16." }] })} />,
  );
  await submit();
  await click(tags("a").find((el) => el.textContent.startsWith("Teams must"))!);
  expect(active()).toBe(radio("12"));
});

it.each([
  [{ ok: false as const, message: "" }, "The room was not created. Your choices are still here. Try again."],
  [{ ok: false as const, message: "Too many tries. Wait a minute." }, "Too many tries. Wait a minute."],
  [
    { ok: false as const, message: "You have 5 open rooms.", openRooms: [{ code: "abc", name: "Old room" }] },
    "You have 5 open rooms.",
  ],
])("says why the room was not created: %o", async (result, message) => {
  await mount(<SetupForm {...props} onCreate={async () => result} />);
  await submit();
  expect(accessibleName(summary())).toBe(message);
  expect(active()).toBe(summary());
  expect(hasButton("Create the room")).toBe(true);
  if ("openRooms" in result) expect(tags("a").map((el) => el.textContent)).toContain("Old room");
});

it("does not claim to know what happened when the connection is lost", async () => {
  await mount(<SetupForm {...props} onCreate={() => Promise.reject(new Error("offline"))} />);
  await submit();
  expect(accessibleName(summary())).toBe(
    "We could not tell if the room was created. Check your rooms before you try again.",
  );
  const link = tags("a").find((el) => el.textContent === "Check your rooms")!;
  expect(link.getAttribute("href")).toBe("/tools/mock-draft");
  expect(hasButton("Create the room")).toBe(true);
});

it("rethrows a redirect and stays busy", async () => {
  let thrown: unknown;
  try {
    redirect("/mock-draft/abc");
  } catch (error) {
    thrown = error;
  }
  const before = process.listeners("unhandledRejection");
  const seen: unknown[] = [];
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", (reason) => seen.push(reason));
  try {
    await mount(<SetupForm {...props} onCreate={() => Promise.reject(thrown)} />);
    await submit();
    vi.useRealTimers();
    await new Promise((done) => setTimeout(done, 20));
  } finally {
    process.removeAllListeners("unhandledRejection");
    for (const listener of before) process.on("unhandledRejection", listener);
  }
  expect(seen).toEqual([thrown]);
  expect(text()).not.toContain("not created");
  expect(text()).not.toContain("could not tell");
  expect(button("Creating").getAttribute("aria-disabled")).toBe("true");
});

it("carries a list order that was not saved to the room", async () => {
  await mount(<SetupForm {...props} onCreate={async () => ({ ok: true, code: "abc", orderingFailed: true })} />);
  await submit();
  expect(push).toHaveBeenCalledWith("/mock-draft/abc?order=failed");
});

it("sends a room name only once the member has typed one", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: false, message: "No." }));
  await mount(<SetupForm {...props} onCreate={onCreate} />);
  await submit();
  expect(onCreate.mock.calls[0]![0]).not.toHaveProperty("roomName");
  await type(nameField(), "Ours");
  await submit();
  expect(onCreate.mock.calls[1]![0]).toHaveProperty("roomName", "Ours");
});

it("clears a lineup error when the rounds change", async () => {
  await mount(<SetupForm {...props} />);
  for (const slot of ["Quarterback", "Running back", "Wide receiver", "Tight end", "Flex (RB, WR or TE)"]) {
    for (let i = 0; i < 6; i += 1) await click(button(`Add one ${slot} spot`));
  }
  await submit();
  expect(text()).toContain("cannot have more spots than there are rounds");
  await click(radio("30"));
  expect(text()).not.toContain("cannot have more spots than there are rounds");
  expect(hasButton("2 Size, has an error Fix")).toBe(false);
});

it("names the starting spots as a group and ties the error to it once", async () => {
  await mount(<SetupForm {...props} />);
  const group = () => tags("div").find((el) => el.getAttribute("aria-label") === "Starting lineup")!;
  expect(group().getAttribute("role")).toBe("group");
  for (let i = 0; i < 6; i += 1) await click(button("Add one Quarterback spot"));
  for (const slot of ["Running back", "Wide receiver", "Tight end", "Flex (RB, WR or TE)"]) {
    for (let i = 0; i < 6; i += 1) await click(button(`Add one ${slot} spot`));
  }
  await submit();
  expect(description(group())).toContain("cannot have more spots than there are rounds");
  expect(description(button("Add one Quarterback spot"))).toBe("");
});

it("ignores a prefilled size that the form cannot offer", async () => {
  await mount(
    <SetupForm
      {...props}
      prefill={{ leagueName: "DARN", formatSlug: "dynasty-ppr-1qb", nearestFormat: false, rounds: 8, teams: 8 as never }}
    />,
  );
  expect(text()).toContain("240 picks. 12 teams, 20 rounds.");
});

it("words the board note for the format now chosen", async () => {
  await mount(
    <SetupForm
      {...props}
      boardOffer="member"
      myBoards={[{ boardId: "b1", name: "My startup", formatName: "Dynasty PPR 1QB", formatSlug: "dynasty-ppr-1qb", scope: "RB", playerCount: 4, updatedAt: "2026-12-01T12:00:00Z", mismatch: "Ranks only running backs" }]}
    />,
  );
  await click(button("My rankings, choose a board"));
  expect(text()).toContain("Built for Dynasty PPR 1QB. Ranks only running backs");
  await click(radio("1QB"));
  expect(text()).not.toContain("Built for");
  expect(text()).toContain("Ranks only running backs");
});

it("shows no offer and no error when membership could not be read", async () => {
  await mount(<SetupForm {...props} boardOffer="unknown" myBoards={null} />);
  await click(button("My rankings, choose a board"));
  expect(text()).not.toContain("Beacon Plus");
  expect(text()).not.toContain("could not");
  expect(text()).not.toContain("Loading boards");
  expect(said).not.toContain("Beacon Plus offer. Your list order has not changed.");
});

it("moves between steps and focuses the step heading", async () => {
  await mount(<SetupForm {...props} />);
  expect(hasButton("Back")).toBe(false);
  await click(button("Next: Size"));
  expect(active().textContent).toBe("Step 2 Size the league");
  await click(button("Back"));
  expect(active().textContent).toBe("Step 1 Pick a format");
  await click(button("5 Invite"));
  expect(active().textContent).toBe("Step 5 Invite people");
});

it("says where a league prefill came from", async () => {
  await mount(
    <SetupForm {...props} prefill={{ leagueName: "DARN", formatSlug: "dynasty-ppr-1qb", nearestFormat: true, teams: 10 }} />,
  );
  expect(text()).toContain("Filled in from your league, DARN. This is the closest format we have.");
  expect(text()).toContain("200 picks. 10 teams, 20 rounds.");
});

it("shows the Plus offer only without board access", async () => {
  await mount(<SetupForm {...props} />);
  await click(button("My rankings Beacon Plus"));
  expect(text()).toContain("Draft from your own rankings");
});

it("lets a reader with access pick a board for the new room", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  await mount(
    <SetupForm
      {...props}
      boardOffer="member"
      onCreate={onCreate}
      myBoards={[{ boardId: "b1", name: "My startup", formatName: null, scope: "overall", playerCount: 4, updatedAt: "2026-12-01T12:00:00Z", mismatch: null, formatSlug: null }]}
    />,
  );
  await click(button("My rankings, choose a board"));
  expect(text()).not.toContain("Beacon Plus");
  await click(button("Use this board My startup"));
  expect(said).toContain("Your list follows My startup.");
  expect(hasButton("Refresh from my board My startup")).toBe(false);
  await submit();
  expect(onCreate.mock.calls[0]![1]).toEqual({ id: "my_board", boardId: "b1" });
});

it("keeps a format's own name when the short one would repeat, and words a lineup", () => {
  const tiles = formatTiles([format("a", true), format("b", true), format("c", false, true)]);
  expect(tiles.map((tile) => tile.title)).toEqual(["a", "b", "1QB, TE premium"]);
  expect(lineupText({ QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 })).toBe("No starting spots");
});

const current: RoomSettings = {
  ...getKind("dynasty-startup")!.defaults,
  roomName: "Our room",
  draftKind: "dynasty-startup",
  formatSlug: "dynasty-ppr-sflex",
  lineup: getKind("dynasty-startup")!.defaultLineup(props.formats[1]!),
  teams: 12,
  rounds: 20,
  cpuAutopick: true,
};
const editProps: SetupEditProps = {
  mode: "edit",
  kindSlug: "dynasty-startup",
  cpuProfile: DYNASTY_CPU_WEIGHTS,
  formats: props.formats,
  memberName: "Jo",
  rookieClassYear: 2027,
  current,
  peopleCount: 11,
  onSave: async () => ({ ok: true }),
  onSaved: () => {},
};

it("edits a lobby with its own values, one step at a time and h3 headings", async () => {
  await mount(<SetupForm {...editProps} />);
  expect((nameField() as unknown as { value: string }).value).toBe("Our room");
  expect(tags("h2")).toHaveLength(0);
  expect(tags("h3")).toHaveLength(5);
  const hidden = tags("section").filter((el) => el.getAttribute("class")!.includes("hidden"));
  expect(hidden).toHaveLength(4);
  expect(hidden.some((el) => el.getAttribute("class")!.includes("lg:block"))).toBe(false);
  expect(text()).not.toContain("Your list order");
  expect(text()).not.toContain("You get a link");
  expect(text()).not.toContain("Create the room");
  expect(hasButton("Next: Size")).toBe(true);
  expect(hasButton("Save settings")).toBe(true);
});

it("saves only what changed, says so and does not leave the page", async () => {
  const onSave = vi.fn<SetupEditProps["onSave"]>(async () => ({ ok: true }));
  const onSaved = vi.fn();
  await mount(<SetupForm {...editProps} onSave={onSave} onSaved={onSaved} />);
  await submit();
  expect(onSave).not.toHaveBeenCalled();
  expect(said).toEqual(["Nothing has changed."]);
  await click(radio("Wait"));
  await submit();
  expect(onSave).toHaveBeenCalledWith({ cpuAutopick: false });
  expect(said.slice(1)).toEqual(["Saving the settings.", "Room settings saved."]);
  expect(onSaved).toHaveBeenCalledOnce();
  expect(push).not.toHaveBeenCalled();
});

it("gives a superflex spot to a room that changes from 1QB", async () => {
  const onSave = vi.fn<SetupEditProps["onSave"]>(async () => ({ ok: true }));
  const oneQb = {
    ...current,
    formatSlug: "dynasty-ppr-1qb",
    lineup: getKind("dynasty-startup")!.defaultLineup(props.formats[0]!),
  };
  await mount(<SetupForm {...editProps} current={oneQb} onSave={onSave} />);
  await click(radio("Superflex"));
  await submit();
  expect(onSave).toHaveBeenCalledWith({ formatSlug: "dynasty-ppr-sflex", lineup: current.lineup });
});

it("keeps at least as many teams as there are people", async () => {
  const onSave = vi.fn<SetupEditProps["onSave"]>(async () => ({ ok: true }));
  await mount(<SetupForm {...editProps} onSave={onSave} />);
  await click(radio("10"));
  expect(text()).toContain("People in the teams you remove move to an open team.");
  await submit();
  expect(onSave).not.toHaveBeenCalled();
  expect(accessibleName(summary())).toBe("Fix 1 thing before you save");
  expect(description(radio("10"))).toContain(
    "11 people have a team. Keep at least that many teams, or ask someone to leave their team first.",
  );
});

it.each([
  [async () => ({ ok: false as const, message: "" }), "The settings did not change. Try again."],
  [async () => ({ ok: false as const, message: "The draft has already started." }), "The draft has already started."],
  [
    async () => Promise.reject(new Error("offline")),
    "We could not tell if the settings were saved. Check the room settings and try again.",
  ],
])("shows why a save failed", async (onSave, words) => {
  const onSaved = vi.fn();
  await mount(<SetupForm {...editProps} onSave={onSave} onSaved={onSaved} />);
  await click(radio("Wait"));
  await submit();
  expect(text()).toContain(words);
  expect(onSaved).not.toHaveBeenCalled();
  expect(hasButton("Save settings")).toBe(true);
});

it("treats an unchanged answer as nothing changed", async () => {
  const onSaved = vi.fn();
  const onSave = async () => ({ ok: false as const, code: "unchanged", message: "That is already how it is set." });
  await mount(<SetupForm {...editProps} onSave={onSave} onSaved={onSaved} />);
  await click(radio("Wait"));
  await submit();
  expect(said.at(-1)).toBe("Nothing has changed.");
  expect(onSaved).not.toHaveBeenCalled();
});

const changed = (date: string) => ({ date, changed: true });

it("shows the ADP date of the chosen format, in words when it did not load", async () => {
  await mount(<SetupForm {...props} adpDates={{ "dynasty-ppr-sflex": changed("2026-12-02"), "dynasty-ppr-1qb": null }} />);
  expect(text()).toContain("Last changed December 2, 2026.");
  await click(radio("1QB"));
  expect(text()).not.toContain("Last changed December");
  expect(text()).toContain("The date it last changed did not load.");
});

it("says since at least when no change was found", async () => {
  await mount(<SetupForm {...props} adpDates={{ "dynasty-ppr-sflex": { date: "2026-12-02", changed: false } }} />);
  expect(text()).toContain("Has not changed since at least December 2, 2026.");
  expect(text()).not.toContain("Last changed");
});

it.each([
  ["while the dates are on the way", undefined, false],
  ["when none of them could be read", null, true],
])("says the right thing %s", async (_when, adpDates, unread) => {
  await mount(<SetupForm {...props} adpDates={adpDates} />);
  expect(text()).not.toContain("Last changed December");
  expect(text().includes("The date it last changed did not load.")).toBe(unread);
});

it.each([
  [{ teams: 10 as const, formatMissing: true as const }, "Filled in from your last draft: teams. That draft's format is no longer offered, so check the format."],
  [{ pickTimerSeconds: null }, "Filled in from your last draft: clock."],
  [{ cpuAutopick: false, cpuPickSpeedSeconds: 2 as const, rookiePicks: false, rookieRounds: 2 as const }, "Filled in from your last draft: computer picking and rookie picks."],
  [{ chat: false, notAllowed: ["rounds" as const, "lineup" as const] }, "Filled in from your last draft: chat. No longer allowed, so back to the usual setting: rounds and starting lineup."],
  [{ formatMissing: true as const }, "That draft's format is no longer offered, so check the format."],
  [{ unread: true as const }, "The settings from that draft did not load. Check each step before you create the room."],
])("says what a finished draft carried, once: %o", async (prefill, words) => {
  await mount(<SetupForm {...props} prefill={prefill} />);
  expect(tags("p").map((el) => el.textContent)).toContain(words);
  await click(radio("Wait"));
  expect(said).toEqual([words]);
});

it("leaves focus alone on arrival", async () => {
  await mount(<SetupForm {...props} prefill={{ teams: 10 }} />);
  expect(active()?.tagName ?? "BODY").toBe("BODY");
});

it("fills every setting from a finished draft and creates with them", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  const carried = {
    formatSlug: "dynasty-ppr-1qb",
    teams: 14 as const,
    rounds: 28,
    lineup: { QB: 1, RB: 2, WR: 4, TE: 1, FLEX: 2, SUPER_FLEX: 0, K: 1, DEF: 1 },
    draftOrder: "linear" as const,
    seatOrder: "manual" as const,
    pickTimerSeconds: null,
    cpuAutopick: true,
    cpuPickSpeedSeconds: 5 as const,
    rookiePicks: true,
    rookieRounds: 2 as const,
    watch: "seated" as const,
    chat: false,
  };
  await mount(<SetupForm {...props} onCreate={onCreate} prefill={carried} />);
  expect(text()).toContain(
    "Filled in from your last draft: format, teams, rounds, starting lineup, clock, computer picking, computer speed, draft order, rookie picks, rookie rounds, team order, watching and chat.",
  );
  await submit();
  expect(onCreate).toHaveBeenCalledWith({ ...carried, draftKind: "dynasty-startup" }, expect.anything());
});

it("says how computer teams get a mode, only while the computer picks", async () => {
  await mount(<SetupForm {...props} />);
  expect(text()).toContain("Each computer team gets a random mode when the draft starts.");
  expect(text()).toContain("in the lobby");
  await click(radio("Wait"));
  expect(text()).not.toContain("random mode");
});

it("carries the computer modes by place, and says which one is random now", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  const cpuPlans = ["mix", "win_now", "retired_mode", "rebuild", ...Array<string>(6).fill("mix")];
  await mount(<SetupForm {...props} onCreate={onCreate} prefill={{ teams: 10, cpuPlans }} />);
  expect(said).toEqual([
    "Filled in from your last draft: teams and computer team modes. One mode from that draft cannot be used here, so random is used.",
  ]);
  expect(text()).toContain(
    "Computer modes from your last draft: team 2 Competitor and team 4 Rebuilder. One mode from that draft cannot be used here, so random is used.",
  );
  await submit();
  const sent = onCreate.mock.calls[0][0].cpuPlans;
  expect(sent).toEqual(["mix", "win_now", "mix", "rebuild", ...Array<string>(6).fill("mix")]);
});

it("does not claim modes when none of them can be used", async () => {
  await mount(<SetupForm {...props} prefill={{ teams: 10, cpuPlans: ["retired_mode", "mix"] }} />);
  expect(said).toEqual([
    "Filled in from your last draft: teams. One mode from that draft cannot be used here, so random is used.",
  ]);
});

it("says when modes were left out because the room is smaller", async () => {
  const cpuPlans = [...Array<string>(10).fill("mix"), "win_now", "mix", "balanced", "rebuild"];
  await mount(<SetupForm {...props} prefill={{ teams: 10, cpuPlans }} />);
  expect(said).toEqual([
    "Filled in from your last draft: teams. This room has fewer teams, so 3 modes from that draft are left out.",
  ]);
});

it("keeps a finished draft's own lineup when its format is gone", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  const lineup = { QB: 1, RB: 3, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 0, K: 0, DEF: 0 };
  await mount(<SetupForm {...props} onCreate={onCreate} prefill={{ lineup, formatMissing: true }} />);
  await submit();
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ lineup }), expect.anything());
});

it("fills the form from a finished draft, the clock and order too", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: true, code: "abc" }));
  await mount(
    <SetupForm
      {...props}
      onCreate={onCreate}
      prefill={{ formatSlug: "dynasty-ppr-1qb", teams: 10, rounds: 25, pickTimerSeconds: null, draftOrder: "linear" }}
    />,
  );
  expect(text()).toContain("Filled in from your last draft: format, teams, rounds, clock and draft order.");
  expect(text()).not.toContain("your league");
  await submit();
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({
      formatSlug: "dynasty-ppr-1qb",
      teams: 10,
      rounds: 25,
      pickTimerSeconds: null,
      draftOrder: "linear",
    }),
    expect.anything(),
  );
});

it("can create the room from step 1 with nothing changed", async () => {
  const onCreate = vi.fn<SetupFormProps["onCreate"]>(async () => ({ ok: false, message: "No." }));
  await mount(<SetupForm {...props} onCreate={onCreate} />);
  expect(button("Create the room now").getAttribute("type")).toBe("submit");
  await submit();
  expect(onCreate).toHaveBeenCalledOnce();
  await click(button("Next: Size"));
  expect(hasButton("Create the room now")).toBe(false);
});

it("draws one cell for each starting spot", async () => {
  await mount(<SetupForm {...props} />);
  const cells = () => tags("div").find((el) => el.getAttribute("aria-hidden") === "true" && el.textContent.startsWith("QB"))!.children;
  expect(cells()).toHaveLength(10);
  await click(button("Add one Tight end spot"));
  expect(cells()).toHaveLength(11);
});
