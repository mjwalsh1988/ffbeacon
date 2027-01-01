import { readFileSync } from "node:fs";
import { click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { orderPool } from "@/lib/mock-draft/orderings";
import { beatRateNote } from "@/lib/mock-draft/stat-words";
import { trayState } from "@/lib/mock-draft/tray-layout";
import type { DrafterStats, PoolEntry } from "@/lib/mock-draft/types";
import { LINEUP, button, everything, player, rookiePick, tags, text } from "../draft/draft-fixtures";
import { AvailableRow } from "../draft/available-row";
import { DraftTray } from "./draft-tray";

vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => ({ polite: () => {}, now: () => {}, assertive: () => {} }),
  AnnouncerOutlet: () => null,
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const at = (width: number, dock: "side" | "bottom" = "side", wide = false) =>
  trayState({ dock, wide }, { width, height: 900 });
const STATES = [
  ["side 500", at(1440)],
  ["side 400", at(1100)],
  ["side wide", at(1440, "side", true)],
  ["bottom", at(1440, "bottom")],
  ["tablet", at(800)],
  ["phone", at(390)],
] as const;

const gone: DrafterStats = {
  season: 2026,
  positionFinish: null,
  pointsPerGame: null,
  totalPoints: null,
  beatRate: null,
  missingReason: "did_not_play",
};
const FULL = player(1, { value: 8123, adp: 3.2, nflTeam: "SF", ageDecimal: 24.5, position: "WR" });

async function draw(entries: PoolEntry[], state: (typeof STATES)[number][1]) {
  // The list the tray makes for itself, so the row it draws is the one a reader gets.
  expect(orderPool(entries, { id: "values", formatSlug: null }, { teams: 12 }).rows.length).toBeGreaterThan(0);
  await mount(
    <DraftTray
      entries={entries}
      picks={[]}
      teams={12}
      lineup={LINEUP}
      rookiePicks
      mySeat={1}
      turn={{ kind: "mine" }}
      onClockName="Team 1"
      pickNo={1}
      draftingEntryId={null}
      refusal={null}
      askBeforeDraft={false}
      pickWasRead={() => false}
      onDraft={() => {}}
      queue={[]}
      order={{
        choice: { id: "values", formatSlug: null },
        onChoose: () => {},
        sourceName: "FF Beacon",
        formats: [],
        roomFormat: { slug: "f", displayName: "Superflex" },
        adpAsOf: null,
        boardAccess: false,
        boardName: null,
        mineSlot: () => null,
        staffSlot: () => null,
      }}
      onBackToBoard={() => {}}
      state={state}
      onLayoutChange={() => {}}
      stop="half"
      onStopChange={() => {}}
      phoneOpen
      onPhoneOpenChange={() => {}}
      read={{ turn: null, marks: new Map([["p:1", "likely"]]), supply: [], atRisk: [], taken: [] }}
    />,
  );
}
/** The row or card of the first player. */
const row = () => {
  let node = button("Draft Player 1").parentNode!;
  while (node.nodeName !== "LI" && node.nodeName !== "TR") node = node.parentNode!;
  return node as ReturnType<typeof button>;
};
const count = (words: string) => row().textContent.split(words).length - 1;

describe.each(STATES)("a player in the tray: %s", (_name, state) => {
  it("has every field of the Draft view", async () => {
    await draw([FULL], state);
    for (const field of ["Player 1", "WR", "SF", "age 24", "8,123", "ADP 3.2", "Likely gone", "WR1", "24.8", "62%"]) {
      expect(row().textContent).toContain(field);
    }
    // Every figure is drawn once.
    for (const figure of ["8,123", "24.8", "62%", "ADP 3.2"]) expect(count(figure)).toBe(1);
    expect(text()).toContain("Finish and PPG are from 2026.");
    expect(button("Add Player 1 to queue").parentNode === button("Draft Player 1").parentNode).toBe(true);
  });

  it("has words for what is missing", async () => {
    await draw([player(1, { value: null, nflTeam: null, stats: { ...gone, missingReason: "rookie" } })], state);
    for (const words of ["No market value", "No ADP", "Free agent", "Rookie, no games yet", "N/A"]) {
      expect(row().textContent).toContain(words);
    }
  });

  it("says why there is no beat rate or no finish", async () => {
    await draw([player(1, { stats: gone })], state);
    expect(row().textContent).toContain("Did not play in 2026");
    expect(row().textContent).toContain(beatRateNote(gone)!);
    await unmount();
    await draw([player(1, { stats: { ...gone, missingReason: null, pointsPerGame: 11.5 } })], state);
    // Beside the board it stands under the name, where a button's press area would meet another.
    expect(row().textContent).toContain(state === at(1440) ? "No finish" : "His finish is not available.");
    expect(row().textContent).toContain("11.5");
    await unmount();
    await draw([player(1, { stats: null })], state);
    expect(row().textContent).toContain("Stats not available");
  });

  it("has a rookie pick's place, which is next, and what opens the one after", async () => {
    await draw([rookiePick(1), rookiePick(2)], state);
    expect(text()).toContain("2027 Rookie Pick 1.01");
    expect(text()).toContain("Ranks about");
    expect(text()).toContain("Next up");
    // The later ones show under their own filter.
    await click(button("Rookie picks"));
    const waiting = button("Not yet 2027 Rookie Pick 1.02");
    const line = everything().find((el) => el.getAttribute("id") === waiting.getAttribute("aria-describedby"));
    expect(line?.textContent).toBe("Opens after 1.01 is taken.");
  });
});

it("is a real table with a caption when wide, with the next pick in a column at the bottom only", async () => {
  await draw([FULL], at(1440, "bottom"));
  const heads = () => tags("th").map((el) => el.textContent);
  expect(tags("caption")[0].textContent).toBe("Available players, FF Beacon rankings order.");
  expect(heads()).toEqual(["Order", "Player", "Value", "Next pick", "Finish in 2026", "PPG", "Beat rate", "Actions", expect.stringContaining("Player 1")]);
  // To the eye each heading is one word, so the heading row is one line.
  const seen = (word: string) => tags("th").find((el) => el.textContent.startsWith(word))!.childNodes[0].textContent.trim();
  expect([seen("Finish"), seen("Beat")]).toEqual(["Finish", "Beat"]);
  await unmount();
  await draw([FULL], at(1440, "side", true));
  expect(heads()).not.toContain("Next pick");
});

/** The element that holds the first photo, and the line under the name that holds the mark. */
const classOf = (el: { getAttribute(name: string): string | null } | undefined) => el?.getAttribute("class") ?? "";
const thirdLine = () => row().all().some((el) => el.nodeName === "P" && el.textContent === "Likely gone");

it("gives a name the photo's room in the wide tray under 1366 px only", async () => {
  const photoBox = () => tags("th").at(-1)!.all().find((el) => el.nodeName === "SPAN")!;
  await draw([FULL], at(1280, "side", true));
  expect(classOf(photoBox())).toBe("hidden min-[1366px]:block");
  await unmount();
  await draw([FULL], at(1280, "bottom"));
  expect(classOf(photoBox())).toBe("block");
});

it("has the mark beside the team on a desktop's bottom tray, and on a line of its own where it does not fit", async () => {
  for (const [state, own] of [[at(1280, "bottom"), false], [at(1100, "bottom"), false], [at(800), true], [at(1280, "side", true), true]] as const) {
    await draw([FULL], state);
    expect(thirdLine()).toBe(own);
    expect(row().textContent).toContain("Likely gone");
    await unmount();
  }
});

it("keeps a card's figures and buttons on a phone's width, and lets them wrap under 360 px", async () => {
  await draw([FULL], at(390));
  const actions = button("Draft Player 1").parentNode!;
  expect(classOf(actions.parentNode as never)).toContain("max-[359px]:flex-wrap");
});

describe("the short card beside the board from 1280 px", () => {
  it("has a name and two buttons on the first line, and every figure on one line under them", async () => {
    await draw([FULL], at(1440));
    const figures = row().all().find((el) => classOf(el).includes("grid-cols-[92px_86px_69px_minmax(0,1fr)]"))!;
    expect(classOf(figures)).toContain("row-start-2");
    for (const words of ["8,123 value", "WR1 finish in 2026", "24.8 PPG", "Likely gone"]) expect(figures.textContent).toContain(words);
    const actions = button("Draft Player 1").parentNode!.parentNode as ReturnType<typeof button>;
    expect(classOf(actions)).toContain("row-start-1");
  });

  it("has N/A in the first columns, under the photo, where nothing else can be pressed", async () => {
    await draw([player(1, { stats: gone })], at(1440));
    const na = row().all().find((el) => el.nodeName === "BUTTON" && el.textContent.startsWith("N/A"))!;
    const cell = row().childNodes.find((el) => (el as ReturnType<typeof button>).contains(na)) as ReturnType<typeof button>;
    expect(classOf(cell)).toContain("col-span-2 col-start-1");
    await unmount();
    await draw([player(1, { stats: { ...gone, missingReason: null, pointsPerGame: 11.5 } })], at(1440));
    expect(row().all().filter((el) => el.nodeName === "BUTTON" && el.textContent.startsWith("N/A"))).toHaveLength(1);
  });
});

it("has shorter rows in the wide tray, where each has three lines", async () => {
  await draw([FULL], at(1440, "side", true));
  expect(classOf(row())).toContain("[--md-cell-y:4px]");
  await unmount();
  await draw([FULL], at(1440, "bottom"));
  expect(classOf(row())).not.toContain("--md-cell-y");
});

it("puts Draft and Queue on one line on the Draft view from 1440 px", async () => {
  const none = () => {};
  await mount(
    <table>
      <tbody>
        <AvailableRow
          row={orderPool([FULL], { id: "values", formatSlug: null }, { teams: 12 }).rows[0]}
          mark={undefined}
          queued={false}
          canQueue
          actions
          blockedBy={undefined}
          lineId="l"
          topValue={1}
          aboveDrop={undefined}
          columns={8}
          word="Draft"
          allowed
          busy={false}
          reasonId="r"
          onDraft={none}
          onBlocked={none}
          onToggleQueue={none}
          onNotYet={none}
        />
      </tbody>
    </table>,
  );
  const line = button("Draft Player 1").parentNode as ReturnType<typeof button>;
  expect(line.getAttribute("class")).toContain("min-[1440px]:flex-row");
});

it("writes violet on white when an outline button in the reader's own violet row is hovered", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const rule = /\.ss-row-mine \.ss-btn-outline:hover[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  // Both tokens are remade by ss-row-mine, so they hold in both editions. The wash is not.
  expect(rule).toContain("background-color: rgb(var(--c-ink))");
  expect(rule).toMatch(/[^-]color: rgb\(var\(--c-ground\)\)/);
});
