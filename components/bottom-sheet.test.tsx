import { fakeDocument, fakeWindow, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/bottom-sheet";

beforeAll(() => {
  vi.useFakeTimers();
  Object.assign(fakeWindow, {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    requestAnimationFrame: (fn: () => void) => globalThis.setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
  });
});
afterAll(() => vi.useRealTimers());

function setup(onClose: () => void = () => {}) {
  const opener = fakeDocument.createElement("button");
  fakeDocument.body.appendChild(opener);
  // The sheet only hands focus back to a node still in the page.
  Object.defineProperty(opener, "isConnected", { value: true });
  opener.focus();
  const host = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const draw = (open: boolean) =>
    act(async () => {
      root.render(
        <BottomSheet open={open} onClose={onClose} label="Rosters">
          <button type="button" id="row">
            Undo
          </button>
        </BottomSheet>,
      );
    });
  return { opener, draw, root };
}

describe("BottomSheet", () => {
  it("leaves focus alone when the page redraws with a new onClose, and Escape calls the newest one", async () => {
    const opener = fakeDocument.createElement("button");
    fakeDocument.body.appendChild(opener);
    opener.focus();
    const host = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(host);
    const root = createRoot(host as unknown as Element);
    const first = vi.fn();
    const second = vi.fn();
    const draw = (onClose: () => void) =>
      act(async () => {
        root.render(
          <BottomSheet open onClose={() => onClose()} label="Rosters">
            <button type="button" id="row">
              Undo
            </button>
          </BottomSheet>,
        );
      });

    await draw(first);
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    const row = fakeDocument.getElementById("row") as FakeElement;
    row.focus();
    const openerFocus = vi.spyOn(opener, "focus");

    await draw(second);
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(openerFocus).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(row);

    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it("returns focus to the opener on a normal close", async () => {
    const { opener, draw, root } = setup();
    await draw(true);
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    (fakeDocument.getElementById("row") as FakeElement).focus();
    await draw(false);
    expect(fakeDocument.activeElement).toBe(opener);
    await act(async () => root.unmount());
  });

  it("leaves Escape to a dialog opened over it", async () => {
    const onClose = vi.fn();
    const { draw, root } = setup(onClose);
    await draw(true);
    const dialog = fakeDocument.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    const choice = fakeDocument.createElement("button");
    dialog.appendChild(choice);
    fakeDocument.body.appendChild(dialog);
    choice.focus();
    const escape = () =>
      act(async () => {
        fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
      });
    await escape();
    expect(onClose).not.toHaveBeenCalled();
    fakeDocument.body.removeChild(dialog);
    (fakeDocument.getElementById("row") as FakeElement).focus();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
