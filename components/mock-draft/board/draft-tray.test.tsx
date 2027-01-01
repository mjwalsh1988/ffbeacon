import { FakeElement, FakeEvent, fakeDocument, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  fire,
  mount,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, createRef, useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINEUP,
  button,
  everything,
  hasButton,
  player,
  players,
  rookiePick,
  tags,
  taken,
  text,
} from "../draft/draft-fixtures";
import { CardHostProvider } from "../card-host";
import { turnText } from "../draft/reason-line";
import { trayState } from "@/lib/mock-draft/tray-layout";
import { DraftTray, nearestStop, type DraftTrayProps, type TrayStop } from "./draft-tray";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line), now: (line: string) => said.push(line), assertive: () => {} };
vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => announcer,
  AnnouncerOutlet: () => null,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  stops.length = 0;
  layouts.length = 0;
  onDraft.mockClear();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

/** What each screen gives. The bottom tray of a large screen shows the list and the queue at once. */
const look = (width: number, dock: "side" | "bottom" = "side", wide = false) => trayState({ dock, wide }, { width, height: 900 });
const BOTTOM = look(1440, "bottom");
const SIDE = look(1440);
const WIDE = look(1440, "side", true);
const PHONE = look(390);

let openPhone: (open: boolean) => void;
let update: (patch: Partial<DraftTrayProps>) => void;
const onDraft = vi.fn();
const stops: TrayStop[] = [];
const layouts: object[] = [];
const onBack = vi.fn();

function Harness(props: Partial<DraftTrayProps>) {
  const [patch, setPatch] = useState<Partial<DraftTrayProps>>({});
  const [stop, setStop] = useState<TrayStop | null>(props.stop === undefined ? "half" : props.stop);
  const [phoneOpen, setPhoneOpen] = useState(props.phoneOpen ?? false);
  openPhone = setPhoneOpen;
  const [state, setState] = useState(props.state ?? BOTTOM);
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <DraftTray
      entries={players(14)}
      picks={[]}
      teams={12}
      lineup={LINEUP}
      rookiePicks={false}
      mySeat={1}
      turn={{ kind: "mine" }}
      onClockName="Team 1"
      pickNo={19}
      draftingEntryId={null}
      refusal={null}
      askBeforeDraft={false}
      pickWasRead={() => false}
      onDraft={onDraft}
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
      onBackToBoard={onBack}
      {...props}
      {...patch}
      stop={stop}
      onStopChange={(next) => {
        stops.push(next);
        setStop(next);
      }}
      phoneOpen={phoneOpen}
      onPhoneOpenChange={setPhoneOpen}
      state={patch.state ?? state}
      onLayoutChange={(change) => {
        layouts.push(change);
        setState(look(1440, change.dock ?? (state.place === "side" ? "side" : "bottom"), change.wide ?? state.wide));
      }}
    />
  );
}

describe("DraftTray review of the reads", () => {
  const marks = new Map([["p:1", "likely"]] as const);
  const read = { turn: null, marks, supply: [], atRisk: [], taken: [] };

  it("draws no rows while it is closed", async () => {
    await render({ stop: null });
    expect(tags("tr")).toHaveLength(0);
    await click(button("Open draft tray"));
    expect(tags("tr").length).toBeGreaterThan(5);
    await click(button("Close draft tray"));
    expect(tags("tr")).toHaveLength(0);
  });

  it("explains the marks, and puts a queued player's under his name", async () => {
    await render({ read, queue: ["p:1"] });
    expect(text()).toContain("No words means he is further down the list.");
    const [ownQueue] = tags("ol");
    expect(ownQueue.all().some((el) => el.nodeName === "DIV" && el.textContent === "Likely gone")).toBe(true);
  });
});

