import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { byRole, click, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickLineText, type SpokenLine } from "@/lib/mock-draft/announce-lines";
import { DEFAULT_ANNOUNCE_SETTINGS } from "@/lib/mock-draft/announce-settings";
import { AnnounceSettingsDialog } from "./announce-settings-dialog";
import { ReadTheRoom } from "./read-the-room";
import {
  AnnouncerOutlet,
  RoomAnnouncerProvider,
  useRoomAnnouncer,
  type RoomAnnouncer,
} from "./room-announcer";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let announcer: RoomAnnouncer;
let setOutlets: (n: number) => void;

function Harness() {
  announcer = useRoomAnnouncer();
  const [extra, setExtra] = useState(0);
  setOutlets = setExtra;
  return createElement(
    "div",
    null,
    Array.from({ length: extra }, (_, i) => createElement(AnnouncerOutlet, { key: i })),
  );
}

const start = (child: ReactElement = createElement(Harness)) =>
  mount(createElement(RoomAnnouncerProvider, null, child));

/** Each outlet's four nodes, the room's own first. */
function regions(channel: "polite" | "assertive") {
  return fakeDocument.body.all().filter((el) => el.getAttribute("aria-live") === channel);
}
const heard = (channel: "polite" | "assertive" = "polite") =>
  regions(channel)
    .map((el) => el.textContent)
    .filter(Boolean);

const say = async (lines: SpokenLine[]) => {
  await act(async () => announcer.say(lines));
};

function pick(pickNo: number): SpokenLine {
  const spoken = { pickNo, who: "Team 2", what: `Player ${pickNo}, running back`, count: 1, nextUp: false };
  return { channel: "polite", kind: "pick", text: pickLineText(spoken), pick: spoken };
}
const line = (text: string, kind: SpokenLine["kind"] = "notice"): SpokenLine => ({
  channel: "polite",
  kind,
  text,
});

const urgent = (text: string): SpokenLine => ({ channel: "assertive", kind: "notice", text });
const turn = (text: string): SpokenLine => ({ ...urgent(text), kind: "turn" });

/** Lets the queue run dry, noting every new thing a region says. */
async function drain(channel: "polite" | "assertive" = "polite") {
  const seen: string[] = [];
  let last = "";
  for (let i = 0; i < 600; i += 1) {
    const now = heard(channel).join("|");
    if (now && now !== last) seen.push(now);
    last = now;
    await tick(100);
  }
  return seen;
}

