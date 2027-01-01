import { button, everything, hasButton, player, taken, text } from "../draft/draft-fixtures";
import { FakeEvent, fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { active, click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPageCovered } from "@/lib/dialog-layer";
import { adpPlacesOf } from "@/lib/mock-draft/pick-moment";
import { judgePicks } from "@/lib/mock-draft/pick-value";
import type { PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { PickMoment, type PickMomentProps } from "./pick-moment";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

/** A pool in rank order with the same order by ADP, so a late pick is a steal by both. */
const POOL: PoolEntry[] = Array.from({ length: 200 }, (_, i) => player(i + 1, { position: "WR", adp: i + 1 }));
const byId = new Map(POOL.map((entry) => [entry.entryId, entry]));
const adp = adpPlacesOf(POOL);
/** Sixty picks in rank order, leaving Player 1 for later. */
const BEFORE = Array.from({ length: 60 }, (_, i) => taken(POOL[i + 1]!, i + 1, (i % 12) + 1));
const pickOf = (n: number, seat: number, over: Partial<RoomPick> = {}) =>
  ({ ...taken(POOL[n - 1]!, 61, seat), ...over }) as RoomPick;
const seats = Array.from({ length: 12 }, (_, i) => ({
  seat: i + 1,
  occupant: i < 2 ? "member" : "computer",
  displayName: i < 2 ? `Person ${i + 1}` : null,
  teamName: null,
  autopick: false,
})) as unknown as Seat[];

let update: (next: Partial<PickMomentProps>) => void = () => {};
const onFocusLost = vi.fn();
function Room(first: Partial<PickMomentProps>) {
  const [props, setProps] = useState<Partial<PickMomentProps>>(first);
  update = (next) => setProps((old) => ({ ...old, ...next }));
  const picks = props.picks ?? BEFORE;
  return (
    <>
      <button type="button">In the list</button>
      <PickMoment
        seats={seats}
        teams={12}
        mySeat={1}
        isOwner={false}
        myTurn={false}
        byId={byId}
        judged={judgePicks(picks, adp!)}
        adp={adp}
        enabled
        onFocusLost={onFocusLost}
        {...props}
        picks={picks}
      />
    </>
  );
}
const show = (next: Partial<PickMomentProps>) => act(async () => update(next));
const moment = () => everything().find((el) => el.getAttribute("data-pick-moment"))?.getAttribute("data-pick-moment");
const later = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

describe("PickMoment", () => {
  it("shows the reader's own pick as a strip for four seconds, hidden from screen readers", async () => {
    await mount(<Room />);
    expect(moment()).toBeUndefined();
    await show({ picks: [...BEFORE, pickOf(62, 1)] });
    expect(moment()).toBe("strip");
    expect(text()).toContain("You drafted");
    expect(text()).toContain("Your WR6. Pick 6.01.");
    expect(everything().find((el) => el.getAttribute("data-pick-moment"))!.getAttribute("aria-hidden")).toBe("true");
    await later(4001);
    expect(moment()).toBeUndefined();
  });

  it("says who picked when it was not the reader", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(62, 1, { madeBy: "timer" })] });
    expect(text()).toContain("Time ran out, drafted for you");
  });

  it("grows into a panel for a steal, with facts, no live region, and focus left alone", async () => {
    await mount(<Room />);
    const held = button("In the list");
    await act(async () => held.focus());
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    expect(moment()).toBe("panel");
    const panel = everything().find((el) => el.getAttribute("role") === "group")!;
    expect(["Nice pick", "Robbery"]).toContain(panel.getAttribute("aria-label"));
    expect(panel.textContent).toContain("Ranked 1st. 60 ranked players went before him.");
    expect(everything().some((el) => el.getAttribute("aria-live") || el.getAttribute("role") === "status")).toBe(false);
    expect(active()).toBe(held);
    // What a screen reader finds: the title, his name, the facts and one named button.
    const shownTo = (el: typeof panel): string[] =>
      el.getAttribute("aria-hidden") === "true"
        ? []
        : el.children.length === 0 || el.nodeName === "BUTTON"
          ? [`${el.nodeName} ${el.textContent}`]
          : el.children.flatMap((child) => shownTo(child as typeof panel));
    expect(shownTo(panel).slice(0, 3)).toEqual(["P Robbery", "P Player 1", "LI Ranked 1st. 60 ranked players went before him."]);
    expect(shownTo(panel).filter((line) => line.startsWith("BUTTON"))).toEqual(["BUTTON Close Robbery"]);
    await later(7001);
    expect(moment()).toBeUndefined();
    expect(active()).toBe(held);
  });

  it("closes with its button and with Escape, and gives focus back", async () => {
    await mount(<Room />);
    const held = button("In the list");
    await act(async () => held.focus());
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    await click(button("Close Robbery"));
    expect(moment()).toBeUndefined();
    await unmount();
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    const escape = new FakeEvent("keydown", { key: "Escape" });
    await act(async () => {
      fakeDocument.dispatchEvent(escape);
    });
    expect(hasButton("Close Robbery")).toBe(false);
    // Used up, so the phone tray under the panel stays open.
    expect(escape.defaultPrevented).toBe(true);
  });

  it("closes the strip on Escape before anything under it, and not the stamp", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(62, 1)] });
    expect(moment()).toBe("strip");
    expect(isPageCovered()).toBe(true);
    const escape = new FakeEvent("keydown", { key: "Escape" });
    await act(async () => void fakeDocument.dispatchEvent(escape));
    expect(moment()).toBeUndefined();
    expect(isPageCovered()).toBe(false);
    expect(escape.defaultPrevented).toBe(true);
    await unmount();
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(62, 1)], myTurn: true });
    expect(moment()).toBe("stamp");
    expect(isPageCovered()).toBe(false);
  });

  it("keeps off the header of a tray beside the board, and of one that reaches the band", async () => {
    const strip = () => everything().find((el) => el.getAttribute("data-pick-moment"))!;
    await mount(<Room besideTray="500px" />);
    await show({ picks: [...BEFORE, pickOf(62, 1)] });
    expect((strip().style as Record<string, unknown>).maxWidth).toBe("calc(100% - 500px - 24px)");
    await show({ besideTray: null, atFoot: true });
    expect(strip().getAttribute("class")).toContain("fixed inset-x-0 bottom-[var(--tab-bar-h,0px)]");
    expect(strip().getAttribute("class")).not.toContain("top-full");
  });

  it("gives focus back when Escape is pressed on its button, and leaves it alone elsewhere", async () => {
    await mount(<Room />);
    const held = button("In the list");
    await act(async () => held.focus());
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    await act(async () => button("Close Robbery").focus());
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    expect(moment()).toBeUndefined();
    expect(active()).toBe(held);
  });

  it("hangs under the view links from lg, clear of them and of the queue", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(62, 1)] });
    const look = everything().find((el) => el.getAttribute("data-pick-moment"))!.getAttribute("class");
    expect(look).toContain("--md-links-h");
    expect(look).toContain("lg:left-0");
  });

  it("is out of the way as soon as the reader is on the clock again", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    await show({ myTurn: true });
    expect(moment()).toBeUndefined();
    await unmount();
    // The reader's own strip goes as well.
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(62, 1)] });
    expect(moment()).toBe("strip");
    await show({ myTurn: true });
    expect(moment()).toBeUndefined();
  });

  it.each([
    ["the reader's turn", { myTurn: true }],
    ["an undo", { picks: BEFORE }],
  ])("gives focus back from Close when it goes for %s", async (_why, next) => {
    await mount(<Room />);
    const held = button("In the list");
    await act(async () => held.focus());
    await show({ picks: [...BEFORE, pickOf(1, 1)] });
    await act(async () => button("Close Robbery").focus());
    onFocusLost.mockClear();
    await show(next);
    expect(moment()).toBeUndefined();
    // To the control it came from, or to the view. Never nowhere.
    expect(active() === held || onFocusLost.mock.calls.length === 1).toBe(true);
  });

  it("only stamps the band for a pick that puts the reader straight back on the clock", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 1)], myTurn: true });
    expect(moment()).toBe("stamp");
    const stamp = everything().find((el) => el.getAttribute("data-pick-moment"))!;
    const look = stamp.getAttribute("class")!.split(" ");
    expect(look).not.toContain("top-full");
    // In the free end of the row of pick squares, and small enough to clear the last of them.
    for (const place of ["absolute", "-right-2", "row-start-3", "row-end-4", "!px-1", "!border-2", "!text-[16px]", "sm:!text-[20px]"]) {
      expect(look).toContain(place);
    }
    expect(look.some((one) => /^(sm:)?(top|bottom)-/.test(one))).toBe(false);
    await later(2501);
    expect(moment()).toBeUndefined();
  });

  it("calls a pick a steal only when the reader chose it, and shows the whole name", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 1, { madeBy: "computer" })] });
    expect(moment()).toBe("strip");
    expect(text()).not.toContain("Steal");
    expect(everything().some((el) => (el.getAttribute("class") ?? "").includes("truncate"))).toBe(false);
  });

  it("shows nothing for picks made before, a changed pick, or with the switch off", async () => {
    await mount(<Room picks={[...BEFORE, pickOf(1, 1)]} />);
    expect(moment()).toBeUndefined();
    await show({ picks: [...BEFORE, pickOf(1, 1), { ...pickOf(70, 1), pickNo: 62, seq: 99, changed: true } as RoomPick] });
    expect(moment()).toBeUndefined();
    await show({ enabled: false });
    await show({ picks: [...BEFORE, pickOf(1, 1), { ...pickOf(70, 1), pickNo: 62, seq: 100 } as RoomPick] });
    expect(moment()).toBeUndefined();
  });

  it("shows once for a pick, however often the room draws again", async () => {
    await mount(<Room />);
    const picks = [...BEFORE, pickOf(62, 1)];
    await show({ picks });
    await later(4001);
    await show({ picks: [...picks] });
    expect(moment()).toBeUndefined();
  });

  it("shows another person's steal as a strip, and a computer's not at all", async () => {
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 2)] });
    expect(moment()).toBe("strip");
    expect(text()).toContain("drafted");
    expect(text()).not.toContain("You drafted");
    await unmount();
    await mount(<Room />);
    await show({ picks: [...BEFORE, pickOf(1, 5, { madeBy: "computer" })] });
    expect(moment()).toBeUndefined();
  });
});
