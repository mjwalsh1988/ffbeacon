import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, active, click, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast";
import type { GoneLevel } from "@/lib/mock-draft/gone-before";
import { teamWindow } from "@/lib/mock-draft/team-window";
import type { PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import { CardHostProvider } from "../card-host";
import { GoneMark } from "../visuals/gone-mark";
import { WindowMeter } from "../visuals/window-meter";
import { LINEUP, button, everything, hasButton, player, players, tags, taken, text } from "./draft-fixtures";
import { DraftView, type DraftViewProps } from "./draft-view";
import { RUN_STRIP_SPACE } from "./run-strip";
import { SUPPLY_LABEL } from "./supply-strip";
import { NO_READ, useDraftRead, type DraftRead } from "./use-draft-read";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line), assertive: () => {} };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer, AnnouncerOutlet: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(window, {
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const entries = players(14);
const marks = new Map<string, GoneLevel>([["p:1", "likely"], ["p:2", "likely"], ["p:3", "maybe"], ["p:4", "safe"]]);
const READ: DraftRead = {
  turn: { pickNo: 39, onClock: true, seats: Array.from({ length: 13 }, () => 2) },
  marks,
  supply: [
    { position: "QB", good: 9, owed: 4, started: 12 },
    { position: "TE", good: 3, owed: 6, started: 12 },
  ],
  atRisk: [entries[1] as PlayerEntry],
  taken: [],
};

let update: (patch: Partial<DraftViewProps>) => void;
function Harness(props: Partial<DraftViewProps>) {
  const [patch, setPatch] = useState<Partial<DraftViewProps>>({});
  const [queue, setQueue] = useState<string[]>([...(props.queue ?? ["p:2"])]);
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <CardHostProvider canOpenPlayer playerCard={() => null} memberCard={() => null}>
      <DraftView
        entries={entries}
        picks={[]}
        teams={12}
        lineup={LINEUP}
        rookiePicks={false}
        mySeat={1}
        turn={{ kind: "mine" }}
        pickNo={25}
        draftingEntryId={null}
        refusal={null}
        askBeforeDraft={false}
        pickWasRead={() => true}
        cpuAutopick
        onDraft={() => {}}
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
        read={READ}
        {...props}
        {...patch}
        queue={queue}
        onQueueChange={setQueue}
      />
    </CardHostProvider>
  );
}
const apply = async (patch: Partial<DraftViewProps>) => {
  await act(async () => update(patch));
  await tick();
};
/** As a browser does, focus falls to the body with the control that had it. */
const applyAway = async (patch: Partial<DraftViewProps>) => {
  await act(async () => {
    fakeDocument.activeElement = fakeDocument.body;
    update(patch);
  });
  await tick();
};
const rows = () => tags("th").filter((th) => th.getAttribute("scope") === "row");

describe("likely gone", () => {
  it("says it in words on the list, over the list and by the best available", async () => {
    await mount(<Harness />);
    expect(rows()[0].textContent).toContain("Likely gone");
    expect(rows()[2].textContent).toContain("Could go");
    expect(rows()[3].textContent).toContain("Should be there");
    expect(rows()[5].textContent).not.toMatch(/Likely gone|Could go|Should be there/);
    expect(text()).toContain("You pick again in 14 picks.");
    expect(text()).toContain("If you wait, Player 1 is likely gone.");
    expect(tags("th").some((th) => th.textContent === "Next pick")).toBe(true);
  });

  it("hides the meter from screen readers", async () => {
    await mount(<GoneMark level="maybe" />);
    expect(everything().filter((el) => el.getAttribute("aria-hidden") === "true")).toHaveLength(1);
    expect(text()).toBe("Could go");
    // Grid columns of 1fr count as almost no width, and the words then ran out of the column.
    const meter = everything().find((el) => el.getAttribute("aria-hidden") === "true")!;
    expect(meter.getAttribute("class")).not.toContain("grid-cols");
  });

  it("shows only those players and everyone again", async () => {
    await mount(<Harness />);
    await click(button("Only likely gone"));
    expect(rows().map((row) => row.getAttribute("abbr"))).toEqual(["Player 1", "Player 2"]);
    expect(said).toContain("Showing 2 players likely gone before your next pick.");
    await click(button("Only likely gone"));
    expect(rows()).toHaveLength(10);
  });

  const list = () => rows().map((row) => row.getAttribute("abbr"));

  it("shows everyone, with the reason, when nobody is marked", async () => {
    await mount(<Harness />);
    await click(button("Only likely gone"));
    expect(list()).toHaveLength(2);
    await apply({ read: { ...READ, marks: new Map() } });
    expect(list()).toHaveLength(10);
    expect(text()).toContain("No one is likely gone before your next pick, so everyone is shown.");
  });

  it("says when nobody at a position is likely gone", async () => {
    await mount(<Harness entries={[...entries, player(20, { position: "TE" })]} />);
    await click(button("Only likely gone"));
    await click(everything().find((el) => el.getAttribute("aria-label") === SUPPLY_LABEL)!.all().filter((el) => el.nodeName === "BUTTON")[1]);
    expect(text()).toContain("No one here is likely gone. Press Only likely gone to see everyone.");
  });

  it("keeps a row, and focus on it, when his mark changes", async () => {
    await mount(<Harness queue={[]} />);
    await click(button("Only likely gone"));
    const queueTwo = everything().filter((el) => el.nodeName === "BUTTON" && accessibleName(el) === "Add Player 2 to queue").at(-1)!;
    await act(async () => queueTwo.focus());
    await apply({ read: { ...READ, marks: new Map([["p:1", "likely"], ["p:2", "maybe"], ["p:3", "likely"]] as const) } });
    expect(list()).toEqual(["Player 1", "Player 2"]);
    expect(active()).toBe(queueTwo);
  });

  it("speaks the count of the rows on screen", async () => {
    await mount(<Harness />);
    await click(button("Only likely gone"));
    await click(button("QB quarterbacks"));
    expect(said.at(-1)).toBe("Showing 2 quarterbacks.");
  });

  it("gives a watcher none of it", async () => {
    await mount(<Harness mySeat={null} turn={{ kind: "watching" } as DraftViewProps["turn"]} read={{ ...READ, turn: null, marks: new Map(), atRisk: [] }} />);
    expect(hasButton("Only likely gone")).toBe(false);
    expect(text()).not.toContain("You pick again");
  });
});

describe("a queued player at risk", () => {
  it("is over the list with a Draft button on my turn only", async () => {
    await mount(<Harness />);
    expect(text()).toContain("1 player in your queue may not last to pick 39.");
    await apply({ turn: { kind: "waiting", picks: 3 } as unknown as DraftViewProps["turn"], read: { ...READ, turn: { ...READ.turn!, onClock: false } } });
    expect(text()).not.toContain("may not last to pick");
  });

  it("has its box before the turn, so the list does not move as the turn starts", async () => {
    const box = () => everything().find((el) => el.getAttribute("class")?.includes("min-h-[120px]"));
    await mount(<Harness queue={[]} turn={{ kind: "waiting", onClock: "Jo" }} read={{ ...READ, atRisk: [], turn: { ...READ.turn!, onClock: false } }} />);
    expect(box()?.textContent).toContain("queued players who may not last to your next pick are named here");
    await apply({ turn: { kind: "mine" }, read: READ });
    expect(box()?.textContent).toContain("1 player in your queue may not last to pick 39.");
    // The line on waiting is beside the card's buttons.
    const note = tags("p").find((el) => el.textContent === "If you wait, Player 1 is likely gone.")!;
    const beside = (note.parentNode as unknown as typeof note).parentNode as unknown as typeof note;
    expect(beside.all().filter((el) => el.nodeName === "BUTTON")).toHaveLength(2);
  });

  const classOf = (el: { getAttribute: (name: string) => string | null } | undefined) => el?.getAttribute("class") ?? "";
  const named = (attribute: string) => everything().find((el) => el.getAttribute(attribute) !== null);
  const atRisk = (count: number) => ({ ...READ, atRisk: entries.slice(1, 1 + count) as PlayerEntry[] });
  const WAITING = { turn: { kind: "waiting", onClock: "Jo" } as const, read: { ...READ, atRisk: [], turn: { ...READ.turn!, onClock: false } } };

  it("keeps the same space over the list in every state, so nothing moves as the turn starts", async () => {
    await mount(<Harness {...WAITING} />);
    const spaces = () => ({
      risk: classOf(everything().find((el) => classOf(el).includes("border-l-4") && classOf(el).includes("bg-wash p-3"))).match(/\S*min-h-\S+/g),
      note: classOf(named("data-note-space")).match(/\S*min-h-\S+/g),
      turn: classOf(named("data-turn-space")).match(/\S*min-h-\S+/g),
    });
    const before = spaces();
    expect(before).toEqual({
      risk: ["min-h-[120px]", "sm:min-h-[96px]"],
      note: ["min-h-[47px]", "sm:min-h-6", "xl:min-h-0"],
      turn: ["min-h-[47px]"],
    });
    // The best available card, for a shorter name or reason on a phone.
    for (const space of ["min-h-[100px]", "min-h-[98px]", "min-h-28"]) {
      expect(everything().some((el) => classOf(el).split(" ").includes(space))).toBe(true);
    }
    for (const count of [0, 1, 2, 3, 6]) {
      await apply({ turn: { kind: "mine" }, read: atRisk(count) });
      expect(spaces()).toEqual(before);
      await apply(WAITING);
      expect(spaces()).toEqual(before);
    }
  });

  const riskNames = () =>
    everything()
      .find((el) => classOf(el).includes("min-h-[120px]"))!
      .all()
      .filter((el) => el.nodeName === "BUTTON" && accessibleName(el).startsWith("Draft "))
      .map((el) => accessibleName(el));

  it("names one player where names would stack, and counts the rest in the same line", async () => {
    await mount(<Harness read={atRisk(3)} />);
    expect(riskNames()).toEqual(["Draft Player 2"]);
    expect(text()).toContain("3 players in your queue may not last to pick 39. Here is the first.");
  });

  it("names three side by side on a wide screen", async () => {
    const before = window.matchMedia;
    Object.assign(window, { matchMedia: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }) });
    try {
      await mount(<Harness read={atRisk(6)} />);
      expect(riskNames()).toEqual(["Draft Player 2", "Draft Player 3", "Draft Player 4"]);
      expect(text()).toContain("6 players in your queue may not last to pick 39. Here are the first 3.");
    } finally {
      await unmount();
      Object.assign(window, { matchMedia: before });
    }
  });

  it("keeps the last picks off the line of the buttons, so a run starting moves nothing", async () => {
    const strip = () => everything().find((el) => classOf(el) === RUN_STRIP_SPACE)!;
    const made = (count: number) => Array.from({ length: count }, (_, i) => taken(player(30 + i, { position: "WR" }), i + 1, 2));
    await mount(<Harness {...WAITING} />);
    // There before the first pick too.
    expect(strip()).toBeDefined();
    await apply({ picks: made(4) });
    expect(strip().textContent).not.toContain("Run on");
    const look = classOf(strip().all().find((el) => classOf(el).includes("flex-wrap")));
    await apply({ picks: made(5) });
    expect(strip().textContent).toContain("Run on receivers: 5 of the last 8.");
    expect(classOf(strip().all().find((el) => classOf(el).includes("flex-wrap")))).toBe(look);
    expect(look).toContain(RUN_STRIP_SPACE);
    expect(look).toContain("sm:flex-nowrap");
    expect(strip().all().filter((el) => el.nodeName === "BUTTON")).toHaveLength(0);
  });

  it("keeps two lines in each position button until there is room for one", async () => {
    await mount(<Harness />);
    const strip = everything().find((el) => el.getAttribute("aria-label") === SUPPLY_LABEL)!;
    for (const space of ["min-h-[55px]", "min-h-[39px]"]) {
      expect(strip.all().filter((el) => classOf(el).includes(space))).toHaveLength(READ.supply.length);
    }
  });

  it("keeps focus off the page body when the line goes", async () => {
    await mount(<Harness />);
    const own = everything().find((el) => el.textContent.includes("may not last to pick") && el.nodeName === "DIV" && el.getAttribute("class")?.includes("border-lamp"))!;
    const drafts = own.all().filter((el) => el.nodeName === "BUTTON" && accessibleName(el) === "Draft Player 2");
    await act(async () => drafts[0].focus());
    await applyAway({ read: { ...READ, atRisk: [] } });
    expect(accessibleName(active() as never)).toBe("Available players");
  });
});

