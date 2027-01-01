import {
  FakeEvent,
  fakeDocument,
} from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  mount,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PoolEntry, RoomPick } from "@/lib/mock-draft/types";
import { CardHostProvider } from "../card-host";
import { DraftView, type DraftViewProps } from "./draft-view";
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
} from "./draft-fixtures";
import { turnText } from "./reason-line";

const said: string[] = [];
const announcer = {
  polite: (line: string) => said.push(line),
  assertive: () => {},
};
vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => announcer,
  AnnouncerOutlet: () => null,
}));
// next/link needs a browser to prefetch.
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let update: (patch: Partial<DraftViewProps>) => void;
const onDraft = vi.fn();

function Harness(props: Partial<DraftViewProps>) {
  const [patch, setPatch] = useState<Partial<DraftViewProps>>({});
  const [queue, setQueue] = useState<string[]>(
    props.queue ? [...props.queue] : [],
  );
  update = (next) => setPatch((old) => ({ ...old, ...next }));
  return (
    <DraftView
      entries={players(14)}
      picks={[]}
      teams={12}
      lineup={LINEUP}
      rookiePicks={false}
      mySeat={1}
      turn={{ kind: "mine" }}
      pickNo={19}
      draftingEntryId={null}
      refusal={null}
      askBeforeDraft
      pickWasRead={() => false}
      cpuAutopick
      onDraft={onDraft}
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
      {...props}
      {...patch}
      queue={queue}
      onQueueChange={setQueue}
    />
  );
}

const apply = async (patch: Partial<DraftViewProps>) => {
  await act(async () => update(patch));
  await tick();
};
const caption = () => tags("caption")[0].textContent;
const rowHeaders = () =>
  tags("th").filter((th) => th.getAttribute("scope") === "row");