const body = () => everything().find((el) => (el.getAttribute("class") ?? "").includes("ss-scroll"))!;
const render = (props: Partial<DraftTrayProps> = {}) => mount(<Harness {...props} />);
function Card({ close }: { close: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    return () => {
      fakeDocument.activeElement = fakeDocument.body;
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true">
      <button ref={ref} type="button" onClick={close}>
        Close card
      </button>
    </div>
  );
}
const renderWithCards = (props: Partial<DraftTrayProps> = {}) =>
  mount(
    <CardHostProvider playerCard={(_, close) => <Card close={close} />} memberCard={() => null}>
      <Harness {...props} />
    </CardHostProvider>,
  );
const focusOn = (name: string) =>
  act(async () => {
    button(name).focus();
  });

describe("DraftTray", () => {
  it("is a labeled region with ten rows, stats and names on every button", async () => {
    await render();
    const section = tags("section")[0];
    const heading = tags("h3")[0];
    expect(section.getAttribute("aria-labelledby")).toBe(heading.getAttribute("id"));
    expect(text()).toContain(turnText({ kind: "mine" }));
    expect(text()).not.toContain("You are on the clock.");
    for (const figure of ["QB1", "24.8", "62%"]) expect(text()).toContain(figure);
    expect(hasButton("Draft Player 10")).toBe(true);
    expect(hasButton("Draft Player 11")).toBe(false);
    await click(button("Back to the board"));
    expect(onBack).toHaveBeenCalled();
    await click(button("Show 25 more"));
    expect(hasButton("Draft Player 14")).toBe(true);
  });

  it("opens, resizes and closes by button, and says each", async () => {
    await render({ stop: null });
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(hasButton("Taller draft tray")).toBe(false);
    const toggle = button("Open draft tray");
    await act(async () => toggle.focus());
    await click(toggle);
    expect(said).toEqual(["Tray half open."]);
    // The same button, so focus stays on it.
    expect(active() === button("Close draft tray")).toBe(true);
    await click(button("Taller draft tray"));
    expect(said).toContain("Tray fully open.");
    await click(button("Shorter draft tray"));
    await click(button("Close draft tray"));
    expect(said.at(-1)).toBe("Tray closed.");
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(active() === toggle).toBe(true);
  });

  it("is always open beside the board, with nothing to open or resize", async () => {
    await render({ stop: null, state: SIDE });
    expect(body().hasAttribute("hidden")).toBe(false);
    expect(hasButton("Draft Player 1")).toBe(true);
    expect(hasButton("Close draft tray")).toBe(false);
    expect(hasButton("Taller draft tray")).toBe(false);
    const style = tags("section")[0].style as unknown as Record<string, string>;
    expect(style.bottom).toBeUndefined();
    expect(style.height).toContain("100dvh");
  });

  it("snaps a drag of the grip to the nearest stop", async () => {
    const heights = { collapsed: 100, half: 320, tall: 640 };
    expect(nearestStop(90, heights)).toBe("collapsed");
    expect(nearestStop(400, heights)).toBe("half");
    expect(nearestStop(900, heights)).toBe("tall");
    await render();
    const grip = everything().find((el) => (el.getAttribute("class") ?? "").includes("cursor-grab"))!;
    expect(grip.getAttribute("aria-hidden")).toBe("true");
    await fire(grip, "pointerdown", { clientY: 500 });
    await fire(grip, "pointerup", { clientY: 502 });
    expect(said).toEqual([]);
  });

  it("starts closed for a watcher, who gets no Draft or queue", async () => {
    await render({ turn: { kind: "watching" }, mySeat: null, stop: null });
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(hasButton("Draft Player 1")).toBe(false);
    expect(text()).not.toContain("Your queue");
  });

  it("keeps Draft focusable off turn and says why", async () => {
    const turn = { kind: "waiting", onClock: "Team 7" } as const;
    await render({ turn, onClockName: "Team 7", queue: ["p:2"] });
    expect(text()).not.toContain("Team 7 is on the clock.");
    const draft = button("Draft Player 1");
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    await click(draft);
    expect(said).toContain(turnText(turn));
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("drafts from the queue and moves focus to the tray heading", async () => {
    await render({ queue: ["p:3"] });
    expect(tags("h4")[0].textContent).toBe("Your queue");
    const queueDraft = tags("ol")[0].all().find((el) => el.nodeName === "BUTTON" && el.textContent === "Draft Player 3")!;
    await click(queueDraft);
    expect(onDraft).toHaveBeenCalledWith("p:3");
    expect(active()).toBe(tags("h3")[0]);
  });

  it("asks before drafting and drops the question when the player goes", async () => {
    await render({ askBeforeDraft: true });
    await click(button("Draft Player 1"));
    expect(text()).toContain("Draft Player 1?");
    expect(onDraft).not.toHaveBeenCalled();
    await act(async () => update({ picks: [taken(player(1), 19)] }));
    expect(said).toContain("Player 1 was just taken. Pick someone else.");
  });

  it("keeps focus in the list when another team takes the focused row", async () => {
    await renderWithCards();
    await focusOn("Draft Player 1");
    const focused = button("Draft Player 1");
    await act(async () => {
      update({ picks: [taken(player(1), 19)] });
      focused.ownerDocument!.activeElement = focused.ownerDocument!.body;
    });
    expect(active()).toBe(button("Player 2"));
    expect(onDraft).not.toHaveBeenCalled();
    expect(said).toContain("Player 1 was just drafted.");
  });

  it("words nulls, and offers a ref for the heading", async () => {
    const ref = createRef<HTMLHeadingElement>();
    await render({
      headingRef: ref,
      onClockName: null,
      turn: { kind: "paused" },
      entries: [
        player(1, { stats: null }),
        player(2, {
          stats: {
            season: 2026,
            positionFinish: null,
            pointsPerGame: null,
            totalPoints: null,
            beatRate: null,
            missingReason: "rookie",
          },
        }),
        rookiePick(1, null),
      ],
      rookiePicks: true,
    });
    expect(ref.current).toBe(tags("h3")[0] as unknown as HTMLHeadingElement);
    expect(text()).toContain("No team is on the clock.");
    expect(text()).toContain("Stats not available");
    expect(text()).toContain("Rookie, no games yet");
    expect(text()).toContain("No market value");
    expect(text()).not.toContain("PPG0");
  });

  it("shows only the header when the draft is finished", async () => {
    await render({ turn: { kind: "finished" } });
    expect(text()).toContain("The draft is finished.");
    expect(hasButton("Draft Player 1")).toBe(false);
  });

  /** Takes a player away and drops focus, as a browser does with a removed node. */
  const lose = (patch: Partial<DraftTrayProps>) => {
    const at = active();
    return act(async () => {
      update(patch);
      at.ownerDocument!.activeElement = at.ownerDocument!.body;
    });
  };
  /** Presses a button and waits out the dialog's exit. */
  const confirm = async () => {
    await click(tags("button").filter((el) => el.textContent === "Draft").at(-1)!);
  };

  it("does not name a row the room already read", async () => {
    await renderWithCards({ pickWasRead: () => true });
    await focusOn("Draft Player 1");
    await lose({ picks: [taken(player(1), 19)] });
    expect(active() === button("Player 2")).toBe(true);
    expect(said).toEqual([]);
  });

  it.each([
    ["false", () => Promise.resolve(false)],
    ["rejected", () => Promise.reject(new Error("no"))],
  ])("keeps focus off the page body when a pick is %s", async (kind, answer) => {
    let settle = () => {};
    await render({
      onDraft: () => new Promise<void>((resolve) => (settle = resolve)).then(answer),
    });
    await focusOn("Draft Player 1");
    await click(button("Draft Player 1"));
    await lose({ picks: [taken(player(1), 19)] });
    await act(async () => settle());
    expect(active() === tags("h3")[0]).toBe(true);
    if (kind === "rejected") {
      expect(text()).toContain("That pick did not go through. Try again.");
    }
  });

  it("leaves focus where the reader went while a pick was sent", async () => {
    let settle = () => {};
    await render({ onDraft: () => new Promise<void>((resolve) => (settle = resolve)) });
    await click(button("Draft Player 1"));
    await focusOn("Back to the board");
    await act(async () => settle());
    expect(active() === button("Back to the board")).toBe(true);
  });

  it("says nothing when the timer drafts the player for the reader", async () => {
    await render({ askBeforeDraft: true });
    await click(button("Draft Player 1"));
    await act(async () =>
      update({
        picks: [taken(player(1), 19, 1)],
        turn: { kind: "waiting", onClock: "Team 2" },
        pickNo: 20,
      }),
    );
    expect(text()).not.toContain("Draft Player 1?");
    expect(said).toEqual([]);
    expect(text()).not.toContain("was just taken");
  });

  it("closes the confirm step and says why when the pick moves on", async () => {
    await render({ askBeforeDraft: true });
    await click(button("Draft Player 1"));
    await act(async () => update({ pickNo: 30 }));
    expect(text()).not.toContain("Draft Player 1?");
    expect(said).toContain("That pick did not go through. Try again.");
    expect(text()).toContain("That pick did not go through. Try again.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("sends a confirmed pick, but not once the step has closed", async () => {
    await render({ askBeforeDraft: true });
    await click(button("Draft Player 1"));
    await confirm();
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(onDraft).toHaveBeenCalledTimes(1);

    onDraft.mockClear();
    await click(button("Draft Player 2"));
    await confirm();
    await act(async () => update({ turn: { kind: "paused" } }));
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(onDraft).not.toHaveBeenCalled();
  });
});

describe("DraftTray review fixes", () => {
  const section = () => tags("section")[0];
  const styleOf = () => section().style as unknown as Record<string, string>;
  const rookies = {
    entries: [...players(3), rookiePick(1), rookiePick(2)],
    rookiePicks: true,
    queue: ["r:2027"],
  };
  const board = {
    order: {
      choice: { id: "my_board" as const, boardId: "b" },
      onChoose: () => {},
      sourceName: "FF Beacon",
      formats: [],
      roomFormat: { slug: "f", displayName: "Superflex" },
      adpAsOf: null,
      boardAccess: true,
      boardName: "My startup board",
      mineSlot: () => null,
      staffSlot: () => null,
    },
    board: { playerIds: ["2", "90", "91"], tierBreaks: [] },
  };

  it("opens to less than half the screen, and only the body scrolls", async () => {
    await render();
    expect(styleOf().height).toContain("max(260px, min(46dvh, 400px");
    expect(styleOf().height).toContain("220px");
    await click(button("Taller draft tray"));
    expect(styleOf().height.startsWith("max(max(260px, min(46dvh, 400px")).toBe(true);
    expect(section().getAttribute("class")).toContain("overflow-hidden");
    expect(section().getAttribute("class")).toContain("lg:[--md-tray-cap:640px]");
    expect(section().getAttribute("class")).toContain("[@media(max-height:479px)]:!h-auto");
    expect(body().getAttribute("class")).toContain("[@media(max-height:479px)]:!overflow-visible");
  });

  it("draws the clock line only when the reason line does not say it", async () => {
    await render({ turn: { kind: "paused" } });
    expect(text()).toContain("Team 1 is on the clock.");
    await act(async () => update({ onClockIsMe: true }));
    expect(text()).toContain("You are on the clock.");
    expect(text()).not.toContain("Team 1 is on the clock.");
  });

  it("moves focus off a queued rookie pick that another team takes", async () => {
    await render(rookies);
    const draft = tags("ol")[0]
      .all()
      .find((el) => el.nodeName === "BUTTON" && el.textContent === "Draft 2027 Rookie Pick 1.01")!;
    await act(async () => draft.focus());
    await act(async () => {
      update({ picks: [taken(rookiePick(1), 19)] });
      draft.ownerDocument!.activeElement = draft.ownerDocument!.body;
    });
    expect(active() === tags("h3")[0]).toBe(true);
    expect(said).toContain("2027 Rookie Pick 1.01 was just drafted.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("shows whether it is open, and ties the buttons to that", async () => {
    await render();
    const toggle = button("Close draft tray");
    expect(description(toggle)).toBe("Tray half open.");
    expect(description(button("Taller draft tray"))).toBe("Tray half open.");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(body().getAttribute("id"));
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(description(toggle)).toBe("Tray closed.");
  });

  it("shows how many board players are left out", async () => {
    await render(board);
    expect(text()).toContain("2 players on My startup board are not in this draft.");
  });

  it("gives Show 25 more somewhere to land on a watcher's rookie pick", async () => {
    await renderWithCards({
      entries: [...players(10), rookiePick(1)],
      rookiePicks: true,
      mySeat: null,
      turn: { kind: "watching" },
      stop: "half",
    });
    await click(button("Show 25 more"));
    expect(active() === tags("h3")[0]).toBe(true);
  });

  it("keeps the picking for a team banner in view with the tray closed", async () => {
    await render({ stop: null, banner: <p>Picking for Jo</p> });
    expect(body().textContent).not.toContain("Picking for Jo");
    expect(text()).toContain("Picking for Jo");
  });

  it("stays closed with no controls once the draft is finished", async () => {
    await render({ turn: { kind: "finished" }, stop: "tall" });
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(hasButton("Open draft tray")).toBe(false);
    expect(hasButton("Shorter draft tray")).toBe(false);
    expect(everything().some((el) => (el.getAttribute("class") ?? "").includes("cursor-grab"))).toBe(
      false,
    );
  });

  it("points the list at the PPG explainer", async () => {
    await render();
    const list = tags("table")[0];
    const line = everything().find(
      (el) => el.getAttribute("id") === list.getAttribute("aria-describedby"),
    );
    expect(line?.textContent).toContain("PPG is points per game.");
    expect(line?.textContent).toContain("Value is the FF Beacon value.");
    expect(line?.textContent).toContain("Finish and PPG are from 2026.");
  });

  it("leaves the tray out of the scroll padding while focus is in it", async () => {
    await render();
    const padding = () =>
      (document.documentElement.style as unknown as Record<string, string>).scrollPaddingBottom;
    await focusOn("Draft Player 1");
    expect(padding()).not.toContain("--md-tray-h");
    await act(async () => fakeDocument.body.focus());
    expect(padding()).toContain("--md-tray-h");
  });

  it("leaves focus on Draft when a pick is refused and the row is still there", async () => {
    await render({ onDraft: () => false });
    const draft = button("Draft Player 1");
    await act(async () => draft.focus());
    await click(draft);
    expect(active() === draft).toBe(true);
  });

  it("says nothing when the timer drafts someone else for the reader", async () => {
    await render({ askBeforeDraft: true });
    await click(button("Draft Player 1"));
    await act(async () =>
      update({
        picks: [taken(player(5), 19, 1)],
        turn: { kind: "waiting", onClock: "Team 2" },
        pickNo: 20,
      }),
    );
    expect(said).toEqual([]);
  });

  it("does not carry an open step from another team's pick to the reader's", async () => {
    await render({ turn: { kind: "acting", teamName: "Jo", automatic: false } });
    await click(button("Choose Player 2"));
    await act(async () => update({ turn: { kind: "mine" }, pickNo: 20 }));
    expect(text()).not.toContain("Give Player 2 to Jo?");
    expect(said).toContain("That pick did not go through. Try again.");
  });

  it("moves to the next name when a card closes over a drafted player", async () => {
    await renderWithCards();
    await click(button("Player 4"));
    await act(async () => update({ picks: [taken(player(4), 19)] }));
    await click(button("Close card"));
    expect(accessibleName(active() as never)).toBe("Player 5");
  });
});

describe("DraftTray in each place", () => {
  const LAYOUT = [
    "Wider draft tray",
    "Narrower draft tray",
    "Taller draft tray",
    "Close draft tray",
    "To bottom, move draft tray",
    "To side, move draft tray",
  ];
  const drawn = () => LAYOUT.filter((name) => hasButton(name));

  it.each([
    ["side", SIDE, [LAYOUT[0], LAYOUT[4]]],
    ["side, wide", WIDE, [LAYOUT[1], LAYOUT[4]]],
    ["side on a small desktop", look(1100), [LAYOUT[4]]],
    ["bottom", BOTTOM, [LAYOUT[2], LAYOUT[3], LAYOUT[5]]],
    ["bottom on a tablet", look(800), [LAYOUT[2], LAYOUT[3]]],
    ["phone", PHONE, [LAYOUT[3]]],
  ])("has the buttons of the %s state", async (_name, state, names) => {
    await render({ state, phoneOpen: true });
    expect(drawn()).toEqual(names);
  });

  it.each([
    [SIDE, "Wider draft tray", "Narrower draft tray", { wide: true }, "Draft tray is wider, with more columns."],
    [WIDE, "Narrower draft tray", "Wider draft tray", { wide: false }, "Draft tray is back to its normal width."],
    [SIDE, "To bottom, move draft tray", "To side, move draft tray", { dock: "bottom" }, "Draft tray moved to the bottom of the screen."],
    [BOTTOM, "To side, move draft tray", "To bottom, move draft tray", { dock: "side" }, "Draft tray moved beside the board."],
  ])("keeps focus on the same button when it moves, and says it once (%#)", async (state, before, after, change, line) => {
    await render({ state });
    const section = tags("section")[0];
    const pressed = button(before);
    await act(async () => pressed.focus());
    await click(pressed);
    expect(layouts).toEqual([change]);
    expect(said).toEqual([line]);
    expect(active() === pressed).toBe(true);
    expect(button(after) === pressed).toBe(true);
    expect(tags("section")[0] === section).toBe(true);
  });

  it("opens a closed tray that moves to the bottom, with one line said", async () => {
    await render({ state: SIDE, stop: "collapsed" });
    await click(button("To bottom, move draft tray"));
    expect(stops).toEqual(["half"]);
    expect(said).toHaveLength(1);
    expect(body().hasAttribute("hidden")).toBe(false);
  });

  it("starts closed on a phone, opens by one real button, and saves no height", async () => {
    await render({ state: PHONE, stop: "tall" });
    const toggle = button("Open draft tray");
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe(body().getAttribute("id"));
    await act(async () => toggle.focus());
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(body().hasAttribute("hidden")).toBe(false);
    expect(description(toggle)).toBe("Tray open.");
    expect(active() === toggle).toBe(true);
    await click(toggle);
    expect(said).toEqual(["Tray open.", "Tray closed."]);
    expect(stops).toEqual([]);
  });

  it("takes a tap on the phone's grip as a press of the button", async () => {
    await render({ state: PHONE });
    const grip = everything().find((el) => (el.getAttribute("class") ?? "").includes("cursor-grab"))!;
    for (const open of [true, false]) {
      await fire(grip, "pointerdown", { clientY: 500 });
      await fire(grip, "pointerup", { clientY: 503 });
      expect(body().hasAttribute("hidden")).toBe(!open);
    }
  });

  it("moves focus to the title when a phone tray closes over it", async () => {
    await render({ state: PHONE, phoneOpen: true });
    await focusOn("Draft Player 1");
    await click(button("Close draft tray"));
    expect(body().contains(active())).toBe(false);
    expect(active() === fakeDocument.body).toBe(false);
  });

  it("keeps focus on the same player's button when the screen changes the rows, and says nothing", async () => {
    await render({ state: look(800) });
    await focusOn("Draft Player 2");
    const old = active();
    await act(async () => {
      update({ state: look(1100) });
      fakeDocument.activeElement = fakeDocument.body;
    });
    expect(active() === old).toBe(false);
    expect(active() === button("Draft Player 2")).toBe(true);
    expect(said).toEqual([]);
  });

  it("shows the turn in the header by its fill and a tag", async () => {
    await render({ state: SIDE });
    const header = () => everything().find((el) => el.hasAttribute("data-tray-header"))!;
    expect(header().getAttribute("class")).toContain("ss-row-mine");
    expect(header().textContent).toContain("Your turn");
    await act(async () => update({ turn: { kind: "waiting", onClock: "Jo" } }));
    expect(header().getAttribute("class")).not.toContain("ss-row-mine");
    expect(header().textContent).not.toContain("Your turn");
  });

  it.each([["side", SIDE], ["bottom", BOTTOM], ["phone", PHONE]])(
    "draws a refusal in the turn lines' own space (%s)",
    async (_name, state) => {
      await render({ state, phoneOpen: true });
      const space = () => everything().filter((el) => el.hasAttribute("data-turn-space"));
      expect(space()).toHaveLength(1);
      // Two lines of small type under the title, and of body type beside it at the bottom.
      expect(space()[0].getAttribute("class")).toContain(state === BOTTOM ? "min-h-[47px]" : "min-h-8");
      await act(async () => update({ refusal: "That player is gone." }));
      expect(space()[0].textContent).toContain("That player is gone.");
      // A set height, so a refusal of any length moves nothing.
      const held = space()[0].all().find((el) => el.hasAttribute("data-refusal-space"))!;
      expect(held.getAttribute("class")).toMatch(state === BOTTOM ? /(^| )h-\[47px\]/ : /(^| )h-8( |$)/);
      const turn = space()[0].all().find((el) => el.nodeName === "P" && el.textContent === turnText({ kind: "mine" }))!;
      expect((turn.parentNode as typeof turn).getAttribute("class")).toBe("sr-only");
    },
  );

  it("says under the tools that a choice was not saved", async () => {
    await render({ state: SIDE, saveProblem: "Not saved." });
    expect(body().textContent).toContain("Not saved.");
  });
});

describe("DraftTray queue", () => {
  const changed = vi.fn();
  beforeEach(() => changed.mockClear());

  it("has Draft and Queue on one line, and queues a player off the clock", async () => {
    for (const state of [SIDE, BOTTOM, PHONE]) {
      await render({
        state,
        phoneOpen: true,
        turn: { kind: "waiting", onClock: "Jo" },
        queue: ["p:2"],
        onQueueChange: changed,
      });
      const add = button("Add Player 1 to queue");
      const line = add.parentNode as typeof add;
      expect(line.hasAttribute("data-tray-actions")).toBe(true);
      expect(line.getAttribute("class")).toMatch(/(^| )flex( |$)/);
      expect(line.getAttribute("class")).not.toContain("flex-col");
      expect(button("Draft Player 1").parentNode === line).toBe(true);
      await click(add);
      expect(changed).toHaveBeenLastCalledWith(["p:2", "p:1"]);
      expect(said.at(-1)).toBe("Player 1 added to your queue, number 2.");
      await unmount();
    }
  });

  it("switches between the players and the queue beside the board", async () => {
    await render({ state: SIDE, queue: ["p:2", "p:3"] });
    expect(tags("h4")).toHaveLength(0);
    const queueSide = button("Queue 2 players");
    expect(queueSide.getAttribute("aria-pressed")).toBe("false");
    await click(queueSide);
    expect(queueSide.getAttribute("aria-pressed")).toBe("true");
    expect(tags("h4")[0].textContent).toBe("Your queue");
    expect(text()).toContain("To change the order, use your queue on the Draft view.");
    expect(hasButton("Draft Player 1")).toBe(false);
    await click(button("Players"));
    expect(hasButton("Draft Player 1")).toBe(true);
  });

  it("takes a player off the queue and moves to the next one, then to the heading", async () => {
    function Live() {
      const [queue, setQueue] = useState<string[]>(["p:2", "p:3"]);
      return <Harness state={SIDE} queue={queue} onQueueChange={setQueue} />;
    }
    await mount(<Live />);
    await click(button("Queue 2 players"));
    const off = (n: number) => button(`Queued. Press to remove Player ${n} from queue.`);
    await click(off(2));
    expect(active() === off(3)).toBe(true);
    await click(off(3));
    expect(active() === tags("h4")[0]).toBe(true);
    expect(text()).toContain("Your queue is empty. Use the Queue button on a player to line him up.");
    expect(said).toEqual(["Player 2 removed from your queue.", "Player 3 removed from your queue."]);
  });

  it("keeps what is in the bottom tray to 2000 px, centered, for a watcher and for a team", async () => {
    for (const over of [{}, { turn: { kind: "watching" } as const, mySeat: null }]) {
      await render({ state: BOTTOM, stop: "half", ...over });
      const padded = everything().filter((el) => /(^| )pl-\[max/.test(el.getAttribute("class") ?? ""));
      // The header, the line of tools and the list, on the same left edge.
      expect(padded.length).toBeGreaterThanOrEqual(3);
      for (const el of padded) expect(el.getAttribute("class")).toContain("calc((100vw_-_2000px)/2)");
      await unmount();
    }
  });

  it("gives a watcher no switch and neither button", async () => {
    await render({ state: SIDE, turn: { kind: "watching" }, mySeat: null });
    expect(hasButton("Queue 0 players")).toBe(false);
    expect(everything().some((el) => el.hasAttribute("data-tray-actions"))).toBe(false);
  });
});

describe("DraftTray room for the players", () => {
  const supply = (["QB", "RB"] as const).map((position) => ({ position, good: 0, started: 24, owed: 12 }));
  const thinRead = { turn: null, marks: new Map(), supply, atRisk: [], taken: [] } as unknown as DraftTrayProps["read"];
  const withRookies = { entries: [...players(14), rookiePick(1)], rookiePicks: true };
  /** What is before the list in the page: everything up to the first player's button. */
  const before = (name: string) => {
    const names = tags("button").map((el) => accessibleName(el as never));
    return names.indexOf(name) < names.indexOf("Draft Player 1");
  };
  const holder = (name: string) => {
    for (let at = button(name).parentNode; at; at = at.parentNode) {
      if ((at as typeof at & { hasAttribute?: (n: string) => boolean }).hasAttribute?.("hidden")) return "hidden";
    }
    return "shown";
  };

  it.each([["phone", PHONE], ["side", SIDE], ["side 400", look(1100)], ["wide", WIDE]])("keeps the filters, order and supply under one button, and nothing is lost (%s)", async (_name, state) => {
    await render({ state, phoneOpen: true, read: thinRead, ...withRookies });
    const filters = button("Filters");
    const inside = ["WR wide receivers", "Rookie picks", "Order: FF Beacon rankings", "Position supply, 2 running thin"];
    expect(filters.getAttribute("aria-expanded")).toBe("false");
    const panel = fakeDocument.getElementById(filters.getAttribute("aria-controls")!)!;
    for (const name of inside) {
      expect(panel.contains(button(name))).toBe(true);
      expect(holder(name)).toBe("hidden");
    }
    // The switch, the search and the button are one line.
    const line = filters.parentNode as typeof filters;
    expect(line.contains(button("Players"))).toBe(true);
    expect(line.all().some((el) => el.nodeName === "INPUT")).toBe(true);
    await act(async () => filters.focus());
    await click(filters);
    expect(active() === filters).toBe(true);
    expect(filters.getAttribute("aria-expanded")).toBe("true");
    for (const name of inside) expect(holder(name)).toBe("shown");
  });

  it("says on the Filters button how many are on while it is closed", async () => {
    await render({ state: PHONE, phoneOpen: true });
    await click(button("Filters"));
    await click(button("WR wide receivers"));
    await click(button("Filters, 1 on"));
    expect(button("Filters, 1 on").getAttribute("aria-expanded")).toBe("false");
    await unmount();
    const order = { choice: { id: "adp" as const }, onChoose: () => {}, sourceName: "FF Beacon", formats: [], roomFormat: { slug: "f", displayName: "Superflex" }, adpAsOf: null, boardAccess: false, boardName: null, mineSlot: () => null, staffSlot: () => null };
    await render({ state: PHONE, phoneOpen: true, order });
    await click(button("Filters, 1 on"));
    await click(button("WR wide receivers"));
    expect(hasButton("Filters, 2 on")).toBe(true);
  });

  it.each([["side", SIDE], ["wide", WIDE], ["bottom", BOTTOM], ["tablet", look(800)], ["phone", PHONE]])(
    "has Back to the board after the list (%s)",
    async (_name, state) => {
      await render({ state, phoneOpen: true });
      expect(before("Back to the board")).toBe(false);
      await click(button("Back to the board"));
      expect(onBack).toHaveBeenCalled();
    },
  );

  it.each([["bottom", BOTTOM], ["tablet", look(800)]])("has the order and supply on the search line (%s)", async (_name, state) => {
    await render({ state, read: thinRead });
    const line = button("Order: FF Beacon rankings").parentNode!.parentNode as ReturnType<typeof button>;
    expect(line.all().some((el) => el.nodeName === "INPUT")).toBe(true);
    expect(line.contains(button("Position supply, 2 running thin"))).toBe(true);
    // What they open would fill the scroller if the line still stuck.
    expect(line.getAttribute("class")).toContain("[&:has([data-tray-panel]:not([hidden]))]:!static");
  });

  it("has the turn in the header in every state, where it takes no line from the list", async () => {
    for (const state of [PHONE, look(800), BOTTOM, SIDE, look(1100), WIDE]) {
      await render({ state, phoneOpen: true });
      const header = everything().find((el) => el.hasAttribute("data-tray-header"))!;
      expect(header.textContent).toContain(turnText({ kind: "mine" }));
      expect(body().all().some((el) => el.hasAttribute("data-turn-space"))).toBe(false);
      await unmount();
    }
  });

  it("keeps the room a long team name took, so the next turn does not move the list", async () => {
    const watched: { node: Element; run: () => void }[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(private run: () => void) {}
      observe(node: Element) {
        watched.push({ node, run: this.run });
      }
      disconnect() {}
    });
    try {
      await render({ state: SIDE });
      const space = everything().find((el) => el.hasAttribute("data-turn-space"))!;
      const held = watched.filter((one) => one.node === (space as unknown as Element));
      expect(held).toHaveLength(1);
      (space as unknown as Record<string, unknown>).getBoundingClientRect = () => ({ height: 48 });
      held[0].run();
      expect((space.style as unknown as Record<string, string>).minHeight).toBe("48px");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens a tablet's tray to half the screen", async () => {
    await render({ state: look(800) });
    expect((tags("section")[0].style as unknown as Record<string, string>).height).toContain("min(50dvh, 480px");
  });
});

describe("DraftTray with the list scrolled", () => {
  const proto = FakeElement.prototype as unknown as Record<string, unknown>;
  beforeEach(() => {
    // The fake page has no closest().
    proto.closest = function (this: FakeElement, selector: string) {
      for (const at of [...fakeDocument.documentElement.all()].reverse()) {
        if (at.contains(this) && at.matches(selector)) return at;
      }
      return null;
    };
  });
  afterEach(() => {
    delete proto.closest;
  });
  const scroller = () => body() as unknown as { scrollTop: number };

  it.each([["Filters", SIDE], ["Filters", PHONE], ["Order: FF Beacon rankings", BOTTOM], ["Order: FF Beacon rankings", look(800)]])(
    "goes to the top when %s opens, and not when it closes",
    async (name, state) => {
      await render({ state, phoneOpen: true });
      const pressed = button(name);
      await act(async () => pressed.focus());
      scroller().scrollTop = 300;
      await click(pressed);
      expect(pressed.getAttribute("aria-expanded")).toBe("true");
      expect(scroller().scrollTop).toBe(0);
      expect(active() === pressed).toBe(true);
      scroller().scrollTop = 300;
      await click(pressed);
      expect(pressed.getAttribute("aria-expanded")).toBe("false");
      expect(scroller().scrollTop).toBe(300);
      expect(active() === pressed).toBe(true);
    },
  );

  it("stays put for a row that opens inside the order panel", async () => {
    await render();
    await click(button("Order: FF Beacon rankings"));
    const row = tags("button").find((el) => el.textContent.startsWith("My rankings"))!;
    scroller().scrollTop = 120;
    await click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(scroller().scrollTop).toBe(120);
  });

  it("shows the first matches of a search", async () => {
    (fakeWindow as unknown as Record<string, unknown>).getSelection = () => ({ rangeCount: 0 });
    await render({ state: SIDE });
    scroller().scrollTop = 300;
    await type(tags("input")[0], "Player 2");
    expect(scroller().scrollTop).toBe(0);
  });
});

describe("DraftTray on a phone: Escape and the page", () => {
  const escape = async (from: { dispatchEvent(event: FakeEvent): unknown } = active()) => {
    const event = new FakeEvent("keydown", { key: "Escape" });
    await act(async () => void from.dispatchEvent(event));
    return event;
  };

  it("closes on Escape, gives focus to its button and says it once", async () => {
    await render({ state: PHONE, phoneOpen: true });
    await focusOn("Draft Player 1");
    expect((await escape()).defaultPrevented).toBe(true);
    expect(body().hasAttribute("hidden")).toBe(true);
    expect(active() === button("Open draft tray")).toBe(true);
    expect(said).toEqual(["Tray closed."]);
    expect((await escape()).defaultPrevented).toBe(false);
  });

  it("leaves Escape alone anywhere but on a phone", async () => {
    for (const state of [SIDE, BOTTOM, look(800)]) {
      await render({ state });
      expect((await escape(fakeDocument.body)).defaultPrevented).toBe(false);
      expect(body().hasAttribute("hidden")).toBe(false);
      await unmount();
    }
  });

  it("is under a dialog, the NICE PICK panel and a part that used the key", async () => {
    await renderWithCards({ state: PHONE, phoneOpen: true });
    await click(button("Player 4"));
    await escape();
    expect(body().hasAttribute("hidden")).toBe(false);
    await click(button("Close card"));

    const panel = fakeDocument.createElement("div");
    panel.setAttribute("data-over-page", "");
    fakeDocument.body.appendChild(panel);
    await escape(fakeDocument.body);
    fakeDocument.body.removeChild(panel);
    expect(body().hasAttribute("hidden")).toBe(false);

    const used = new FakeEvent("keydown", { key: "Escape", defaultPrevented: true });
    await act(async () => void fakeDocument.body.dispatchEvent(used));
    expect(body().hasAttribute("hidden")).toBe(false);
    await escape(fakeDocument.body);
    expect(body().hasAttribute("hidden")).toBe(true);
  });

  it("closes the open Filters first, and gives focus to their button", async () => {
    await render({ state: PHONE, phoneOpen: true });
    const filters = button("Filters");
    for (const from of ["WR wide receivers", "Filters"]) {
      await click(filters);
      await focusOn(from);
      expect((await escape()).defaultPrevented).toBe(true);
      expect(filters.getAttribute("aria-expanded")).toBe("false");
      expect(active() === filters).toBe(true);
      expect(body().hasAttribute("hidden")).toBe(false);
    }
    expect(said).toEqual([]);
    await escape();
    expect(body().hasAttribute("hidden")).toBe(true);
  });

  it("clears the words in the search box first", async () => {
    await render({ state: PHONE, phoneOpen: true });
    (fakeWindow as unknown as Record<string, unknown>).getSelection = () => ({ rangeCount: 0 });
    const search = tags("input")[0];
    await type(search, "Player 2");
    await escape(search);
    expect((search as unknown as HTMLInputElement).value).toBe("");
    expect(body().hasAttribute("hidden")).toBe(false);
    await escape(search);
    expect(body().hasAttribute("hidden")).toBe(true);
  });

  it("scrolls the page so the whole tray is over the bar, whoever opened it", async () => {
    const win = fakeWindow as unknown as Record<string, unknown>;
    const scrolls: object[] = [];
    Object.assign(win, { innerHeight: 750, scrollBy: (to: object) => scrolls.push(to) });
    (document.documentElement.style as unknown as Record<string, unknown>).getPropertyValue = (name: string) => (name === "--tab-bar-h" ? "59px" : "");
    try {
      await render({ state: PHONE });
      const section = tags("section")[0] as unknown as Record<string, unknown>;
      section.getBoundingClientRect = () => ({ top: 400, bottom: 927 });
      await click(button("Open draft tray"));
      expect(scrolls).toEqual([{ top: 236, behavior: "smooth" }]);
      await click(button("Close draft tray"));
      expect(scrolls).toHaveLength(1);
      // "Go to the draft tray" sets it from outside the tray.
      await act(async () => openPhone(true));
      expect(scrolls).toHaveLength(2);
    } finally {
      delete win.innerHeight;
      delete win.scrollBy;
      delete (document.documentElement.style as unknown as Record<string, unknown>).getPropertyValue;
    }
  });
});