describe("good starters left", () => {
  it("names each position, its level and its counts, and filters the list", async () => {
    await mount(<Harness entries={[...entries, player(20, { position: "TE" })]} />);
    const strip = everything().find((el) => el.getAttribute("aria-label") === SUPPLY_LABEL)!;
    const [qb, te] = strip.all().filter((el) => el.nodeName === "BUTTON");
    expect(te.textContent).toBe("TE tight ends, Running thin, 3 good left, 6 spots open");
    expect(qb.textContent).toContain("Plenty");
    await click(te);
    expect(te.getAttribute("aria-pressed")).toBe("true");
    // An outline is how focus looks, so the pressed look has none of its own.
    expect(te.getAttribute("class")).not.toMatch(/(^| )-?outline/);
    // One position chooser on a phone: the strip has this one.
    expect(button("TE tight ends").getAttribute("class")).toContain("!hidden lg:!inline-flex");
    expect(rows().map((row) => row.getAttribute("abbr"))).toEqual(["Player 20"]);
    await click(te);
    expect(te.getAttribute("aria-pressed")).toBe("false");
    expect(rows()).toHaveLength(10);
  });
});

describe("a queued player another team took", () => {
  const TAKEN = { entryId: "p:30", name: "Player 30", position: "QB", line: "Taken by Team 4 at 2.07" };

  it("stays struck through with the next best, who can be queued", async () => {
    await mount(<Harness pickWasRead={() => false} read={{ ...READ, taken: [TAKEN] }} />);
    expect(tags("s").map((el) => el.textContent)).toEqual(["Player 30"]);
    expect(text()).toContain("Taken by Team 4 at 2.07");
    expect(text()).toContain("Next best QB: Player 1");
    const list = everything().find((el) => el.getAttribute("aria-label") === "Just taken from your queue")!;
    const next = list.all().find((el) => el.nodeName === "BUTTON")!;
    await act(async () => next.focus());
    await click(next);
    expect(said).toContain("Player 1 added to your queue, number 2.");
    expect(active()).toBe(next);
    // He goes too. The button is never handed to the next player under focus.
    await applyAway({ picks: [taken(entries[0], 1)] });
    expect(accessibleName(active() as never)).toBe("Your queue");
    expect(said.filter((line) => line === "Player 1 was just drafted.")).toHaveLength(1);
  });
});

