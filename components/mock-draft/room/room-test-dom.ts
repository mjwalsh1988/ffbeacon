/**
 * Test support for components inside a room. Used by tests only. Import it first.
 * It adds what dialogs, selects and the view links need from the fake DOM, and
 * finds controls in the whole body, since dialogs are portals.
 */

import { fakeDocument, fakeWindow, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, mount as mountBare, spoken, tick } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, type ReactElement } from "react";
import { vi } from "vitest";
import { RoomAnnouncerProvider } from "@/components/mock-draft/room-announcer";

export const pushState = vi.fn();
export const replaceState = vi.fn();

Object.assign(fakeWindow, {
  setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id: number) => globalThis.clearTimeout(id),
  requestAnimationFrame: (fn: () => void) => globalThis.setTimeout(fn, 0),
  cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
  history: { pushState, replaceState },
});
Object.defineProperty(globalThis, "cancelAnimationFrame", {
  value: (id: number) => globalThis.clearTimeout(id),
  configurable: true,
  writable: true,
});
Object.defineProperty(FakeElement.prototype, "options", {
  get(this: FakeElement) {
    return this.all().filter((el) => el.nodeName === "OPTION");
  },
  configurable: true,
});

Object.defineProperty(globalThis, "self", { value: fakeWindow, configurable: true, writable: true });

/** The text of the label tied to a field. */
export const labelFor = (field: FakeElement) =>
  everything().find((el) => el.nodeName === "LABEL" && el.getAttribute("for") === field.id)?.textContent;

export const mount = (element: ReactElement) => mountBare(createElement(RoomAnnouncerProvider, null, element));

export const everything = () => (fakeDocument.body as unknown as FakeElement).all();

export const buttons = () => everything().filter((el) => el.nodeName === "BUTTON");

export const buttonNames = () => buttons().map(accessibleName);

export function button(name: string): FakeElement {
  const found = buttons().find((el) => accessibleName(el) === name);
  if (!found) throw new Error(`No button named ${name}. There are: ${buttonNames().join(" / ")}`);
  return found;
}

export const text = () => spoken(fakeDocument.body);

export const tags = (name: string) => everything().filter((el) => el.nodeName === name.toUpperCase());

/** What the announcer's regions of one channel hold now. */
export const heard = (channel: "polite" | "assertive" = "polite") =>
  everything()
    .filter((el) => el.getAttribute("aria-live") === channel)
    .map((el) => el.textContent)
    .filter(Boolean)
    .join("|");

/** Long enough for a confirm's exit and the announcer's first line. */
export const settle = () => tick(400);
