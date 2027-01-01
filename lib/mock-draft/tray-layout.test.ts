import { describe, expect, it } from "vitest";
import { DEFAULT_TRAY_LAYOUT, isTrayDock, trayState, type TrayLayout } from "./tray-layout";

const SIDE: TrayLayout = { dock: "side", wide: false };
const WIDE: TrayLayout = { dock: "side", wide: true };
const BOTTOM: TrayLayout = { dock: "bottom", wide: false };
const name = (layout: TrayLayout, width: number, height = 900) => {
  const state = trayState(layout, { width, height });
  return state.wide ? "wide" : state.place === "side" && state.narrow ? "side 400" : state.place;
};

describe("trayState", () => {
  it.each([
    [360, "phone", "phone", "phone"],
    [767, "phone", "phone", "phone"],
    [768, "bottom", "bottom", "bottom"],
    [1023, "bottom", "bottom", "bottom"],
    [1024, "side 400", "side 400", "bottom"],
    [1279, "side 400", "side 400", "bottom"],
    [1280, "side", "wide", "bottom"],
    [1920, "side", "wide", "bottom"],
  ])("at %i px", (width, side, wide, bottom) => {
    expect([name(SIDE, width), name(WIDE, width), name(BOTTOM, width)]).toEqual([side, wide, bottom]);
    // Under 480 px of height nothing can be sticky, so it is the phone tray everywhere.
    for (const layout of [SIDE, WIDE, BOTTOM]) {
      expect(name(layout, width, 479)).toBe("phone");
      expect(name(layout, width, 480)).toBe(name(layout, width));
    }
  });

  it("offers a move from 1024 px and a width only beside the board from 1280 px", () => {
    const at = (layout: TrayLayout, width: number) => trayState(layout, { width, height: 900 });
    expect([768, 1024, 1280].map((width) => at(SIDE, width).canMove)).toEqual([false, true, true]);
    expect([1024, 1280].map((width) => at(SIDE, width).canWiden)).toEqual([false, true]);
    expect(at(WIDE, 1280).canWiden).toBe(true);
    expect(at({ dock: "bottom", wide: true }, 1280)).toMatchObject({ canWiden: false, wide: false, queueBeside: true });
  });

  it("gives the same object for the same look, so a memoized tray is not drawn again", () => {
    expect(trayState(SIDE, { width: 1300, height: 900 })).toBe(trayState({ ...SIDE }, { width: 1900, height: 700 }));
  });
});

it("knows the two docks, and starts at the side", () => {
  expect(["side", "bottom"].every(isTrayDock)).toBe(true);
  expect(["Side", "", null, 1, {}, ["side"]].some(isTrayDock)).toBe(false);
  expect(DEFAULT_TRAY_LAYOUT).toEqual(SIDE);
});
