import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast, type ToastApi } from "@/components/toast";

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(window, {
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let api: ToastApi;
function Harness() {
  api = useToast();
  return createElement("h2", null, "Board");
}

const heading = () => fakeDocument.body.all().find((el) => el.nodeName === "H2")!;
const start = () => {
  const props = { fallbackFocus: heading as never, children: createElement(Harness) };
  return mount(createElement(ToastProvider, props));
};
const all = () => fakeDocument.body.all();
const toasts = () => all().filter((el) => el.hasAttribute("data-toast-id"));
const ids = () => toasts().map((el) => el.getAttribute("data-toast-id"));
const stack = () => all().find((el) => el.getAttribute("aria-label") === "New messages");
const dismissButton = (at: number) => toasts()[at].all().find((el) => el.nodeName === "BUTTON")!;

async function show(id: string) {
  await act(async () => api.show({ id, from: `From ${id}`, title: `Title ${id}`, body: "Hello" }));
  await tick(0);
}

async function pointer(el: FakeElement, type: "mouseover" | "mouseout") {
  await act(async () => {
    el.dispatchEvent(new FakeEvent(type, { relatedTarget: fakeDocument.body }));
  });
}

describe("toast stack", () => {
  it("is not drawn until there is a toast, and never announces itself", async () => {
    await start();
    expect(stack()).toBeUndefined();
    await show("a");
    const region = stack()!;
    expect(region.nodeName).toBe("SECTION");
    const nodes = [region, ...region.all()];
    expect(nodes.some((el) => el.hasAttribute("aria-live") || el.hasAttribute("role"))).toBe(false);
    expect(accessibleName(dismissButton(0))).toBe("Dismiss message from From a");
  });

  it("names both kinds when a message and news are there together", async () => {
    await start();
    await show("a");
    await act(async () => api.show({ id: "q", from: "queue", title: "Taken", body: "Him", news: true }));
    await tick(0);
    expect(all().some((el) => el.getAttribute("aria-label") === "New messages and draft news")).toBe(true);
  });

  it("leaves after 6 seconds", async () => {
    await start();
    await show("a");
    await tick(5999);
    expect(ids()).toEqual(["a"]);
    await tick(1);
    expect(stack()).toBeUndefined();
  });

  it("stays while hovered or focused, then leaves 3 seconds after both end", async () => {
    await start();
    await show("a");
    const toast = toasts()[0];
    await pointer(toast, "mouseover");
    await act(async () => dismissButton(0).focus());
    await tick(20000);
    expect(ids()).toEqual(["a"]);
    await pointer(toast, "mouseout");
    await tick(20000);
    expect(ids()).toEqual(["a"]);
    await act(async () => dismissButton(0).blur());
    await tick(2999);
    expect(ids()).toEqual(["a"]);
    await tick(1);
    expect(ids()).toEqual([]);
  });

  it("keeps three at most, newest last", async () => {
    await start();
    for (const id of ["a", "b", "c", "d"]) await show(id);
    expect(ids()).toEqual(["b", "c", "d"]);
  });

  it("moves focus to the next Dismiss, then back to where the reader was", async () => {
    await start();
    const before = fakeDocument.createElement("button");
    fakeDocument.body.appendChild(before);
    before.focus();
    await show("a");
    await show("b");
    await act(async () => dismissButton(0).focus());
    await act(async () => {
      dismissButton(0).dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    expect(ids()).toEqual(["b"]);
    expect(fakeDocument.activeElement).toBe(dismissButton(0));
    await act(async () => {
      dismissButton(0).dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    expect(ids()).toEqual([]);
    expect(fakeDocument.activeElement).toBe(before);
    fakeDocument.body.removeChild(before);
  });

  it("never pushes out the toast the reader is on", async () => {
    await start();
    for (const id of ["a", "b", "c"]) await show(id);
    const mine = dismissButton(0);
    await act(async () => mine.focus());
    await show("d");
    expect(ids()).toEqual(["a", "c", "d"]);
    expect(fakeDocument.activeElement).toBe(mine);
    await pointer(toasts()[1], "mouseover");
    await show("e");
    expect(ids()).toEqual(["a", "c", "e"]);
  });

  it("forgets the way back once the stack is empty", async () => {
    await start();
    const before = fakeDocument.createElement("button");
    fakeDocument.body.appendChild(before);
    before.focus();
    await show("a");
    await act(async () => dismissButton(0).focus());
    await act(async () => api.dismiss("a"));
    expect(fakeDocument.activeElement).toBe(before);
    before.blur();
    await show("b");
    // A real browser gives no related element when focus comes from the page.
    const button = dismissButton(0);
    fakeDocument.activeElement = button;
    await act(async () => {
      button.dispatchEvent(new FakeEvent("focusin", { relatedTarget: null }));
    });
    await act(async () => api.dismiss("b"));
    expect(fakeDocument.activeElement).toBe(heading());
    fakeDocument.body.removeChild(before);
  });

  it("falls back to the view heading", async () => {
    await start();
    await show("a");
    await act(async () => dismissButton(0).focus());
    await act(async () => api.dismiss("a"));
    expect(fakeDocument.activeElement).toBe(heading());
    expect(heading().getAttribute("tabindex")).toBe("-1");
  });

  it("sits over the draft tray by the lift the tray sets, else by its height", async () => {
    await start();
    await show("a");
    const style = stack()!.style as unknown as Record<string, string>;
    expect(style.bottom).toContain("var(--md-toast-lift, var(--md-tray-h, 0px))");
  });

  it("moves in only with motion allowed", async () => {
    await start();
    await show("a");
    const classes = toasts()[0].getAttribute("class")!.split(" ");
    expect(classes).toContain("motion-safe:transition-transform");
    expect(classes.some((c) => c.startsWith("transition"))).toBe(false);
  });
});
