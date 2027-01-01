import { LINEUP, button, hasButton,players, tags, taken, text } from "./draft-fixtures";
import { mount, settle } from "../room/room-test-dom";
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneSheets, type PhoneSheetsProps } from "./phone-sheets";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const POOL = players(4);

const props = (over: Partial<PhoneSheetsProps> = {}): PhoneSheetsProps => ({
  entries: POOL,
  picks: [taken(POOL[0]!, 1, 1)],
  teams: 12,
  lineup: LINEUP,
  rookiePicks: false,
  choice: { id: "values", formatSlug: null },
  mySeat: 1,
  turn: { kind: "mine" },
  pickNo: 2,
  draftingEntryId: null,
  refusal: null,
  askBeforeDraft: true,
  pickWasRead: () => true,
  cpuAutopick: true,
  onDraft: vi.fn(),
  // The first is already drafted, so it is not counted.
  queue: ["p:1", "p:2"],
  onQueueChange: vi.fn(),
  ...over,
});

const buttonNames = () => tags("button").map(accessibleName);

let reseat: (seat: number | null) => void = () => {};

describe("PhoneSheets", () => {
  it("shows nothing to a watcher, with no team, or when finished", async () => {
    for (const over of [{ mySeat: null }, { turn: { kind: "watching" as const } }, { turn: { kind: "finished" as const } }]) {
      await mount(createElement(PhoneSheets, props(over)));
      expect(tags("button")).toHaveLength(0);
      await unmount();
    }
  });

  it("counts the queue and the lineup on two dialog buttons", async () => {
    await mount(createElement(PhoneSheets, props()));
    expect(buttonNames()).toEqual(["Queue (1)", "Lineup (1 of 9)"]);
    expect(button("Queue (1)").getAttribute("aria-haspopup")).toBe("dialog");
  });

  it("opens the queue with its reason line and drafts through the confirm step", async () => {
    const onDraft = vi.fn();
    await mount(createElement(PhoneSheets, props({ onDraft })));
    await click(button("Queue (1)"));
    await settle();
    expect(tags("h2").map((el) => el.textContent)).toEqual(["Your queue"]);
    expect(tags("h3")).toHaveLength(0);
    expect(text()).toContain("Your turn. Draft anyone on this list.");
    await click(button("Draft Player 2"));
    await settle();
    expect(onDraft).not.toHaveBeenCalled();
    expect(text()).toContain("Draft Player 2?");
    await click(button("Draft"));
    await settle();
    expect(onDraft).toHaveBeenCalledWith("p:2");
  });

  it("says an empty queue in words and closes on Escape", async () => {
    await mount(createElement(PhoneSheets, props({ queue: [] })));
    await click(button("Queue (0)"));
    await settle();
    expect(text()).toContain("Your queue is empty.");
    expect(hasButton("Close")).toBe(true);
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    expect(hasButton("Close")).toBe(false);
  });

  it("stays closed after the reader loses a team and takes another", async () => {
    function Holder() {
      const [mySeat, setSeat] = useState<number | null>(1);
      reseat = setSeat;
      return createElement(PhoneSheets, props({ mySeat }));
    }
    await mount(createElement(Holder));
    await click(button("Queue (1)"));
    await settle();
    await act(async () => reseat(null));
    await act(async () => reseat(3));
    await settle();
    expect(hasButton("Close")).toBe(false);
  });

  it("closes only the confirm on Escape and leaves the sheet", async () => {
    await mount(createElement(PhoneSheets, props()));
    await click(button("Queue (1)"));
    await settle();
    await click(button("Draft Player 2"));
    await settle();
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    await settle();
    expect(text()).not.toContain("Draft Player 2?");
    expect(hasButton("Close")).toBe(true);
  });

  it("opens the lineup", async () => {
    await mount(createElement(PhoneSheets, props()));
    await click(button("Lineup (1 of 9)"));
    await settle();
    expect(tags("h2").map((el) => el.textContent)).toEqual(["Your lineup"]);
    expect(tags("h3")).toHaveLength(0);
    expect(text()).toContain("1 of 9 starters filled");
  });
});
