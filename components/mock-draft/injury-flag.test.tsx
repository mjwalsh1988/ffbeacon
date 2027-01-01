import {
  FakeElement,
  FakeEvent,
  fakeDocument,
  fakeWindow,
} from "@/app/tools/trade-calculator/characterization-dom";
import { all, click, fire, mount, queryRole, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InjuryInfo, InjuryLevel } from "@/lib/mock-draft/types";
import { InjuryFlag, placeBubble } from "./injury-flag";
import { InjurySection } from "./injury-section";

// The fake DOM has no layout and its window keeps no listeners.
const windowListeners: ((e: FakeEvent) => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  windowListeners.length = 0;
  Object.defineProperty(FakeElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ top: 10, bottom: 38, left: 10, right: 38, width: 28, height: 28 }),
  });
  Object.assign(fakeDocument.documentElement, { clientWidth: 360, clientHeight: 640 });
  vi.spyOn(fakeWindow, "addEventListener").mockImplementation(((type: string, fn: never) => {
    if (type === "keydown") windowListeners.push(fn);
  }) as never);
  vi.spyOn(fakeWindow, "removeEventListener").mockImplementation(((type: string, fn: never) => {
    const at = windowListeners.indexOf(fn);
    if (type === "keydown" && at >= 0) windowListeners.splice(at, 1);
  }) as never);
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const injury = (level: InjuryLevel | null, over: Partial<InjuryInfo> = {}): InjuryInfo => ({
  status: level === 1 ? "Questionable" : null,
  bodyPart: level === 1 ? "Ankle" : null,
  startedOn: null,
  level,
  missedBySeason: level && level > 1 ? [
    { season: 2025, gamesMissed: 4 },
    { season: 2026, gamesMissed: 2 },
  ] : null,
  seasonsMissed: level && level > 1 ? 2 : 0,
  limitedHistory: level === 1,
  ...over,
});

const flag = () => all().find((el) => el.nodeName === "BUTTON")!;
const bubble = () =>
  fakeDocument.body.all().find((el) => el.getAttribute("role") === "presentation") ?? null;
const draw = (value: InjuryInfo | null, size?: "card") =>
  mount(createElement(InjuryFlag, { name: "Sam Sample", injury: value, size }));

async function escape() {
  const event = new FakeEvent("keydown", { key: "Escape" });
  await act(async () => windowListeners.forEach((fn) => fn(event)));
  return event;
}

