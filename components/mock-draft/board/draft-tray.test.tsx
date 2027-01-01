import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  fire,
  mount,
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
import { DraftTray, nearestStop, type DraftTrayProps, type TrayStop } from "./draft-tray";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line), assertive: () => {} };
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
  onDraft.mockClear();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let update: (patch: Partial<DraftTrayProps>) => void;
const onDraft = vi.fn();
const onBack = vi.fn();

function Harness(props: Partial<DraftTrayProps>) {
  const [patch, setPatch] = useState<Partial<DraftTrayProps>>({});
  const [stop, setStop] = useState<TrayStop | null>(props.stop === undefined ? "half" : props.stop);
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
      onStopChange={setStop}
    />
  );
}

describe("DraftTray review of the reads", () => {
  const marks = new Map([["p:1", "likely"]] as const);
  const read = { turn: null, marks, supply: [], atRisk: [], taken: [] };

  it("draws no rows while it is closed", async () => {
    await render({ stop: null });
    expect(tags("li")).toHaveLength(0);
    await click(button("Open draft tray"));
    expect(tags("li").length).toBeGreaterThan(5);
    await click(button("Close draft tray"));
    expect(tags("li")).toHaveLength(0);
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
    expect(text()).toContain("QB1 in 2026");
    expect(text()).toContain("24.8 PPG");
    expect(text()).toContain("62% beat rate");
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

  it("is always open beside the board on a wide screen, with nothing to open or resize", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("min-width: 1280px"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    (window as unknown as { matchMedia: unknown }).matchMedia = globalThis.matchMedia;
    try {
      await render({ stop: null });
      expect(body().hasAttribute("hidden")).toBe(false);
      expect(hasButton("Draft Player 1")).toBe(true);
      expect(hasButton("Close draft tray")).toBe(false);
      expect(hasButton("Taller draft tray")).toBe(false);
      const style = tags("section")[0].style as unknown as Record<string, string>;
      expect(style.bottom).toBeUndefined();
      expect(style.height).toContain("100dvh");
    } finally {
      delete (window as unknown as { matchMedia?: unknown }).matchMedia;
      vi.unstubAllGlobals();
    }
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
    expect(styleOf().height).toBe("min(40dvh, 400px)");
    await click(button("Taller draft tray"));
    expect(styleOf().height.startsWith("max(min(40dvh, 400px)")).toBe(true);
    expect(section().getAttribute("class")).toContain("overflow-hidden");
    expect(section().getAttribute("class")).toContain("lg:[--md-tray-cap:640px]");
    expect(section().getAttribute("class")).toContain("[@media(max-height:479px)]:!h-auto");
    expect(body().getAttribute("class")).toContain("[@media(max-height:479px)]:!overflow-visible");
  });

  it("draws the clock line only when the reason line does not say it", async () => {
    await render({ turn: { kind: "paused" } });
    expect(text()).toContain("Team 1 is on the clock.");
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
    const list = tags("ul")[0];
    const line = everything().find(
      (el) => el.getAttribute("id") === list.getAttribute("aria-describedby"),
    );
    expect(line?.textContent).toBe("PPG is points per game.");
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
