import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { TRAY_NOT_SAVED, forgetTrayLayout, useTrayLayout, useTrayState, type TrayLayoutChoice } from "./use-tray-layout";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/app/mock-draft/actions", () => ({ saveTrayLayoutAction: save }));
const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));

let now: TrayLayoutChoice;
function Probe({ member = "a" }: { member?: string }) {
  now = useTrayLayout({ dock: "side", wide: false }, member);
  return null;
}
/** Answers each save in turn. */
let answers: ((ok: boolean) => void)[];
const answer = (ok: boolean) => act(async () => answers.shift()!(ok));
const change = (next: Parameters<TrayLayoutChoice["change"]>[0]) => act(async () => void now.change(next));

beforeEach(async () => {
  vi.useFakeTimers();
  forgetTrayLayout();
  said.length = 0;
  answers = [];
  save.mockReset().mockImplementation(() => new Promise((resolve) => answers.push((ok) => resolve({ ok }))));
  await mount(<Probe />);
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("is on screen before it is saved, and sends only what changed", async () => {
  await change({ wide: true });
  expect(now.layout).toEqual({ dock: "side", wide: true });
  expect(save).toHaveBeenCalledWith({ wide: true });
  await answer(true);
  expect(now.problem).toBeNull();
  expect(said).toEqual([]);
});

it("sends one save at a time, and then only the newest choice", async () => {
  await change({ wide: true });
  await change({ dock: "bottom" });
  await change({ dock: "side" });
  await change({ wide: false });
  expect(save).toHaveBeenCalledTimes(1);
  await answer(true);
  expect(save.mock.calls.slice(1)).toEqual([[{ wide: false }]]);
  await answer(true);
  expect(save).toHaveBeenCalledTimes(2);
  expect(now.layout).toEqual({ dock: "side", wide: false });
});

it("keeps a choice that was not saved, and says so once until a save has worked", async () => {
  await change({ wide: true });
  await answer(false);
  expect(now.layout.wide).toBe(true);
  expect(now.problem).toBe(TRAY_NOT_SAVED);
  await change({ dock: "bottom" });
  // The last answer may have been lost after the write, so both are sent.
  expect(save).toHaveBeenLastCalledWith({ dock: "bottom", wide: true });
  await answer(false);
  expect(said).toEqual([TRAY_NOT_SAVED]);
  await change({ dock: "side" });
  await answer(true);
  expect(now.problem).toBeNull();
  await change({ dock: "bottom" });
  await answer(false);
  expect(said).toEqual([TRAY_NOT_SAVED, TRAY_NOT_SAVED]);
});

it("treats a save that throws as not saved", async () => {
  save.mockRejectedValue(new Error("offline"));
  await change({ wide: true });
  expect(now.problem).toBe(TRAY_NOT_SAVED);
});

it("starts a room opened later from the last saved choice, and not from one that failed", async () => {
  await change({ dock: "bottom" });
  await answer(true);
  await change({ wide: true });
  await answer(false);
  await unmount();
  // The browser's Back button can bring back page data from before the change.
  await mount(<Probe />);
  expect(now.layout).toEqual({ dock: "bottom", wide: false });
  save.mockClear();
  await change({ dock: "side" });
  expect(save).toHaveBeenCalledWith({ dock: "side" });
});

it("does not start another member from it, in the same tab", async () => {
  await change({ dock: "bottom" });
  await answer(true);
  await unmount();
  await mount(<Probe member="b" />);
  expect(now.layout).toEqual({ dock: "side", wide: false });
  await unmount();
  await mount(<Probe />);
  expect(now.layout).toEqual({ dock: "bottom", wide: false });
});

describe("useTrayState", () => {
  let screen = { width: 0, height: 0 };
  const win = fakeWindow as unknown as Record<string, unknown>;
  beforeEach(() => {
    win.matchMedia = (query: string) => {
      const [, side, least] = /\(min-(width|height): (\d+)px\)/.exec(query)!;
      return { matches: screen[side as "width" | "height"] >= Number(least), addEventListener() {}, removeEventListener() {} };
    };
  });
  afterEach(() => {
    delete win.matchMedia;
  });
  const at = async (width: number, height: number, dock: "side" | "bottom", wide = false) => {
    screen = { width, height };
    let seen!: ReturnType<typeof useTrayState>;
    function Look() {
      seen = useTrayState({ dock, wide });
      return null;
    }
    await unmount();
    await mount(<Look />);
    return `${seen.place}${seen.wide ? " wide" : ""}${seen.narrow ? " narrow" : ""}${seen.queueBeside ? " queue" : ""}`;
  };

  it("changes at 768, 1024 and 1280 px, and under 480 px of height", async () => {
    expect(await at(767, 900, "side")).toBe("phone narrow");
    expect(await at(768, 900, "side")).toBe("bottom");
    expect(await at(1023, 900, "side")).toBe("bottom");
    expect(await at(1024, 900, "side", true)).toBe("side narrow");
    expect(await at(1279, 900, "bottom")).toBe("bottom");
    expect(await at(1280, 900, "side", true)).toBe("side wide");
    expect(await at(1280, 900, "bottom")).toBe("bottom queue");
    expect(await at(1280, 479, "side", true)).toBe("phone narrow");
    expect(await at(1280, 480, "side")).toBe("side");
  });
});
