/**
 * Mount, query and drive helpers on top of characterization-dom. Queries go by
 * role and accessible name, so they hold across a change of markup or of the
 * component that renders it.
 */

import { fakeDocument, FakeElement, FakeEvent, FakeInput, FakeText, type FakeNode } from "./characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";

let root: Root | null = null;
let container: FakeElement | null = null;

export async function mount(element: ReactElement) {
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  await act(async () => {
    root = createRoot(container as unknown as Element);
    root.render(element);
  });
  await tick();
}

export async function unmount() {
  await act(async () => root?.unmount());
  if (container) fakeDocument.body.removeChild(container);
  root = null;
  container = null;
  fakeDocument.activeElement = fakeDocument.body;
}

/** Advance fake timers inside act. The default covers one faked animation frame. */
export async function tick(ms = 20) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

export const active = () => fakeDocument.activeElement;
export const all = () => container!.all();

/** The text a screen reader would get: aria-hidden subtrees left out. */
export function spoken(node: FakeNode): string {
  if (node instanceof FakeText) return node.textContent;
  if (node instanceof FakeElement && node.getAttribute("aria-hidden") === "true") return "";
  return node.childNodes.map(spoken).join("");
}

export function accessibleName(el: FakeElement): string {
  const label = el.getAttribute("aria-label");
  if (label !== null) return label;
  const by = el.getAttribute("aria-labelledby");
  if (by) return by.split(" ").map((id) => spoken(fakeDocument.getElementById(id)!)).join(" ");
  if (el.id) {
    const forLabel = all().find((n) => n.nodeName === "LABEL" && n.getAttribute("for") === el.id);
    if (forLabel) return spoken(forLabel).trim();
  }
  return spoken(el).trim();
}

export function description(el: FakeElement): string {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => spoken(fakeDocument.getElementById(id)!))
    .join(" | ");
}

function roleOf(el: FakeElement): string | null {
  const explicit = el.getAttribute("role");
  if (explicit) return explicit;
  if (el.nodeName === "BUTTON") return "button";
  if (el instanceof FakeInput && el.type === "radio") return "radio";
  return null;
}

export function queryRole(role: string, name?: string): FakeElement | null {
  return (
    all().find((el) => roleOf(el) === role && (name === undefined || accessibleName(el) === name)) ??
    null
  );
}

export function byRole(role: string, name?: string): FakeElement {
  const found = queryRole(role, name);
  if (!found) throw new Error(`No ${role} named ${name ?? "(any)"}`);
  return found;
}

export const allByRole = (role: string) => all().filter((el) => roleOf(el) === role);
export const byId = (id: string) => fakeDocument.getElementById(id);

/** Text of every polite live region that is not empty, status roles aside. */
export function liveTexts(): string[] {
  return all()
    .filter((el) => el.getAttribute("aria-live") === "polite")
    .map((el) => el.textContent)
    .filter((t) => t !== "");
}

export const pageText = () => container!.textContent;

export async function fire(el: FakeElement, type: string, init: Record<string, unknown> = {}) {
  let event!: FakeEvent;
  await act(async () => {
    event = new FakeEvent(type, init);
    el.dispatchEvent(event);
  });
  return event;
}

export async function click(el: FakeElement) {
  if (el.disabled) return;
  await act(async () => {
    if (el instanceof FakeInput && el.type === "radio") {
      if (el.checked) return;
      for (const other of all()) {
        if (other instanceof FakeInput && other.name === el.name) other.checked = false;
      }
      // Through the prototype setter, past React's own tracker, so it sees a change.
      Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(el, true);
    } else {
      el.focus();
    }
    el.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
  await tick();
}

export async function type(el: FakeElement, value: string) {
  await act(async () => {
    el.focus();
    // Through the prototype setter, past React's own value tracker.
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new FakeEvent("input"));
  });
}
