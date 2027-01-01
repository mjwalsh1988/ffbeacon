import { fakeDocument, fakeWindow, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { tick } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/bottom-sheet";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SlideUpDialog } from "@/components/slide-up-dialog";

beforeAll(() => {
  Object.assign(fakeWindow, {
    setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
    requestAnimationFrame: (fn: () => void) => globalThis.setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
  });
  Object.defineProperty(globalThis, "cancelAnimationFrame", {
    value: (id: number) => globalThis.clearTimeout(id),
    configurable: true,
    writable: true,
  });
});
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  const host = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(host);
  root = createRoot(host as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});
const render = (element: ReactElement) =>
  act(async () => {
    root.render(element);
  });

const overflow = () => (fakeDocument.body as unknown as FakeElement).style.overflow;
const byId = (id: string) => fakeDocument.getElementById(id) as FakeElement;

async function escape() {
  await act(async () => {
    fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
  });
  await tick(200);
}

const dialogProps = (onClose: () => void) => ({
  open: true,
  onClose,
  label: "Player",
  children: createElement("button", { type: "button" }, "Draft"),
});

function stack(confirming: boolean, onClose: () => void, onCancel: () => void) {
  return createElement(
    Fragment,
    null,
    createElement(SlideUpDialog, dialogProps(onClose)),
    confirming
      ? createElement(ConfirmDialog, {
          title: "Draft him?",
          description: "Pick 19.",
          confirmLabel: "Draft",
          onConfirm: () => {},
          onCancel,
          announcer: createElement("div", { id: "outlet" }, "status"),
        })
      : null,
  );
}

describe("stacked dialogs", () => {
  it("closes only the confirm on Escape and keeps the page locked under it", async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    await render(stack(false, onClose, onCancel));
    await tick(100);
    await render(stack(true, onClose, onCancel));
    await tick(100);

    await escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    await render(stack(false, onClose, onCancel));
    expect(overflow()).toBe("hidden");

    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes only the confirm on Escape when focus fell to the page body", async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    await render(stack(false, onClose, onCancel));
    await tick(100);
    await render(stack(true, onClose, onCancel));
    await tick(100);
    fakeDocument.activeElement = fakeDocument.body;
    await escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the confirm over a bottom sheet when focus fell to the page body", async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    const confirm = createElement(ConfirmDialog, {
      title: "Sure?",
      description: "Pick 19.",
      confirmLabel: "Yes",
      onConfirm: () => {},
      onCancel,
    });
    const sheet = (confirming: boolean) => {
      const props = { open: true, onClose, label: "Sheet", children: confirming ? confirm : "Text" };
      return createElement(BottomSheet, props);
    };
    await render(sheet(false));
    await tick(100);
    await render(sheet(true));
    await tick(100);
    fakeDocument.activeElement = fakeDocument.body;
    await escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(["beside", "inside"])("unlocks the page when a dialog and a confirm %s it go together", async (where) => {
    const confirm = createElement(ConfirmDialog, {
      title: "Draft him?",
      description: "Pick 19.",
      confirmLabel: "Draft",
      onConfirm: () => {},
      onCancel: () => {},
    });
    const draw = (confirming: boolean) => {
      const shown = confirming ? confirm : null;
      const inside = createElement("div", null, where === "inside" ? shown : null);
      const props = { ...dialogProps(() => {}), children: inside };
      return createElement(
        Fragment,
        null,
        createElement(SlideUpDialog, props),
        where === "beside" ? shown : null,
      );
    };
    await render(draw(false));
    await tick(100);
    await render(draw(true));
    await tick(100);
    expect(overflow()).toBe("hidden");
    await render(createElement(Fragment));
    expect(overflow() ?? "").toBe("");
  });

  it("takes no answer from the backdrop while the confirm slides in, and one answer in all", async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const draw = () =>
      createElement(ConfirmDialog, { title: "Start?", description: "Now.", confirmLabel: "Start", onConfirm, onCancel });
    const press = async (name: string) => {
      const found = fakeDocument.body.all().find((el) => (el.getAttribute("aria-label") ?? el.textContent) === name && el.nodeName === "BUTTON")!;
      await act(async () => {
        found.dispatchEvent(new FakeEvent("click", { bubbles: true }));
      });
    };
    await render(draw());
    await press("Dismiss dialog");
    await tick(1000);
    expect(onCancel).not.toHaveBeenCalled();
    await press("Start");
    await press("Start");
    await press("Dismiss dialog");
    await tick(1000);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("names a dialog with a title and no close button", async () => {
    await render(createElement(SlideUpDialog, { ...dialogProps(() => {}), title: "Player", showClose: false }));
    await tick(100);
    const dialog = fakeDocument.body.all().find((el) => el.getAttribute("role") === "dialog")!;
    expect(byId(dialog.getAttribute("aria-labelledby")!).textContent).toBe("Player");
  });

  it("draws the announcer beside the description, outside it", async () => {
    await render(stack(true, () => {}, () => {}));
    await tick(100);
    const outlet = byId("outlet");
    const confirm = fakeDocument.body
      .all()
      .find((el) => el.getAttribute("role") === "dialog" && el.contains(outlet))!;
    const description = byId(confirm.getAttribute("aria-describedby")!);
    expect(description.contains(outlet)).toBe(false);
    expect(description.textContent).toBe("Pick 19.");
  });
});
