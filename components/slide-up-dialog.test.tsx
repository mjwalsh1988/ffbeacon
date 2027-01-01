import "@/app/tools/trade-calculator/characterization-dom";
import { active, fire, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { FakeElement, FakeNode, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { SlideUpDialog } from "./slide-up-dialog";

/**
 * Where Tab and Shift+Tab can go. The fake DOM has no tab order, selector lists or
 * document order, so just enough of each is added here.
 */

const proto = FakeElement.prototype as unknown as Record<string, unknown>;
const real = FakeElement.prototype.querySelectorAll;

function tabbable(el: FakeElement, selector: string) {
  if (el.getAttribute("tabindex") === "-1" || el.hasAttribute("disabled")) return false;
  return selector.split(", ").some((part) => part === el.localName || part.startsWith(`${el.localName}:`));
}

beforeAll(() => {
  Object.assign(fakeWindow, {
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
  });
  proto.querySelectorAll = function (this: FakeElement, selector: string) {
    return selector.includes(", ") ? this.all().filter((el) => tabbable(el, selector)) : real.call(this, selector);
  };
  proto.compareDocumentPosition = function (this: FakeElement, other: FakeElement) {
    const order = (this.ownerDocument!.documentElement as FakeElement).all();
    return order.indexOf(other) > order.indexOf(this) ? 4 : 2;
  };
  (FakeNode as unknown as Record<string, number>).DOCUMENT_POSITION_FOLLOWING = 4;
});
afterAll(() => {
  delete proto.querySelectorAll;
  delete proto.compareDocumentPosition;
});
beforeEach(() => void vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const all = () => (document.body as unknown as FakeElement).all();
const named = (name: string) => all().find((el) => /^(button|summary)$/.test(el.localName) && (el.getAttribute("aria-label") ?? el.textContent) === name)!;

async function show() {
  await mount(
    <SlideUpDialog open onClose={() => {}} label="Compare" title="Compare">
      <button type="button">Take out</button>
      <details>
        <summary>More</summary>
      </details>
    </SlideUpDialog>,
  );
  await tick(200);
}

const tab = async (from: FakeElement, shiftKey = false) => {
  from.focus();
  await fire(from as never, "keydown", { key: "Tab", shiftKey });
};

it("keeps the backdrop out of the tab order", async () => {
  await show();
  expect(named("Close dialog").getAttribute("tabindex")).toBe("-1");
});

it("sends Shift+Tab from the title to the last item", async () => {
  await show();
  await tab(all().find((el) => el.localName === "h2")!, true);
  expect(active()?.textContent).toBe("More");
});

it("counts a summary as a stop, so Tab reaches it before it wraps", async () => {
  await show();
  await tab(named("Take out"));
  expect(active()?.textContent).toBe("Take out");
  await tab(named("More"));
  expect(active()).toBe(named("Close"));
});
