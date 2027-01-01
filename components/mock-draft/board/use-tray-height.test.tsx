import { fakeDocument, fakeWindow, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TrayState } from "@/lib/mock-draft/tray-layout";
import { ROOM_MOVED_EVENT } from "../room/maximized-attribute";
import { useTrayHeight } from "./use-tray-height";

/** The page has no layout here, so each element is given its size before the hook measures. */
const win = fakeWindow as unknown as Record<string, unknown>;
const page = fakeDocument.documentElement as FakeElement & { clientWidth?: number };
let short = false;
/** The box around the tray: where layout has it, and where a motion draws it. */
let box: object;
const sized = (size: object) => (node: unknown) => void (node && Object.assign(node, size));

function Probe({ place, open, stuck = true }: { place: TrayState["place"]; open: boolean; stuck?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  useTrayHeight({ sectionRef, toolbarRef, chipsRef, place, open, parts: "" });
  return (
    <div ref={sized(box)}>
      <section ref={(node) => void (sized({ offsetHeight: 350, parentElement: node?.parentNode })(node), (sectionRef.current = node))}>
        <div ref={(node) => void (sized({ offsetHeight: 60, stuck: true })(node), (toolbarRef.current = node))} />
        <div ref={(node) => void (sized({ offsetHeight: 52, stuck })(node), (chipsRef.current = node))} />
      </section>
    </div>
  );
}
const onPage = (name: string) => (page.style as Record<string, string>)[name];
const onTray = (name: string) =>
  (fakeDocument.querySelectorAll("section")[0].style as Record<string, string>)[name];

beforeEach(() => {
  vi.useFakeTimers();
  short = false;
  box = {
    offsetLeft: 30,
    offsetWidth: 1160,
    offsetParent: { offsetLeft: 10 },
    getBoundingClientRect: () => ({ left: 218, right: 1378 }),
  };
  page.clientWidth = 1265;
  win.matchMedia = () => ({ matches: short });
  win.getComputedStyle = (node: { stuck?: boolean }) => ({ position: node.stuck ? "sticky" : "static" });
});
afterEach(async () => {
  await unmount();
  delete page.clientWidth;
  delete win.matchMedia;
  delete win.getComputedStyle;
  vi.useRealTimers();
});

it.each([
  ["side", true, "0px", "0px"],
  ["bottom", true, "350px", "350px"],
  ["phone", false, "350px", "350px"],
  // Over the open phone tray a toast would be on the clock.
  ["phone", true, "350px", "0px"],
] as const)("covers the page and lifts a toast: %s, open %s", async (place, open, covers, lift) => {
  await mount(<Probe place={place} open={open} />);
  expect([onPage("--md-tray-h"), onPage("--md-toast-lift")]).toEqual([covers, lift]);
});

it("covers nothing on a screen too short for anything to be sticky", async () => {
  short = true;
  await mount(<Probe place="phone" open={false} />);
  expect([onPage("--md-tray-h"), onPage("--md-toast-lift")]).toEqual(["0px", "0px"]);
});

it("reaches both edges of the screen at the bottom, and neither beside the board", async () => {
  await mount(<Probe place="bottom" open />);
  expect([onTray("--md-bleed-l"), onTray("--md-bleed-r")]).toEqual(["40px", "65px"]);
  await unmount();
  await mount(<Probe place="side" open />);
  expect([onTray("--md-bleed-l"), onTray("--md-bleed-r")]).toEqual(["0px", "0px"]);
});

it("measures again when the room is maximized or restored, and when that motion ends", async () => {
  const moved = new Set<() => void>();
  const { addEventListener, removeEventListener } = win;
  win.addEventListener = (type: string, fn: () => void) => void (type === ROOM_MOVED_EVENT && moved.add(fn));
  win.removeEventListener = (_type: string, fn: () => void) => void moved.delete(fn);
  await mount(<Probe place="bottom" open />);
  const around = fakeDocument.querySelectorAll("section")[0].parentNode as unknown as object;
  Object.assign(around, { offsetLeft: 24, offsetWidth: 1217, offsetParent: null });
  moved.forEach((fn) => fn());
  expect([onTray("--md-bleed-l"), onTray("--md-bleed-r")]).toEqual(["24px", "24px"]);
  await unmount();
  expect(moved.size).toBe(0);
  Object.assign(win, { addEventListener, removeEventListener });
});

it("counts only what sticks in the sticky height", async () => {
  await mount(<Probe place="bottom" open />);
  expect(onTray("--md-tray-stick")).toBe("112px");
  await unmount();
  await mount(<Probe place="bottom" open stuck={false} />);
  expect(onTray("--md-tray-stick")).toBe("60px");
});

it("takes its sizes off the page when it goes", async () => {
  await mount(<Probe place="bottom" open />);
  await unmount();
  expect(onPage("--md-tray-h")).toBe("0px");
});
