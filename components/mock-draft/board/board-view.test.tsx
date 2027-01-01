import { fakeDocument, fakeWindow, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { active, click, fire, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { readFileSync } from "node:fs";
import { act, createRef, useState } from "react";
import { seatForRoomPick } from "@/lib/mock-draft/order";
import { sideTrayWidth, trayState } from "@/lib/mock-draft/tray-layout";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardHostProvider } from "../card-host";
import { button, everything, hasButton, player, tags, text } from "../draft/draft-fixtures";
import { BoardView, type BoardViewHandle, type BoardViewProps } from "./board-view";
import { boardProps, member, pickOf, rookie, seat } from "./board-fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let update: (patch: Partial<BoardViewProps>) => void;
const openPlayer = vi.fn();

function Harness(props: Partial<BoardViewProps>) {
  const [patch, setPatch] = useState<Partial<BoardViewProps>>({});
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <CardHostProvider
      playerCard={(id) => {
        openPlayer(id);
        return null;
      }}
      memberCard={() => null}
    >
      <BoardView {...boardProps()} {...props} {...patch} />
    </CardHostProvider>
  );
}

const apply = (patch: Partial<BoardViewProps>) => act(async () => update(patch));
/** A redraw that takes the focused control away, as a browser would leave it. */
const lose = (patch: Partial<BoardViewProps>) =>
  act(async () => {
    update(patch);
    fakeDocument.activeElement = fakeDocument.body;
  });
const cell = (pickNo: number) =>
  everything().find((el) => el.getAttribute("data-keep") === String(pickNo))!;
const said = (pickNo: number) => spoken(cell(pickNo));

