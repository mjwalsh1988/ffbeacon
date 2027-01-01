import { fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tags } from "../draft/draft-fixtures";
import { useEachFirstView, useFirstView } from "./use-first-view";

const win = fakeWindow as unknown as Record<string, unknown>;
const before = win.matchMedia;
const play = vi.fn();
let see: () => void = () => {};
let reduced = false;
const kept = new Map<string, string>();

beforeEach(() => {
  vi.useFakeTimers();
  play.mockReset();
  reduced = false;
  kept.clear();
  see = () => {};
  win.matchMedia = () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        see = () => seen([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  win.matchMedia = before;
  vi.unstubAllGlobals();
});

function Part() {
  const ref = useFirstView<HTMLParagraphElement>("key", play);
  return (
    <p
      ref={(element) => {
        if (element) Object.assign(element, { animate: () => ({}) });
        ref.current = element;
      }}
    >
      Words
    </p>
  );
}

it("plays once when seen, and not on the next visit in the same tab", async () => {
  await mount(<Part />);
  expect(tags("p")[0].textContent).toBe("Words");
  expect(play).not.toHaveBeenCalled();
  see();
  expect(play).toHaveBeenCalledTimes(1);
  await unmount();
  await mount(<Part />);
  see();
  expect(play).toHaveBeenCalledTimes(1);
});

it("does nothing with reduced motion", async () => {
  reduced = true;
  await mount(<Part />);
  see();
  expect(play).not.toHaveBeenCalled();
});

describe("a list", () => {
  type Seen = (entries: { isIntersecting: boolean; target: unknown }[]) => void;
  let report: Seen = () => {};
  const watched: unknown[] = [];
  beforeEach(() => {
    watched.length = 0;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(seen: Seen) {
          report = seen;
        }
        observe(element: unknown) {
          watched.push(element);
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });

  function List() {
    const ref = useEachFirstView<HTMLUListElement>("list", play);
    return (
      <ul
        ref={(element) => {
          for (const child of Array.from(element?.children ?? [])) Object.assign(child, { animate: () => ({}) });
          ref.current = element;
        }}
      >
        <li>One</li>
        <li>Two</li>
      </ul>
    );
  }

  it("starts each item when that item is seen, once in a tab", async () => {
    await mount(<List />);
    expect(watched).toHaveLength(2);
    report([{ isIntersecting: true, target: watched[0] }, { isIntersecting: false, target: watched[1] }]);
    expect(play.mock.calls).toEqual([[watched[0], 0]]);
    report([{ isIntersecting: true, target: watched[1] }]);
    expect(play).toHaveBeenCalledTimes(2);
    await unmount();
    watched.length = 0;
    await mount(<List />);
    report(watched.map((target) => ({ isIntersecting: true, target })));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("watches nothing with reduced motion", async () => {
    reduced = true;
    await mount(<List />);
    expect(watched).toHaveLength(0);
  });
});