describe("room announcer", () => {
  it("draws atomic regions and waits for a new outlet to warm up", async () => {
    await start();
    expect(regions("polite")).toHaveLength(2);
    expect(regions("assertive")).toHaveLength(2);
    expect(regions("polite").every((el) => el.getAttribute("aria-atomic") === "true")).toBe(true);
    await act(async () => announcer.polite("Hello."));
    expect(heard()).toEqual([]);
    await tick(150);
    expect(heard()).toEqual(["Hello."]);
  });

  it("speaks one message at a time, paced by the length of the last", async () => {
    await start();
    await tick(200);
    await act(async () => {
      announcer.polite("First.");
      announcer.polite("Second.");
    });
    expect(heard()).toEqual(["First."]);
    await tick(700 + 60 * 6 - 1);
    expect(heard()).toEqual(["First."]);
    await tick(1);
    expect(heard()).toEqual(["Second."]);
  });

  it("says the same words again in the other node", async () => {
    await start();
    await tick(200);
    await act(async () => announcer.polite("Saved."));
    const first = regions("polite").findIndex((el) => el.textContent === "Saved.");
    await tick(2000);
    await act(async () => announcer.polite("Saved."));
    expect(regions("polite").findIndex((el) => el.textContent === "Saved.")).not.toBe(first);
  });

  it("sums up pick lines when more than two wait, and never clears chat", async () => {
    await start();
    await tick(200);
    await say([line("Busy.")]);
    await say([pick(20), line("Jo: nice pick", "chat"), pick(21)]);
    await say([pick(22), pick(23)]);
    expect(await drain()).toEqual([
      "Busy.",
      "4 picks made. Latest, pick 23, Team 2: Player 23, running back.",
      "Jo: nice pick",
    ]);
  });

  it("puts notices ahead of picks, and picks ahead of chat", async () => {
    await start();
    await tick(200);
    await say([line("Busy."), line("Jo: one", "chat"), line("Jo: two", "chat"), pick(1)]);
    await say([line("Finished.", "news"), line("Saved.")]);
    expect(await drain()).toEqual(["Busy.", "Saved.", pick(1).text, "Finished.", "Jo: one", "Jo: two"]);
  });

  it("still lets a chat line through a run of picks", async () => {
    await start();
    await tick(200);
    await say([pick(1), line("Jo: hello", "chat")]);
    const seen: string[] = [];
    for (let i = 2; i < 20; i += 1) {
      await say([pick(i)]);
      for (let part = 0; part < 5; part += 1) {
        await tick(500);
        seen.push(...heard());
      }
    }
    expect(seen).toContain("Jo: hello");
  });

  it("drops waiting lines of a kind the reader turned off", async () => {
    await start();
    await tick(200);
    await say([line("Busy."), pick(1), line("Jo: one", "chat"), line("Jo: two", "chat")]);
    await act(async () => announcer.drop(["chat"]));
    expect(await drain()).toEqual(["Busy.", pick(1).text]);
  });

  it("sums up a burst of 16 picks, and a turn message clears it", async () => {
    await start();
    await tick(200);
    const burst = Array.from({ length: 16 }, (_, i) => pick(i + 2));
    await say([pick(1)]);
    await say(burst);
    await tick(5000);
    expect(heard()).toEqual(["16 picks made. Latest, pick 17, Team 2: Player 17, running back."]);
    await tick(10000);
    await say([pick(18)]);
    await say(burst);
    await say([turn("You are on the clock.")]);
    expect(heard("assertive")).toEqual(["You are on the clock."]);
    expect(await drain()).toEqual([pick(18).text]);
  });

  it("replaces a waiting turn message and clock warning with the newer turn", async () => {
    await start();
    await tick(200);
    await say([turn("Team 2 is on the clock.")]);
    await say([turn("Team 3 is on the clock."), { ...turn("10 seconds left."), kind: "clock" }]);
    await say([urgent("Time ran out."), turn("Team 4 is on the clock.")]);
    expect(await drain("assertive")).toEqual([
      "Team 2 is on the clock.",
      "Time ran out.",
      "Team 4 is on the clock.",
    ]);
  });

  it("lets a line that says nothing take out what is out of date", async () => {
    await start();
    await tick(200);
    await say([urgent("Busy."), { ...turn("10 seconds left."), kind: "clock" }]);
    await say([{ ...line("", "clear"), clears: ["clock"] }]);
    expect(await drain("assertive")).toEqual(["Busy."]);
  });

  it("holds polite lines until an urgent one has been heard", async () => {
    await start();
    await tick(200);
    const text = "You are on the clock.";
    await say([line("Round 3 begins."), turn(text)]);
    expect(heard("assertive")).toEqual([text]);
    expect(heard()).toEqual([]);
    await tick(700 + 60 * text.length - 1);
    expect(heard()).toEqual([]);
    await tick(1);
    expect(heard()).toEqual(["Round 3 begins."]);
  });

  it("says a line again when its dialog closes in the same update", async () => {
    await start();
    await tick(200);
    await act(async () => setOutlets(1));
    await tick(200);
    await act(async () => {
      announcer.assertive("Time ran out. X was drafted for you.");
      setOutlets(0);
    });
    await tick(200);
    expect(heard("assertive")).toEqual(["Time ran out. X was drafted for you."]);
  });

  it("does not say an outdated turn again when its dialog closes", async () => {
    await start();
    await tick(200);
    await act(async () => setOutlets(1));
    await tick(200);
    await say([turn("You are on the clock.")]);
    await act(async () => {
      announcer.say([{ ...line("", "clear"), clears: ["turn"] }]);
      setOutlets(0);
    });
    await tick(5000);
    expect(heard("assertive")).toEqual([]);
  });

  it("leaves two waiting pick lines alone", async () => {
    await start();
    await tick(200);
    await say([line("Busy."), pick(1), pick(2)]);
    expect(await drain()).toEqual(["Busy.", pick(1).text, pick(2).text]);
  });

  it("clears waiting pick lines for a turn message and keeps the rest", async () => {
    await start();
    await tick(200);
    await say([line("Busy."), pick(1), line("Jo: hi", "chat"), line("You pick next.", "next")]);
    await say([{ channel: "assertive", kind: "turn", text: "You are on the clock." }]);
    expect(heard("assertive")).toEqual(["You are on the clock."]);
    expect(await drain()).toEqual(["Busy.", "Jo: hi"]);
  });

  it("says a line with a key only once", async () => {
    await start();
    await tick(200);
    const done = { ...line("Finished."), once: "finished" };
    await say([done, done]);
    expect(await drain()).toEqual(["Finished."]);
  });

  it("speaks only in the newest outlet, and moves on when it goes", async () => {
    await start();
    await tick(200);
    await act(async () => setOutlets(1));
    await tick(200);
    await act(async () => {
      announcer.polite("In the dialog.");
      announcer.polite("After it.");
    });
    const inDialog = regions("polite").findIndex((el) => el.textContent === "In the dialog.");
    expect(inDialog).toBeGreaterThanOrEqual(2);
    expect(heard()).toHaveLength(1);
    await tick(1001);
    await act(async () => setOutlets(0));
    await tick(3000);
    // The waiting line reaches the room's outlet; the spoken one is not sent again.
    expect(heard()).toEqual(["After it."]);
  });

  it("puts a line the reader asked for ahead of the queue at once", async () => {
    await start();
    await tick(200);
    await say([line("First."), line("Waiting.")]);
    await act(async () => announcer.now("The room."));
    expect(heard()).toEqual(["The room."]);
  });
});

