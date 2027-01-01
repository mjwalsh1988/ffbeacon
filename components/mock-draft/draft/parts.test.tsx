import "@/app/tools/trade-calculator/characterization-dom";
import {
  click,
  mount,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { spotlightReason } from "./spotlight-card";
import { SpotlightCard } from "./spotlight-card";
import { DraftConfirm } from "./draft-confirm";
import { ListFilters } from "./list-filters";
import {
  button,
  hasButton,
  player,
  rookiePick,
  taken,
  tags,
  text,
} from "./draft-fixtures";
import { ReasonLine, canDraft } from "./reason-line";

vi.mock("../room-announcer", () => ({ AnnouncerOutlet: () => null }));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const NONE = {
  QB: 0,
  RB: 0,
  WR: 0,
  TE: 0,
  FLEX: 0,
  SUPER_FLEX: 0,
  K: 0,
  DEF: 0,
};

it("picks the first reason that fits", () => {
  expect(spotlightReason("RB", { ...NONE, RB: 1 })).toBe(
    "Fills your open running back spot.",
  );
  expect(spotlightReason("RB", { ...NONE, FLEX: 1 })).toBe(
    "Fits your open flex spot.",
  );
  expect(spotlightReason("QB", { ...NONE, FLEX: 1, SUPER_FLEX: 1 })).toBe(
    "Fits your open superflex spot.",
  );
  expect(spotlightReason("RB", NONE)).toBe(
    "Adds depth. Your starters at running back are set.",
  );
});

it("says he would start when no spot is open for him and he is better than a starter", async () => {
  const back = (n: number) => player(n, { position: "RB" });
  await mount(
    <SpotlightCard
      row={{ key: "p:2", entry: back(2), name: "Player 2", order: 1, approxPlace: null, boardTier: null, draftable: true }}
      open={NONE}
      mine={[taken(back(5), 1, 1)]}
      lineup={{ ...NONE, RB: 1 }}
      statSeason={null}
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
  expect(text()).toContain("He would start at RB. Player 5 would go to your bench.");
  expect(text()).not.toContain("Adds depth");
});

it("draws the reason and refusal lines", async () => {
  await mount(
    <>
      <ReasonLine id="x" text="Why" />
      <ReasonLine text="No" refusal />
    </>,
  );
  expect(tags("p")).toHaveLength(2);
  expect(canDraft({ kind: "paused" })).toBe(false);
});

it("presses chips in the set order", async () => {
  const onFilter = vi.fn();
  await mount(
    <ListFilters
      search=""
      onSearch={() => {}}
      filters={["ALL", "K", "ROOKIE_PICKS", "ROOKIES"]}
      filter="ALL"
      onFilter={onFilter}
    />,
  );
  expect(tags("button").map((b) => b.textContent)).toEqual([
    "All",
    "Rookies",
    "Rookie picks",
    "K kickers",
  ]);
  expect(tags("label")[0].textContent).toBe("Search players");
  await click(button("K kickers"));
  expect(onFilter).toHaveBeenCalledWith("K");
});

it("draws a rookie pick on the card with no figures, and no buttons for a watcher", async () => {
  await mount(
    <SpotlightCard
      row={{
        key: "k",
        entry: rookiePick(1),
        name: "2027 1.01",
        order: null,
        approxPlace: 36,
        boardTier: null,
        draftable: true,
      }}
      open={null}
      statSeason={null}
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
  expect(text()).toContain(
    "Ranks about 36th overall. A pick in the 2027 rookie draft.",
  );
  expect(tags("dl")).toHaveLength(0);
  expect(tags("button")).toHaveLength(0);
});

it("names both buttons of the confirm step and cancels", async () => {
  const onCancel = vi.fn();
  await mount(
    <DraftConfirm
      entry={player(1, { nflTeam: null })}
      pickNo={null}
      onConfirm={() => {}}
      onCancel={onCancel}
    />,
  );
  await tick();
  expect(text()).toContain("Draft Player 1?");
  expect(text()).toContain("Quarterback, Free agent.");
  expect(hasButton("Draft")).toBe(true);
  await click(button("Go back"));
  await tick(200);
  expect(onCancel).toHaveBeenCalled();
});

it("names the rookie class and an unknown team code in the confirm step", async () => {
  await mount(
    <DraftConfirm
      entry={rookiePick(1)}
      pickNo={null}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  await tick();
  expect(text()).toContain("A pick in the 2027 rookie draft.");
  await unmount();
  await mount(
    <DraftConfirm
      entry={player(1, { nflTeam: "ZZZ" })}
      pickNo={null}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  await tick();
  expect(text()).toContain("Quarterback, ZZZ.");
});

it("heads an unknown season column Finish", async () => {
  await mount(
    <SpotlightCard
      row={{
        key: "p:1",
        entry: player(1),
        name: "Player 1",
        order: 1,
        approxPlace: null,
        boardTier: null,
        draftable: true,
      }}
      open={null}
      statSeason={null}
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
  expect(tags("dt")[0].textContent).toBe("Finish");
});