describe("what the room works out", () => {
  let read: DraftRead = NO_READ;
  let set: (patch: { picks?: RoomPick[]; queue?: string[]; currentPickNo?: number }) => void;
  function Probe() {
    const [state, setState] = useState({ picks: [] as RoomPick[], queue: ["p:3", "p:4"], currentPickNo: 1 });
    set = (patch) => setState((old) => ({ ...old, ...patch }));
    read = useDraftRead({
      entries, teams: 12, rounds: 10, draftOrder: "snake", lineup: LINEUP, isSuperflex: true, mySeat: 1, seats: [], running: true, ...state,
    });
    return null;
  }
  const change = async (patch: Parameters<typeof set>[0]) => {
    await act(async () => set(patch));
    await tick();
  };

  it("keeps a taken player until every team has picked again, and shows one toast without speaking", async () => {
    await mount(<ToastProvider><Probe /></ToastProvider>);
    expect(read.turn?.onClock).toBe(true);
    await change({ picks: [taken(entries[2], 2)], currentPickNo: 3 });
    expect(read.taken).toEqual([{ entryId: "p:3", name: "Player 3", position: "QB", line: "Taken by Team 2 at 1.02" }]);
    expect(text()).toContain("Team 2 drafted Player 3");
    expect(everything().some((el) => el.getAttribute("aria-label") === "Draft news")).toBe(true);
    expect(hasButton("Dismiss queue news")).toBe(true);
    expect(everything().some((el) => el.getAttribute("aria-live"))).toBe(false);
    expect(said).toEqual([]);
    // The saved queue drops him, and he still shows, also in the next round.
    await change({ queue: ["p:4"] });
    expect(read.taken).toHaveLength(1);
    await change({ currentPickNo: 14 });
    expect(read.taken).toHaveLength(1);
    await change({ currentPickNo: 15 });
    expect(read.taken).toEqual([]);
  });

  it("joins two that go together, and forgets an undone pick", async () => {
    await mount(<ToastProvider><Probe /></ToastProvider>);
    await change({ picks: [taken(entries[2], 2), taken(entries[3], 3)], currentPickNo: 4 });
    expect(text()).toContain("2 players in your queue were taken");
    expect(read.taken.map((one) => one.name)).toEqual(["Player 4", "Player 3"]);
    await change({ picks: [], currentPickNo: 1, queue: [] });
    expect(read.taken).toEqual([]);
    // Drafted again after the reader took him out of the queue.
    await change({ picks: [taken(entries[2], 2)], currentPickNo: 3 });
    expect(read.taken).toEqual([]);
  });
});

it("draws the win now meter as one picture with the ages as text", async () => {
  const ages = new Map([[1, { age: 28, counted: 5 }], [2, { age: 24, counted: 5 }]]);
  await mount(<WindowMeter window={teamWindow(ages, 1)!} />);
  const picture = everything().find((el) => el.getAttribute("role") === "img")!;
  expect(picture.getAttribute("aria-label")).toBe("Win now or later: leaning win now.");
  expect(text()).toContain("Team age 28.0, room average 26.0.");
  // The words are seen once and, as part of the picture, read once.
  expect(text().split("Leaning win now.")).toHaveLength(2);
  expect(picture.textContent).toContain("Leaning win now.");
});