describe("the table", () => {
  it("is a real table with column and row headers and no label on cells", async () => {
    await mount(<Harness />);
    const heads = tags("th").filter((th) => th.getAttribute("scope") === "col");
    expect(heads.map((th) => spoken(th))).toEqual(["Round", "Jo(You)", "Sam", "Team 3Computer mode: Rebuilder"]);
    expect(heads[1].getAttribute("class")).toContain("ss-row-mine");
    const rows = tags("th").filter((th) => th.getAttribute("scope") === "row");
    expect(rows.map((th) => spoken(th))).toEqual([
      "Round 1, left to right",
      "Round 2, right to left",
      "Round 3, left to right",
      "Round 4, right to left",
    ]);
    expect(tags("td")).toHaveLength(12);
    expect(tags("td").some((td) => td.hasAttribute("aria-label"))).toBe(false);
    expect(spoken(tags("caption")[0])).toBe("Teams across, rounds down. Arrow keys move between picks.");
    const region = everything().find((el) => el.getAttribute("role") === "region")!;
    expect(region.getAttribute("aria-label")).toBe("Draft board, scrolls sideways");
    expect(region.getAttribute("tabindex")).toBe("0");
  });

  it("reads each kind of cell in words", async () => {
    await mount(<Harness />);
    expect(said(1)).toContain("#1, yours");
    expect(said(1)).toContain("Player 1");
    expect(said(1)).toContain("BAL");
    expect(said(3)).toContain("#3, latest");
    expect(said(3)).toContain("2027 1.01");
    expect(said(3)).toContain("Rookie pick");
    expect(said(4)).toBe("#4On the clock");
    expect(cell(4).getAttribute("class")).toContain("otc-onclock-cell");
    expect(said(6)).toBe("#6Your next pick");
    expect(said(5)).toBe("#5Open");
  });

  it("says You on the clock, and Changed, and Free agent", async () => {
    const changed = { ...pickOf(1, 1, 1, { changed: true }), nflTeam: null } as ReturnType<typeof pickOf>;
    await mount(<Harness picks={[changed]} onClockPickNo={6} latestPickNo={null} />);
    expect(said(6)).toBe("#6On the clockYou");
    expect(said(1)).toContain("Changed");
    expect(said(1)).toContain("Free agent");
  });

  it("has no live state with nothing on the clock", async () => {
    await mount(<Harness onClockPickNo={null} latestPickNo={null} mySeat={null} />);
    expect(text()).not.toContain("On the clock");
    expect(text()).not.toContain("Your next pick");
  });

  it("shows 3RR and linear directions", async () => {
    await mount(<Harness order="snake_3rr" />);
    const rows = () => tags("th").filter((th) => th.getAttribute("scope") === "row").map((th) => spoken(th));
    expect(rows()[2]).toBe("Round 3, right to left, third round reversal");
    expect(spoken(tags("caption")[0])).toContain("3RR on. Round 3 runs the same way as round 2.");
    await apply({ order: "linear" });
    expect(rows().every((row) => row.endsWith("left to right"))).toBe(true);
  });

  it("opens the player card from a cell", async () => {
    await mount(<Harness />);
    await click(button("Player 2"));
    expect(openPlayer).toHaveBeenCalledWith("p:2");
  });

  it("offers Edit pick on made picks only when the owner may", async () => {
    const onEditPick = vi.fn();
    await mount(<Harness />);
    expect(hasButton("Edit pick 1")).toBe(false);
    await apply({ onEditPick });
    await click(button("Edit pick 3"));
    expect(onEditPick).toHaveBeenCalledWith(3);
    expect(hasButton("Edit pick 4")).toBe(false);
  });

  it("keeps focus in the cell when its pick is changed or removed", async () => {
    await mount(<Harness />);
    await act(async () => button("Player 2").focus());
    await lose({ picks: [pickOf(1, 1, 1), pickOf(5, 2, 2), rookie(3, 3)] });
    expect(active()).toBe(cell(2));
    await act(async () => button("Player 5").focus());
    await lose({ picks: [pickOf(1, 1, 1), rookie(3, 3)] });
    expect(active()).toBe(cell(2));
    expect(active()).not.toBe(fakeDocument.body);
  });

  it("does not take focus back once it has left", async () => {
    await mount(<Harness />);
    await act(async () => button("Player 2").focus());
    await act(async () => button("List").focus());
    await apply({ picks: [] });
    expect(active()).toBe(button("List"));
  });

  it("scrolls to the column on the clock unless the pointer is inside", async () => {
    await mount(<Harness />);
    const box = everything().find((el) => el.getAttribute("role") === "region")!;
    const scrollTo = vi.fn();
    Object.assign(box, { scrollTo, clientWidth: 300 });
    await apply({ onClockPickNo: 5 });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await fire(box, "pointerover", { pointerType: "mouse" });
    await apply({ onClockPickNo: 6 });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe("the view", () => {
  it("switches between Board and List with pressed buttons", async () => {
    const onLayoutChange = vi.fn();
    await mount(<Harness onLayoutChange={onLayoutChange} />);
    expect(button("Board").getAttribute("aria-pressed")).toBe("true");
    await click(button("List"));
    expect(button("List").getAttribute("aria-pressed")).toBe("true");
    expect(tags("table")).toHaveLength(0);
    expect(onLayoutChange).toHaveBeenCalledWith("list");
    expect(tags("h2")[0].textContent).toBe("Draft board");
  });

  it("has Go to the draft tray only with a tray", async () => {
    const onGoToTray = vi.fn();
    await mount(<Harness />);
    expect(hasButton("Go to the draft tray")).toBe(false);
    await apply({ tray: <div>tray here</div>, onGoToTray });
    await click(button("Go to the draft tray"));
    expect(onGoToTray).toHaveBeenCalled();
    expect(text()).toContain("tray here");
  });

  it("focuses the scroll box, or the heading in the list", async () => {
    const handleRef = createRef<BoardViewHandle>();
    await mount(<Harness handleRef={handleRef} />);
    await act(async () => handleRef.current!.focusBoard());
    expect(active().getAttribute("role")).toBe("region");
    await click(button("List"));
    await act(async () => handleRef.current!.focusBoard());
    expect(active().nodeName).toBe("H2");
  });
});

describe("the list", () => {
  const rows = () => tags("li").map((li) => spoken(li));

  it("has a heading and a list per round, made picks then the one on the clock", async () => {
    await mount(<Harness layout="list" />);
    expect(tags("h3").map((h) => h.textContent)).toEqual(["Round 1, left to right", "Round 2, right to left"]);
    expect(tags("ol")).toHaveLength(2);
    expect(rows()).toHaveLength(4);
    expect(rows()[0]).toContain("1.01 (1)");
    expect(rows()[0]).toContain("Player 1");
    expect(rows()[0]).toContain("Yours");
    expect(rows()[2]).toContain("2027 Rookie Pick 1.01");
    expect(rows()[2]).toContain("Latest");
    expect(rows()[3]).toBe("2.01 (4)On the clockTeam 3 Computer");
    expect(text()).toContain("8 picks to go.");
    expect(text()).toContain("2.06 is round 2, pick 6.");
  });

  it("words 3RR in the round heading", async () => {
    const picks = [1, 2, 3, 4, 5, 6, 7].map((n) => pickOf(n, n, 1));
    await mount(<Harness layout="list" order="snake_3rr" picks={picks} entries={[player(1)]} onClockPickNo={null} />);
    expect(tags("h3")[2].textContent).toBe("Round 3, right to left, third round reversal");
    expect(text()).toContain("5 picks to go.");
  });

  it("says when there are no picks, and names Edit buttons", async () => {
    await mount(<Harness layout="list" picks={[]} onClockPickNo={null} rounds={1} />);
    expect(text()).toContain("No picks yet.");
    expect(text()).toContain("3 picks to go.");
    await apply({ picks: [pickOf(1, 1, 1)], onEditPick: () => {} });
    expect(hasButton("Edit pick 1")).toBe(true);
    expect(text()).toContain("2 picks to go.");
  });

  it("moves focus to the row before one that is removed", async () => {
    await mount(<Harness layout="list" />);
    await act(async () => button("Player 2").focus());
    await lose({ picks: [pickOf(1, 1, 1), rookie(3, 3)] });
    expect(active()).toBe(cell(1));
  });
});

const region = () => everything().find((el) => el.getAttribute("role") === "region")!;
const stops = () =>
  everything()
    .filter((el) => el.getAttribute("tabindex") === "0" && el.nodeName === "BUTTON")
    .map((el) => spoken(el));
const press = (key: string) => fire(active(), "keydown", { key });
const focusOn = (name: string) => act(async () => button(name).focus());
const RING = "focus-visible:-outline-offset-4";

describe("review fixes: table", () => {
  it("positions the scroll box, and keeps the caption in view", async () => {
    await mount(<Harness />);
    expect(region().getAttribute("class")!.split(" ")).toContain("relative");
    const words = tags("caption")[0].children[0];
    expect(words.getAttribute("class")).toContain("sticky left-0");
  });

  it("draws focus inside cells and rows, and over the on the clock outline", async () => {
    await mount(<Harness />);
    for (const pickNo of [1, 4, 5]) expect(cell(pickNo).getAttribute("class")).toContain(RING);
    await click(button("List"));
    for (const li of tags("li")) expect(li.getAttribute("class")).toContain(RING);
    const css = readFileSync("app/globals.css", "utf8").replace(/\r/g, "");
    expect(css).toContain(
      ".otc-onclock-cell:focus-visible {\n  outline: 7px solid rgb(var(--c-focus));\n  outline-offset: -7px;\n}",
    );
  });

  it("has one tab stop, on the latest pick, then on the one last focused", async () => {
    await mount(<Harness picks={[pickOf(1, 1, 1), pickOf(2, 2, 2), pickOf(3, 3, 3)]} />);
    expect(stops()).toEqual(["Player 3"]);
    await focusOn("Player 1");
    expect(stops()).toEqual(["Player 1"]);
    await apply({ picks: [pickOf(2, 2, 2), pickOf(3, 3, 3), pickOf(1, 1, 1)], latestPickNo: 2 });
    expect(stops()).toEqual(["Player 1"]);
  });

  it("falls back to the nearest earlier pick when the stop is removed", async () => {
    await mount(<Harness picks={[pickOf(1, 1, 1), pickOf(2, 2, 2), pickOf(3, 3, 3)]} />);
    await apply({ picks: [pickOf(1, 1, 1), pickOf(2, 2, 2)] });
    expect(stops()).toEqual(["Player 2"]);
  });

  it("moves with the arrows, Home and End", async () => {
    // Snake, three teams: round 1 is picks 1 2 3, round 2 is 6 5 4 by seat.
    const picks = [pickOf(1, 1, 1), pickOf(2, 2, 2), pickOf(3, 3, 3), pickOf(4, 4, 3), pickOf(5, 6, 1)];
    await mount(<Harness picks={picks} onClockPickNo={5} latestPickNo={1} />);
    await focusOn("Player 1");
    expect((await press("ArrowRight")).defaultPrevented).toBe(true);
    expect(active()).toBe(button("Player 2"));
    await press("End");
    expect(active()).toBe(button("Player 3"));
    await press("ArrowDown");
    expect(active()).toBe(button("Player 4"));
    // Seat 2 has no pick in round 2, so left goes on to seat 1.
    await press("ArrowLeft");
    expect(active()).toBe(button("Player 5"));
    await press("ArrowUp");
    expect(active()).toBe(button("Player 1"));
    expect((await press("ArrowUp")).defaultPrevented).toBe(false);
    await press("End");
    await press("Home");
    expect(active()).toBe(button("Player 1"));
    expect(stops()).toEqual(["Player 1"]);
  });

  it("does not move focus or change the pick number order in 3RR or linear", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => seat(i + 1));
    await mount(<Harness seats={twelve} rounds={5} picks={[]} onClockPickNo={null} />);
    for (const order of ["snake", "snake_3rr", "linear"] as const) {
      await apply({ order });
      const got = tags("td").map((td) => Number(td.getAttribute("data-keep")));
      expect(got).toHaveLength(60);
      got.forEach((pickNo, i) => {
        expect(Math.ceil(pickNo / 12)).toBe(Math.floor(i / 12) + 1);
        expect(seatForRoomPick(pickNo, 12, order)).toBe((i % 12) + 1);
      });
    }
  });

  it("numbers rookie picks by the order they were taken, not by pick number", async () => {
    const first = { ...rookie(3, 3), seq: 2 };
    const second = { ...rookie(1, 1), seq: 1 };
    await mount(<Harness picks={[first, second]} />);
    expect(said(1)).toContain("2027 1.01");
    expect(said(3)).toContain("2027 1.02");
    await apply({ picks: [first] });
    expect(said(3)).toContain("2027 1.01");
  });

  it("keeps the Edit button in place when the pick's player changes", async () => {
    await mount(<Harness onEditPick={() => {}} />);
    const edit = button("Edit pick 2");
    await apply({ picks: [pickOf(1, 1, 1), pickOf(5, 2, 2), rookie(3, 3)] });
    expect(button("Edit pick 2")).toBe(edit);
  });

  it("links names to player pages when given, on the board and in the list", async () => {
    await mount(<Harness playerHref={(id) => (id === "1" ? "/players/one" : null)} />);
    const links = () => everything().filter((el) => el.nodeName === "A");
    expect(links().map((a) => a.getAttribute("href"))).toEqual(["/players/one"]);
    await click(button("List"));
    expect(links().map((a) => a.getAttribute("href"))).toEqual(["/players/one"]);
    expect(button("Player 2")).toBeTruthy();
  });

  it("keeps the focus ring off the page after a press elsewhere", async () => {
    await mount(<Harness />);
    await focusOn("Player 2");
    await fire(tags("h2")[0], "pointerdown");
    await lose({ picks: [pickOf(1, 1, 1), pickOf(5, 2, 2), rookie(3, 3)] });
    expect(active()).toBe(fakeDocument.body);
  });

  it("gives the place up on a press on blank space inside the board", async () => {
    await mount(<Harness />);
    await focusOn("Player 2");
    await fire(tags("caption")[0], "pointerdown");
    await lose({ picks: [pickOf(1, 1, 1), pickOf(5, 2, 2), rookie(3, 3)] });
    expect(active()).toBe(fakeDocument.body);
  });

  it("keeps the place for a press on a cell", async () => {
    await mount(<Harness />);
    await focusOn("Player 2");
    await fire(cell(1), "pointerdown");
    await lose({ picks: [pickOf(1, 1, 1), pickOf(5, 2, 2), rookie(3, 3)] });
    expect(active()).toBe(cell(2));
  });
});

describe("review fixes: list", () => {
  it("says Computer, Autopick and the reader's next pick", async () => {
    const seats = [member(1, "Jo"), member(2, "Sam"), seat(3, { autopick: true })];
    await mount(<Harness layout="list" seats={seats} />);
    const rows = tags("li").map((li) => spoken(li));
    expect(rows[3]).toContain("Team 3 Computer");
    expect(rows[3]).toContain("Autopick");
    expect(rows[2]).not.toContain("Autopick");
    expect(text()).toContain("8 picks to go. Your next pick is 2.03 (6).");
  });

  it("draws the drafter as a name, not a button", async () => {
    await mount(<Harness layout="list" />);
    expect(hasButton("Jo")).toBe(false);
    expect(hasButton("Sam")).toBe(false);
  });
});

describe("steals and reaches", () => {
  const marks = new Map([
    [1, { kind: "steal" as const, places: 7 }],
    [2, { kind: "reach" as const, places: -9 }],
  ]);

  it("marks the cells in words, counts them, and switches off", async () => {
    await mount(<Harness marks={marks} />);
    expect(said(1)).toContain("Steal +7 places");
    expect(said(2)).toContain("Reach -9 places");
    expect(said(3)).not.toContain("Steal");
    expect(text()).toContain("1 steal, 1 reach so far.");
    const box = button("Show steals and reaches");
    expect(box.getAttribute("aria-checked")).toBe("true");
    await click(box);
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(said(1)).not.toContain("Steal");
    expect(text()).not.toContain("so far.");
    await click(box);
    await click(button("List"));
    expect(spoken(tags("li")[0])).toContain("Steal +7 places");
  });

  it("redraws a cell when its mark arrives", async () => {
    await mount(<Harness />);
    expect(hasButton("Show steals and reaches")).toBe(false);
    await apply({ marks });
    expect(said(1)).toContain("Steal +7 places");
  });

  it("offers steals alone on a saved draft", async () => {
    await mount(<Harness marks={new Map([[1, { kind: "steal", places: 7 }]])} marksStored onClockPickNo={null} />);
    expect(hasButton("Show steals")).toBe(true);
    expect(text()).toContain("1 steal.");
  });
});

describe("the columns", () => {
  it("are one width, with the team on the clock marked", async () => {
    await mount(<Harness />);
    const table = tags("table")[0];
    expect(table.getAttribute("class")).toContain("table-fixed");
    expect((table.style as unknown as Record<string, string>).width).toBe("472px");
    const swept = tags("th").filter((th) => th.all().some((el) => (el.getAttribute("class") ?? "").includes("md-sweep")));
    expect(swept.map((th) => spoken(th))).toEqual(["Team 3Computer mode: Rebuilder"]);
  });
});

describe("room for the tray", () => {
  const grid = async (width: number, dock: "side" | "bottom", wide = false) => {
    await mount(
      <BoardView {...boardProps()} tray={<p data-tray="">Tray</p>} trayState={trayState({ dock, wide }, { width, height: 900 })} />,
    );
    const box = tags("p").find((el) => el.hasAttribute("data-tray"))!.parentNode as FakeElement;
    const found = box.getAttribute("class") ?? "";
    await unmount();
    return found;
  };

  it("stands beside the board, and under it at the bottom and on a phone", async () => {
    expect(await grid(1440, "side")).toContain("500px");
    expect(await grid(1100, "side")).toContain("400px");
    // The board keeps 472 px and the 24 px gap.
    expect(await grid(1440, "side", true)).toContain("min(760px,calc(100%_-_496px))");
    expect(await grid(1440, "bottom")).not.toContain("grid");
    expect(await grid(390, "side")).not.toContain("grid");
  });

  it("is as wide as the strip after a pick believes", async () => {
    for (const [width, wide] of [[1440, false], [1100, false], [1440, true]] as const) {
      const words = sideTrayWidth(trayState({ dock: "side", wide }, { width, height: 900 }))!;
      expect(await grid(width, "side", wide)).toContain(words.replace(/, /g, ",").replace(/ /g, "_"));
    }
    expect(sideTrayWidth(trayState({ dock: "bottom", wide: true }, { width: 1440, height: 900 }))).toBeNull();
  });

  it.each([
    [1440, false, "smooth", "scroll-mt-2"],
    [1440, true, "auto", "scroll-mt-2"],
    [390, false, "smooth", "-scroll-mt-8"],
  ])("scrolls to the tray at %i px, and only down to it (reduced motion %s)", async (width, still, behavior, margin) => {
    const win = fakeWindow as unknown as Record<string, unknown>;
    const before = win.matchMedia;
    win.matchMedia = () => ({ matches: still, addEventListener: () => {}, removeEventListener: () => {} });
    const root = document.documentElement.style as unknown as Record<string, unknown>;
    root.getPropertyValue = (name: string) => ({ "--md-band-h": "100px", "--md-links-h": "48px" })[name] ?? "";
    try {
      const handleRef = createRef<BoardViewHandle>();
      await mount(
        <BoardView {...boardProps()} handleRef={handleRef} tray={<p data-tray="">Tray</p>} trayState={trayState({ dock: "side", wide: false }, { width, height: 900 })} />,
      );
      const box = tags("p").find((el) => el.hasAttribute("data-tray"))!.parentNode as FakeElement;
      expect(box.getAttribute("class")!.split(" ")).toContain(margin);
      const scrollIntoView = vi.fn();
      let top = 858;
      Object.assign(box, { scrollIntoView, getBoundingClientRect: () => ({ top }) });
      handleRef.current!.showTray();
      expect(scrollIntoView.mock.calls).toEqual([[{ block: "start", behavior }]]);
      // Further down the page the tray is stuck in view already.
      top = -400;
      handleRef.current!.showTray();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      win.matchMedia = before;
      delete root.getPropertyValue;
    }
  });
});