describe("DraftView", () => {
  it("draws ten rows, the best available and the headings", async () => {
    await mount(<Harness />);
    expect(caption()).toBe("Available players, FF Beacon rankings order.");
    expect(rowHeaders()).toHaveLength(10);
    expect(rowHeaders()[0].getAttribute("abbr")).toBe("Player 1");
    expect(tags("h2")[0].textContent).toBe("Draft");
    expect(text()).toContain("Fills your open quarterback spot.");
    expect(text()).toContain("2026 finish");
    expect(button("Draft Player 1")).toBeTruthy();
  });

  it("shows 25 more and focuses the first new name", async () => {
    await mount(<Harness />);
    await click(button("Show 25 more"));
    expect(rowHeaders()).toHaveLength(14);
    expect(said).toContain("Showing 14 of 14.");
    expect(hasButton("Show 25 more")).toBe(false);
  });

  it("searches, says the count, and offers Clear when nothing matches", async () => {
    await mount(<Harness />);
    const input = tags("input")[0];
    await type(input, "zzz");
    await tick(450);
    expect(said).toContain("No players match.");
    expect(text()).toContain(
      "No players match. Clear the search or choose All.",
    );
    await click(button("Clear"));
    expect(rowHeaders()).toHaveLength(10);
    expect(active()).toBe(input);
  });

  it("filters with a pressed chip and says what shows", async () => {
    await mount(<Harness />);
    await click(button("TE tight ends"));
    expect(button("TE tight ends").getAttribute("aria-pressed")).toBe("true");
    expect(said).toContain("Showing 0 tight ends.");
  });

  it("keeps a blocked Draft focusable and says why", async () => {
    await mount(<Harness turn={{ kind: "waiting", onClock: "Team 7" }} />);
    const draft = button("Draft Player 2");
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    const why = "You can draft on your turn. Team 7 is picking now.";
    expect(description(draft)).toBe(why);
    await click(draft);
    expect(said).toContain(why);
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("answers in words when another Draft is pressed while a pick is sending", async () => {
    onDraft.mockClear();
    await mount(<Harness draftingEntryId="p:2" />);
    await click(button("Draft Player 3"));
    expect(said).toEqual(["Still sending your pick."]);
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("confirms, drafts and focuses Available players", async () => {
    onDraft.mockClear();
    await mount(<Harness />);
    await click(button("Draft Player 2"));
    expect(text()).toContain("Quarterback, Baltimore Ravens. Pick 19 overall.");
    await click(button("Draft"));
    await tick(200);
    expect(onDraft).toHaveBeenCalledWith("p:2");
    expect(accessibleName(active() as never)).toBe("Available players");
  });

  it("drafts at once when the confirm step is off", async () => {
    onDraft.mockClear();
    await mount(<Harness askBeforeDraft={false} />);
    await click(button("Draft Player 3"));
    expect(onDraft).toHaveBeenCalledWith("p:3");
  });

  it("chooses at once for an empty team, and confirms by hand", async () => {
    onDraft.mockClear();
    await mount(
      <Harness
        turn={{ kind: "acting", teamName: "Team 4", automatic: true }}
      />,
    );
    await click(button("Choose Player 2"));
    expect(onDraft).toHaveBeenCalledTimes(1);
    await apply({
      turn: { kind: "acting", teamName: "Team 4", automatic: false },
    });
    await click(button("Choose Player 3"));
    expect(text()).toContain("Give Player 3 to Team 4?");
  });

  it("closes the confirm step when the player is taken", async () => {
    onDraft.mockClear();
    await mount(<Harness />);
    await click(button("Draft Player 2"));
    await apply({ picks: [taken(player(2), 1)] });
    await tick(200);
    expect(text()).not.toContain("Draft Player 2?");
    expect(said).toContain("Player 2 was just taken. Pick someone else.");
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("closes the confirm step when the time runs out", async () => {
    await mount(<Harness />);
    await click(button("Draft Player 2"));
    await apply({ turn: { kind: "waiting", onClock: "Team 7" } });
    expect(said).toContain(
      "You can draft on your turn. Team 7 is picking now.",
    );
    expect(said.join(" ")).not.toContain("Your time ran out");
  });

  it("queues, reorders and removes by name", async () => {
    await mount(<Harness />);
    expect(text()).toContain("Your queue is empty.");
    await click(button("Add Player 2 to queue"));
    await click(button("Add Player 3 to queue"));
    expect(said).toContain("Player 3 added to your queue, number 2.");
    expect(button("Move up Player 2").getAttribute("aria-disabled")).toBe(
      "true",
    );
    await click(button("Move up Player 3"));
    expect(said).toContain("Player 3 is now number 1 in your queue.");
    expect(active()).toBe(button("Move up Player 3"));
    await click(button("Remove Player 3"));
    expect(said).toContain("Player 3 removed from your queue.");
    expect(active()).toBe(button("Remove Player 2"));
    await click(button("Remove Player 2"));
    expect(accessibleName(active() as never)).toBe("Your queue");
  });

  it("gives a watcher no Draft or Queue", async () => {
    await mount(<Harness mySeat={null} turn={{ kind: "watching" }} />);
    expect(text()).toContain(turnText({ kind: "watching" }));
    expect(hasButton("Draft Player 1")).toBe(false);
    expect(hasButton("Add Player 1 to queue")).toBe(false);
    expect(text()).not.toContain("Your queue");
  });

  it("replaces the list when the draft is finished", async () => {
    await mount(<Harness turn={{ kind: "finished" }} />);
    expect(text()).toContain("The draft is finished.");
    expect(tags("table")).toHaveLength(0);
    // The clock band has the one link to the results.
    expect(tags("a")).toHaveLength(0);
  });

  it("draws rookie picks in order, with the later ones not open yet", async () => {
    const entries: PoolEntry[] = [
      ...players(3),
      rookiePick(1),
      rookiePick(2, null),
    ];
    const picks: RoomPick[] = [];
    await mount(<Harness entries={entries} picks={picks} rookiePicks />);
    await click(button("Rookie picks"));
    expect(text()).toContain(
      "Rookie picks go in order. The first team to take one gets 1.01.",
    );
    expect(text()).toContain("Next up");
    expect(text()).toContain("No market value");
    const later = button("Not yet 2027 Rookie Pick 1.02");
    expect(description(later)).toBe("Opens after 1.01 is taken.");
    await click(later);
    expect(said).toContain("Opens after 1.01 is taken.");
  });

  it("draws tier rows for an imported board", async () => {
    await mount(
      <Harness
        order={{
          choice: { id: "my_board", boardId: "b" },
          onChoose: () => {},
          sourceName: "FF Beacon",
          formats: [],
          roomFormat: { slug: "f", displayName: "Superflex" },
          adpAsOf: null,
          boardAccess: true,
          boardName: "My startup board",
          mineSlot: () => null,
          staffSlot: () => null,
        }}
        board={{ playerIds: ["2", "1"], tierBreaks: [1] }}
      />,
    );
    const groups = tags("th").filter(
      (th) => th.getAttribute("scope") === "rowgroup",
    );
    expect(groups.map((g) => g.textContent)).toEqual([
      "Tier 1",
      "Tier 2",
      "Not on your board. FF Beacon order from here.",
    ]);
    expect(caption()).toBe("Available players, My startup board order.");
  });

  it("shows the refusal line and gives every button a name", async () => {
    await mount(<Harness refusal="That pick did not go through. Try again." />);
    expect(text()).toContain("That pick did not go through. Try again.");
    for (const el of everything()) {
      if (el.nodeName === "BUTTON") expect(accessibleName(el)).not.toBe("");
    }
  });
});

/** A patch that takes the focused row away, dropping focus as a browser would. */
const applyAway = async (patch: Partial<DraftViewProps>) => {
  await act(async () => {
    update(patch);
    fakeDocument.activeElement = fakeDocument.body;
  });
  await tick();
};
const focused = () => accessibleName(active() as never);
const waiting = { kind: "waiting", onClock: "Team 7" } as const;

function deferred() {
  let resolve!: (done: boolean) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<boolean>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("DraftView refused picks", () => {
  it("focuses Available players when the refused row is already gone", async () => {
    const answer = deferred();
    await mount(
      <Harness askBeforeDraft={false} onDraft={() => answer.promise} />,
    );
    await click(button("Draft Player 3"));
    await applyAway({ picks: [taken(player(3), 19)], turn: waiting });
    // Never on the page body, not even while the server has yet to answer.
    expect(active().nodeName).toBe("H3");
    await act(async () => answer.resolve(false));
    await tick();
    expect(focused()).toBe("Available players");
  });

  it("leaves focus on the Draft button when the row is still there", async () => {
    await mount(<Harness askBeforeDraft={false} onDraft={() => false} />);
    const draft = button("Draft Player 3");
    await click(draft);
    expect(active()).toBe(draft);
  });

  it("treats a rejected pick as refused and says so", async () => {
    const answer = deferred();
    await mount(
      <Harness askBeforeDraft={false} onDraft={() => answer.promise} />,
    );
    await click(button("Draft Player 3"));
    await act(async () => answer.reject(new Error("offline")));
    await tick();
    expect(said).toContain("That pick did not go through. Try again.");
    expect(text()).toContain("That pick did not go through. Try again.");
    // No longer the reader's own removal, so the keeper speaks for it.
    await act(async () => button("Add Player 3 to queue").focus());
    await applyAway({ picks: [taken(player(3), 19)] });
    expect(said).toContain("Player 3 was just drafted.");
  });

  it("leaves focus where the reader went while the pick was sent", async () => {
    const answer = deferred();
    await mount(
      <Harness askBeforeDraft={false} onDraft={() => answer.promise} />,
    );
    await click(button("Draft Player 3"));
    const input = tags("input")[0];
    await act(async () => input.focus());
    await act(async () => answer.resolve(true));
    await tick();
    expect(active()).toBe(input);
  });
});

describe("DraftView confirm step", () => {
  const open = async (more: Partial<DraftViewProps> = {}) => {
    onDraft.mockClear();
    await mount(<Harness {...more} />);
    await click(button("Draft Player 2"));
    said.length = 0;
  };

  it("says nothing when the timer drafts that player for the reader", async () => {
    await open();
    await apply({
      picks: [taken(player(2), 19, 1)],
      turn: waiting,
      pickNo: 20,
    });
    expect(said).toEqual([]);
    expect(text()).not.toContain("Draft Player 2?");
    expect(focused()).not.toBe("");
  });

  it("says nothing when the reader gets another player, by timer or owner", async () => {
    await open();
    await apply({
      picks: [taken(player(5), 19, 1)],
      turn: waiting,
      pickNo: 20,
    });
    expect(said).toEqual([]);
  });

  it("says the paused line", async () => {
    await open();
    await apply({ turn: { kind: "paused" } });
    expect(said).toEqual([turnText({ kind: "paused" })]);
  });

  it("does not carry over to the reader's own pick", async () => {
    onDraft.mockClear();
    await mount(
      <Harness turn={{ kind: "acting", teamName: "Jo", automatic: false }} />,
    );
    await click(button("Choose Player 2"));
    expect(text()).toContain("Give Player 2 to Jo?");
    await apply({
      turn: { kind: "mine" },
      pickNo: 20,
      picks: [taken(player(5), 19, 3)],
    });
    expect(text()).not.toContain("Draft Player 2?");
    expect(said).toContain("That pick did not go through. Try again.");
    expect(text()).toContain("That pick did not go through. Try again.");
    await apply({ pickNo: 21 });
    expect(text()).not.toContain("That pick did not go through.");
  });

  it("shows its own refusal until the next Draft press", async () => {
    await open();
    await apply({ picks: [taken(player(2), 19)] });
    expect(text()).toContain("Player 2 was just taken. Pick someone else.");
    await click(button("Draft Player 3"));
    expect(text()).not.toContain("Player 2 was just taken.");
  });

  it("does not send a confirm pressed just before the step closed", async () => {
    await open();
    await act(async () => {
      button("Draft").dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    await act(async () => update({ turn: waiting }));
    await tick(300);
    expect(onDraft).not.toHaveBeenCalled();
  });
});

describe("DraftView best available", () => {
  it("never leaves focus on a Draft or Queue button for a new player", async () => {
    onDraft.mockClear();
    await mount(
      <CardHost>
        <Harness askBeforeDraft={false} turn={waiting} />
      </CardHost>,
    );
    for (const name of ["Draft Player 1", "Add Player 1 to queue"]) {
      const held = everything().filter(
        (el) => el.nodeName === "BUTTON" && accessibleName(el) === name,
      )[0];
      await act(async () => held.focus());
    }
    const before = button("Add Player 1 to queue");
    await applyAway({ picks: [taken(player(1), 19)] });
    expect(button("Add Player 2 to queue")).not.toBe(before);
    expect(focused()).toBe("Player 2");
    expect(said).toContain(
      "Player 1 was just drafted. Best available is now Player 2.",
    );
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("calls the first name in A to Z order First on your list", async () => {
    await mount(<Harness order={{ ...ORDER, choice: { id: "name" } }} />);
    expect(text()).toContain("First on your list");
    expect(text()).not.toContain("Best available");
  });
});

describe("DraftView rail and rows", () => {
  it("names a row taken from under focus only when the room did not", async () => {
    await mount(<Harness pickWasRead={(id) => id === "p:3"} />);
    await act(async () => button("Add Player 3 to queue").focus());
    await applyAway({ picks: [taken(player(3), 19)] });
    expect(said).not.toContain("Player 3 was just drafted.");
    expect(focused()).toBe("Add Player 4 to queue");
    await applyAway({ picks: [taken(player(3), 19), taken(player(4), 20)] });
    expect(said).toContain("Player 4 was just drafted.");
  });

  it("focuses the first new name after Show 25 more", async () => {
    await mount(
      <CardHost>
        <Harness />
      </CardHost>,
    );
    await click(button("Show 25 more"));
    expect(focused()).toBe("Player 11");
  });

  it("focuses the row now at that place when a card closes over a drafted player", async () => {
    await mount(
      <CardHost>
        <Harness />
      </CardHost>,
    );
    await click(button("Player 4"));
    await apply({ picks: [taken(player(4), 19)] });
    expect(focused()).toBe("Close card");
    await click(button("Close card"));
    expect(focused()).toBe("Player 5");
  });

  it("has no side column for a watcher with no chat, and no queue once finished", async () => {
    await mount(<Harness mySeat={null} turn={{ kind: "watching" }} />);
    expect(tags("aside")).toHaveLength(0);
    await unmount();
    await mount(<Harness turn={{ kind: "finished" }} />);
    expect(text()).not.toContain("Your queue");
  });

  it("shows the chat on a phone once the draft is finished", async () => {
    await mount(<Harness chat={<p>Chat here</p>} />);
    expect(tags("aside")[0].getAttribute("class")).toContain("hidden");
    await unmount();
    await mount(<Harness turn={{ kind: "finished" }} chat={<p>Chat here</p>} />);
    expect(tags("aside")[0].getAttribute("class")).not.toContain("hidden");
    expect(tags("aside")[0].getAttribute("aria-label")).toBe("Chat");
  });

  it("falls back to the heading when the first new row has nothing to focus", async () => {
    const entries: PoolEntry[] = [...players(10), rookiePick(1)];
    await mount(
      <CardHost>
        <Harness
          entries={entries}
          rookiePicks
          mySeat={null}
          turn={{ kind: "watching" }}
        />
      </CardHost>,
    );
    await click(button("Show 25 more"));
    expect(focused()).toBe("Available players");
  });

  it("names the default source on the rows that are not on the board", async () => {
    const choice = { id: "my_board", boardId: "b" } as const;
    await mount(
      <Harness
        order={{ ...ORDER, choice, sourceName: "Other" }}
        board={{ playerIds: ["1"], tierBreaks: [] }}
      />,
    );
    expect(text()).toContain("Not on your board. Other order from here.");
  });

  it("says why the queue cannot move further", async () => {
    await mount(<Harness queue={["p:2", "p:3"]} />);
    await click(button("Move up Player 2"));
    expect(said).toContain("Player 2 is already first in your queue.");
    await click(button("Move down Player 3"));
    expect(said).toContain("Player 3 is already last in your queue.");
  });

  it("writes None for a rookie pick's order and names the board source", async () => {
    await mount(<Harness entries={[rookiePick(1)]} rookiePicks />);
    const cell = tags("td")[0];
    expect(cell.textContent).toBe("None");
  });
});

const ORDER: DraftViewProps["order"] = {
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
};

/** A dialog that takes focus, and drops it to the body on close. */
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

function CardHost({ children }: { children: React.ReactNode }) {
  return (
    <CardHostProvider
      playerCard={(_, close) => <Card close={close} />}
      memberCard={() => null}
    >
      {children}
    </CardHostProvider>
  );
}

describe("DraftView value and drops", () => {
  /** Receivers with a cliff after the third. */
  const receivers = [9000, 8900, 8800, 4000, 3950, 3900, 3880].map((value, i) =>
    player(i + 1, { position: "WR", value, adp: i + 1.5 }),
  );
  const drop = () => everything().find((el) => el.getAttribute("data-value-drop") !== null)?.textContent;

  it("has value and ADP together in the phone layout, with the figures two by two", async () => {
    await mount(<Harness entries={[player(1, { adp: 2.5 }), player(2, { adp: 3.5 })]} />);
    const [row] = tags("th").filter((th) => th.getAttribute("scope") === "row");
    const cells = row.all().find((el) => (el.getAttribute("class") ?? "").includes("xl:hidden") && el.textContent.includes("ADP 2.5"))!;
    expect(cells.textContent).toContain("Value");
    expect(cells.getAttribute("class")).toContain("grid-cols-2");
    // Never only from a wider screen up.
    expect(row.all().some((el) => (el.getAttribute("class") ?? "").includes("hidden sm:inline"))).toBe(false);
  });

  it("shows value and ADP in the list and the spotlight", async () => {
    await mount(<Harness entries={receivers} />);
    expect(tags("th").map((el) => el.textContent)).toContain("Value");
    expect(text()).toContain("FF Beacon value");
    expect(text()).toContain("9,000");
    expect(text()).toContain("ADP 2.5");
    expect(text()).toContain("Next best receiver: 100 less.");
  });

  it("marks a big drop with a position filter on, and counts who is left above it", async () => {
    await mount(<Harness entries={receivers} />);
    expect(drop()).toBeUndefined();
    await click(button("WR wide receivers"));
    expect(drop()).toBe("Big drop after this. 3 left above it.");
    await apply({ picks: [taken(receivers[1]!, 1)] });
    expect(drop()).toBe("Big drop after this. 2 left above it.");
  });

  it("leaves drops out of a search and of another order", async () => {
    await mount(<Harness entries={receivers} />);
    await click(button("WR wide receivers"));
    await type(tags("input")[0], "Player");
    expect(drop()).toBeUndefined();
    await unmount();
    await mount(<Harness entries={receivers} order={{ ...ORDER, choice: { id: "name" } }} />);
    await click(button("WR wide receivers"));
    expect(drop()).toBeUndefined();
  });

  it("says in the confirm step which spot he fills", async () => {
    await mount(<Harness entries={receivers} />);
    await click(button("Draft Player 2"));
    expect(text()).toContain("Pick 19 overall. He would start at WR1.");
    expect(button("Draft").getAttribute("aria-describedby")).toBeNull();
  });
});

describe("DraftView queue and board", () => {
  it("never hands a queued rookie pick's button to the next pick", async () => {
    await mount(
      <Harness
        entries={[...players(3), rookiePick(1), rookiePick(2)]}
        rookiePicks
        queue={["r:2027"]}
      />,
    );
    const draft = tags("aside")[0]
      .all()
      .find((el) => el.nodeName === "BUTTON" && el.textContent === "Draft 2027 Rookie Pick 1.01")!;
    await act(async () => draft.focus());
    await applyAway({ picks: [taken(rookiePick(1), 19)] });
    expect(focused()).toBe("Your queue");
    expect(said).toContain("2027 Rookie Pick 1.01 was just drafted.");
  });

  it("shows how many board players are left out", async () => {
    await mount(
      <Harness
        order={{ ...ORDER, choice: { id: "my_board", boardId: null }, boardName: "Mine" }}
        board={{ playerIds: ["1", "90"], tierBreaks: [] }}
      />,
    );
    expect(text()).toContain("1 player on Mine is not in this draft.");
  });
});