describe("InjuryFlag", () => {
  it("draws nothing when there is nothing to report", async () => {
    await draw(null);
    expect(all()).toHaveLength(0);
    await unmount();
    await draw(injury(null));
    expect(all()).toHaveLength(0);
  });

  it("names each level in full and gives each its own shape", async () => {
    const shapes = new Set<string>();
    for (const [level, label] of [
      [1, "Hurt now."],
      [2, "Repeat injuries."],
      [3, "High risk."],
    ] as const) {
      await draw(injury(level));
      expect(flag().getAttribute("aria-label")).toContain(`Injury, Sam Sample. ${label}`);
      shapes.add(all().find((el) => el.nodeName === "PATH")!.getAttribute("d")!);
      await unmount();
    }
    expect(shapes.size).toBe(3);
  });

  it("is 44 px in a row and in the card", async () => {
    await draw(injury(2));
    expect(flag().getAttribute("class")).toContain("h-11 w-11 -my-3");
    await unmount();
    await draw(injury(2), "card");
    expect(flag().getAttribute("class")).toContain("h-11 w-11");
  });

  it("opens on focus and tap with the sentence, hidden from screen readers", async () => {
    await draw(injury(2));
    expect(bubble()).toBeNull();
    await click(flag());
    expect(bubble()!.getAttribute("aria-hidden")).toBe("true");
    expect(`Injury, Sam Sample. ${bubble()!.textContent}`).toBe(flag().getAttribute("aria-label"));
    // A second press never closes it.
    await click(flag());
    expect(bubble()).not.toBeNull();
  });

  it("closes on Escape, which goes no further, and on blur", async () => {
    await draw(injury(1));
    await act(async () => flag().focus());
    expect(bubble()).not.toBeNull();
    const event = await escape();
    expect(bubble()).toBeNull();
    expect(event.stopped).toBe(true);
    await act(async () => flag().blur());
    await act(async () => flag().focus());
    await act(async () => flag().blur());
    expect(bubble()).toBeNull();
  });

  it("stays while the pointer is over the bubble, and while the flag has focus", async () => {
    await draw(injury(3));
    const mouse = { pointerType: "mouse", relatedTarget: null };
    await fire(flag(), "pointerover", mouse);
    await fire(flag(), "pointerout", mouse);
    await tick(100);
    await fire(bubble()!, "pointerover", mouse);
    await tick(500);
    expect(bubble()).not.toBeNull();
    await fire(bubble()!, "pointerout", mouse);
    await tick(200);
    expect(bubble()).toBeNull();

    await act(async () => flag().focus());
    await fire(flag(), "pointerover", mouse);
    await fire(flag(), "pointerout", mouse);
    await tick(500);
    expect(bubble()).not.toBeNull();
    expect(queryRole("tooltip")).toBeNull();
  });

  it("lets go of Escape when the injury goes away, and stays closed if it returns", async () => {
    let set!: (value: InjuryInfo) => void;
    function Changing() {
      const [value, setValue] = useState(injury(2));
      set = setValue;
      return createElement(InjuryFlag, { name: "Sam Sample", injury: value });
    }
    await mount(createElement(Changing));
    await click(flag());
    await act(async () => set(injury(null)));
    expect((await escape()).stopped).toBe(false);
    await act(async () => set(injury(2)));
    expect(bubble()).toBeNull();
  });

  it("has an edge in forced colors and a strip across the gap to the flag", async () => {
    await draw(injury(2));
    await click(flag());
    const classes = bubble()!.getAttribute("class")!.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["border", "border-ink"]));
    // 8 px of gap, measured from inside the 1 px border.
    expect(classes).toEqual(expect.arrayContaining(["before:absolute", "before:-inset-y-[9px]"]));
  });
});

describe("placeBubble", () => {
  const screen = { width: 360, height: 640 };
  const size = { width: 240, height: 100 };

  it("keeps the bubble on screen and flips it above near the bottom", () => {
    expect(placeBubble({ top: 10, bottom: 38, left: 0, right: 28 }, size, screen)).toEqual({
      left: 8,
      top: 46,
    });
    expect(placeBubble({ top: 600, bottom: 628, left: 330, right: 358 }, size, screen)).toEqual({
      left: 112,
      top: 492,
    });
  });
});

describe("InjurySection", () => {
  const text = () => all()[0]!.textContent;

  it("says none reported and marks limited history", async () => {
    await mount(createElement(InjurySection, { injury: injury(null, { limitedHistory: true }) }));
    expect(text()).toContain("None reported");
    expect(text()).toContain("Limited history.");
    expect(all().some((el) => el.nodeName === "TABLE")).toBe(false);
  });

  it("says not available when the injury data was not loaded", async () => {
    await mount(createElement(InjurySection, { injury: null }));
    expect(text()).toContain("Not available");
    expect(text()).not.toContain("None reported");
  });

  it("shows the status in words and games missed per season", async () => {
    await mount(createElement(InjurySection, { injury: injury(2, { status: "Out" }) }));
    expect(text()).toContain("Listed as out.");
    expect(all().filter((el) => el.nodeName === "TD").map((el) => el.textContent)).toEqual([
      "4",
      "2",
    ]);
    expect(text()).not.toContain("Limited history");
  });
});

describe("injury flag tap target (MD-T091)", () => {
  it("is 44 by 44 in a list row without making the row taller", async () => {
    await draw(injury(2));
    const look = flag().getAttribute("class") ?? "";
    expect(look).toContain("h-11 w-11");
    expect(look).toContain("-my-3");
    expect(look).not.toContain("h-7");
  });
});