describe("Read the room", () => {
  const room = (shortcut: boolean) =>
    start(createElement(ReadTheRoom, { build: () => "You are on the clock.", shortcut }));
  const press = async (target: unknown = fakeDocument.body, repeat = false) => {
    await act(async () => {
      (target as typeof fakeDocument.body).dispatchEvent(
        new FakeEvent("keydown", { key: "R", shiftKey: true, repeat }),
      );
    });
  };

  it("ignores a held key, and works from a radio or checkbox", async () => {
    await room(true);
    await tick(200);
    await press(undefined, true);
    expect(heard()).toEqual([]);
    const box = fakeDocument.createElement("input");
    Object.assign(box, { type: "checkbox" });
    fakeDocument.body.appendChild(box);
    await press(box);
    expect(heard()).toEqual(["You are on the clock."]);
    fakeDocument.body.removeChild(box);
  });


  it("reads on Shift and R, but not from a text field", async () => {
    await room(true);
    await tick(200);
    const input = fakeDocument.createElement("input");
    fakeDocument.body.appendChild(input);
    await press(input);
    expect(heard()).toEqual([]);
    await press();
    expect(heard()).toEqual(["You are on the clock."]);
    fakeDocument.body.removeChild(input);
  });

  it("gives the button its shortcut, with one hint that is never hidden from a screen reader", async () => {
    await room(true);
    const pressed = byRole("button", "Read the room");
    expect(pressed.getAttribute("aria-keyshortcuts")).toBe("Shift+R");
    const hints = (fakeDocument.body as unknown as FakeElement).all().filter((el) => el.textContent === "or press Shift and R");
    expect(hints).toHaveLength(1);
    expect(hints[0].hasAttribute("aria-hidden")).toBe(false);
    expect(hints[0].getAttribute("class")).not.toMatch(/(^|[\s:!])hidden(\s|$)/);
    await unmount();
    await room(false);
    expect(byRole("button", "Read the room").hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("keeps the button and drops the hint when the shortcut is off", async () => {
    await room(false);
    await tick(200);
    await press();
    expect(heard()).toEqual([]);
    expect(fakeDocument.body.textContent).not.toContain("Shift and R");
    await click(byRole("button", "Read the room"));
    expect(heard()).toEqual(["You are on the clock."]);
  });
});

describe("Your room settings", () => {
  it("says so when the save fails or the connection drops", async () => {
    Object.assign(window, { setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame: clearTimeout });
    await start(
      createElement(AnnounceSettingsDialog, {
        open: true,
        onClose: () => {},
        settings: DEFAULT_ANNOUNCE_SETTINGS,
        onChange: () => Promise.reject(new Error("offline")),
      }),
    );
    await tick(300);
    await click(fakeDocument.body.all().filter((el) => el.nodeName === "INPUT")[2]);
    await tick(200);
    expect(heard()).toEqual(["That did not work. Nothing changed."]);
  });

  it("saves on change and says so inside the dialog", async () => {
    const onChange = vi.fn();
    Object.assign(window, { setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame: clearTimeout });
    await start(
      createElement(AnnounceSettingsDialog, {
        open: true,
        onClose: () => {},
        settings: DEFAULT_ANNOUNCE_SETTINGS,
        onChange,
      }),
    );
    await tick(300);
    const inputs = fakeDocument.body.all().filter((el) => el.nodeName === "INPUT");
    // Three, two, three and two radios, then the two checkboxes.
    expect(inputs).toHaveLength(12);
    await click(inputs[2]);
    await tick(200);
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_ANNOUNCE_SETTINGS, picks: "off" });
    expect(heard()).toEqual(["Saved."]);
    expect(regions("polite").findIndex((el) => el.textContent === "Saved.")).toBeGreaterThanOrEqual(2);
  });
});

describe("old lines (MD-T091)", () => {
  it("takes a line off the page once there has been time to hear it", async () => {
    await start();
    await tick(200);
    await act(async () => announcer.polite("3 is the most for this spot"));
    expect(heard()).toEqual(["3 is the most for this spot"]);
    await tick(15_000);
    expect(heard()).toEqual([]);
  });
});
