import { button, buttonNames, everything, heard, mount, settle, tags, text } from "../room/room-test-dom";
import "./draft-fixtures";
import { active, click, fire, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useMemo, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import { PlayerCard } from "../player-card";
import { LINEUP, player, taken } from "./draft-fixtures";
import { SpotlightCard } from "./spotlight-card";
import { useCompare } from "./use-compare";

/** Compare, the lineup preview, stacks, the value change and the real draft range on screen. */

const ada = player(1, { name: "Ada", position: "WR", nflTeam: "BUF", trend30: { change: 340 }, realDrafts: [113, 18, 41, 27, 2026] });
const bo = player(2, { name: "Bo", position: "WR", trend30: { change: -50 } });
const cy = player(3, { name: "Cy", position: "WR" });
const dee = player(4, { name: "Dee", position: "WR" });
const allen = player(9, { name: "Josh Allen", nflTeam: "BUF" });
const byId = new Map([ada, bo, cy, dee, allen].map((entry) => [entry.entryId, entry]));

let open: (entry: PlayerEntry | null) => Promise<void>;
let setPicks: (picks: RoomPick[]) => Promise<void>;
let roomTeams = 12;

function Room({ first, made, seat }: { first: PlayerEntry; made: RoomPick[]; seat: number | null }) {
  const [entry, setEntry] = useState<PlayerEntry | null>(first);
  const [picks, changePicks] = useState(made);
  open = async (next) => {
    await act(async () => setEntry(next));
    await settle();
  };
  setPicks = async (next) => {
    await act(async () => changePicks(next));
    await settle();
  };
  const compare = useCompare(byId, picks, []);
  const team = useMemo(
    () => (seat === null ? null : { lineup: LINEUP, picks: picks.filter((pick) => pick.seat === seat) }),
    [picks, seat],
  );
  if (!entry) return null;
  const pick = picks.find((made) => made.entryId === entry.entryId);
  return (
    <PlayerCard
      key={entry.entryId}
      entry={entry}
      load={{ status: "ready", data: { slug: null, seasonNumber: null, projectedWeeks: null, pastSeasons: [] } }}
      onRetry={() => {}}
      onClose={() => {}}
      turn={seat === null ? { kind: "watching" } : { kind: "mine" }}
      drafted={pick ? { teamName: "Team 2", pickNo: pick.pickNo } : null}
      pickNo={5}
      pickedForMe={() => false}
      pickWasRead={() => true}
      sourceName="FF Beacon"
      formatName="Superflex"
      teams={roomTeams}
      draftingEntryId={null}
      askBeforeDraft
      onDraft={() => {}}
      queued={false}
      canQueue
      onToggleQueue={() => {}}
      team={team}
      compare={compare}
    />
  );
}

async function show(entry: PlayerEntry, picks: RoomPick[] = [], seat: number | null = 1) {
  await mount(<Room first={entry} made={picks} seat={seat} />);
  await settle();
}

const add = async (entry: PlayerEntry) => {
  await open(entry);
  await click(button(`Add to compare ${entry.name}`));
};
const images = () =>
  everything().flatMap((el) => (el.getAttribute("role") === "img" ? [el.getAttribute("aria-label") ?? ""] : []));
const dialogs = () => everything().filter((el) => el.getAttribute("role") === "dialog");

beforeEach(() => {
  roomTeams = 12;
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("compare", () => {
  it("keeps the list from card to card and opens a real table, players across", async () => {
    await show(ada);
    expect(button("Compare players").getAttribute("aria-disabled")).toBe("true");
    await add(ada);
    expect(button("Add to compare Ada").getAttribute("aria-pressed")).toBe("true");
    await add(bo);
    expect(text()).toContain("Comparing: Ada, Bo.");
    await click(button("Compare 2 players"));
    await settle();
    const scopes = (scope: string) =>
      tags("th").filter((el) => el.getAttribute("scope") === scope).map((el) => el.textContent);
    expect(scopes("col")).toEqual(["Figure", "Ada", "Bo"]);
    expect(scopes("row")).toEqual(
      expect.arrayContaining(["FF Beacon value", "ADP", "2026 finish", "Points per game", "Beat rate", "Age", "Injuries", "Your lineup"]),
    );
    const rows = tags("tr").map((el) => el.getAttribute("class") ?? "");
    expect(rows.some((value) => value.includes("hidden"))).toBe(false);
  });

  it("moves focus to the title when a column goes, and back to the card at the end", async () => {
    await show(ada);
    await add(ada);
    await add(bo);
    const opener = button("Compare 2 players");
    await act(async () => opener.focus());
    await click(opener);
    await settle();
    await click(button("Take out Ada"));
    await tick(1200);
    expect(heard()).toContain("Ada taken out of the comparison.");
    await settle();
    expect(active()?.textContent).toBe("Compare players");
    expect(text()).toContain("Add another player from his card to compare the two.");
    await click(button("Take out Bo"));
    await settle();
    expect(dialogs()).toHaveLength(1);
    expect(active()).toBe(opener);
  });

  it("closes only itself on Escape", async () => {
    await show(ada);
    await add(ada);
    await add(bo);
    await click(button("Compare 2 players"));
    await settle();
    // The fake DOM does not run the dialog's own first focus.
    await act(async () => button("Close compare").focus());
    await fire(button("Close compare"), "keydown", { key: "Escape" });
    await settle();
    expect(dialogs()).toHaveLength(1);
  });

  it("stops at three, says why, and makes room for a player who was drafted", async () => {
    await show(ada);
    for (const entry of [ada, bo, cy]) await add(entry);
    await add(dee);
    await tick(1500);
    expect(heard()).toBe("You can compare 3 players at a time. Take one out first.");
    expect(text()).toContain("Comparing: Ada, Bo, Cy.");
    await setPicks([taken(bo, 1)]);
    await add(dee);
    expect(text()).toContain("Comparing: Ada, Cy, Dee.");
    await tick(6000);
    expect(heard()).toContain("Bo was taken off the list. He has been drafted.");
  });

  it("returns focus to the Compare button even when the click did not focus it", async () => {
    await show(ada);
    await add(ada);
    await add(bo);
    const opener = button("Compare 2 players");
    await click(opener);
    await settle();
    await click(button("Close compare"));
    await settle();
    expect(active()).toBe(opener);
  });

  it("shows picks in the room's team count, with one note that says so", async () => {
    roomTeams = 10;
    await show(ada);
    await add(ada);
    await add(bo);
    await click(button("Compare 2 players"));
    await settle();
    expect(text()).toContain("Picks 15 to 34 in 113 drafts");
    expect(text()).toContain("Pick numbers are set to this room's 10 teams.");
    expect(text()).not.toContain("12 team");
  });
});

describe("the card before the pick", () => {
  it("shows the lineup with him in, the stack, the change and the range", async () => {
    await show(ada, [taken(allen, 1, 1)]);
    const all = text();
    for (const words of [
      "He would start at WR1.",
      "Still open: RB1, RB2, WR2, WR3, TE, flex and superflex.",
      "New",
      "Pairs with your quarterback",
      "Josh Allen is on your team, and both play for the Buffalo Bills.",
      "Up 340 in 30 days",
      "In 113 real startup drafts in 2026 he went from pick 18 to 41.",
      "His middle pick is 27, the narrow mark on the bar.",
    ]) {
      expect(all).toContain(words);
    }
  });

  it("draws the range in the room's team count, the middle pick as one line of real text", async () => {
    roomTeams = 10;
    await show(ada);
    expect(text()).toContain("In 113 real startup drafts in 2026 he went from pick 15 to 34.");
    expect(text()).toContain("Pick numbers are set to this room's 10 teams.");
    expect(text().split("middle pick").length).toBe(2);
    expect(images().some((label) => label.includes("middle pick"))).toBe(false);
  });

  it("shows no stack for a player another team drafted", async () => {
    await show(ada, [taken(allen, 1, 1), taken(ada, 2, 2)]);
    expect(text()).not.toContain("Pairs with");
    await unmount();
    await show(ada, [taken(allen, 1, 1), taken(ada, 2, 1)]);
    expect(text()).toContain("Pairs with your quarterback");
  });

  it("draws no empty parts in a room started before this", async () => {
    await show(cy);
    expect(text()).not.toContain("30 day");
    expect(text()).not.toContain("30 days");
    expect(text()).not.toContain("real drafts");
    expect(text()).not.toContain("Pairs with");
  });

  it("has no lineup for a watcher, who can still compare", async () => {
    await show(ada, [], null);
    expect(text()).not.toContain("Try him in your lineup");
    expect(buttonNames()).toContain("Add to compare Ada");
  });

  it("drops the preview once he is drafted", async () => {
    await show(ada, [taken(ada, 1)]);
    expect(text()).not.toContain("Try him in your lineup");
  });
});

describe("the spotlight", () => {
  const spotlight = (entry: PlayerEntry, mine?: RoomPick[]) =>
    mount(
      <SpotlightCard
        row={{ key: entry.entryId, entry, name: entry.name, order: 1, approxPlace: null, boardTier: null, draftable: true }}
        open={null}
        mine={mine}
        statSeason={2026}
        market={{ sourceName: "FF Beacon", top: 999, gap: null }}
        turn={{ kind: "watching" }}
        reasonId="r"
        onBlocked={() => {}}
        draftingEntryId={null}
        queued={false}
        canQueue={false}
        onDraft={() => {}}
        onToggleQueue={() => {}}
      />,
    );

  it("shows the change and the stack", async () => {
    await spotlight(ada, [taken(allen, 1, 1)]);
    expect(text()).toContain("Up 340 in 30 days");
    expect(text()).toContain("Pairs with your quarterback");
  });

  it("shows neither in an older room with no team", async () => {
    await spotlight(cy);
    expect(text()).not.toContain("30 days");
    expect(text()).not.toContain("Pairs with");
  });
});
