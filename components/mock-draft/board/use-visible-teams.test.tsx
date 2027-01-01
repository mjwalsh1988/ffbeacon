import { click, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, everything, hasButton, tags, text } from "../draft/draft-fixtures";
import { boardProps, seat } from "./board-fixtures";
import { BoardView } from "./board-view";

let measure: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(run: () => void) {
        measure = run;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const twelve = Array.from({ length: 12 }, (_, i) => seat(i + 1));
/** A 64 px round column, then 144 px for each team. */
async function layOut(width: number, scrollLeft: number) {
  const box = everything().find((el) => el.getAttribute("role") === "region")!;
  const scrollTo = vi.fn();
  Object.assign(box, { clientWidth: width, scrollLeft, scrollTo });
  tags("th")
    .filter((th) => th.getAttribute("scope") === "col")
    .forEach((th, i) =>
      Object.assign(th, { offsetWidth: i === 0 ? 64 : 144, offsetLeft: i === 0 ? 0 : 64 + (i - 1) * 144 }),
    );
  await act(async () => measure());
  return scrollTo;
}

it("says which teams are in view, and moves to the ones that are not", async () => {
  await mount(<BoardView {...boardProps()} seats={twelve} />);
  // Half of team 9 is in view too, and it must not be passed over.
  const next = await layOut(64 + 144 * 8.5, 0);
  expect(text()).toContain("Teams 1 to 8 of 12");
  expect(spoken(button("Previous teams"))).toBe("Previous teams");
  expect(button("Previous teams").getAttribute("aria-disabled")).toBe("true");
  await click(button("Next teams"));
  expect(next).toHaveBeenCalledWith({ left: 144 * 8, behavior: expect.any(String) });
  const previous = await layOut(64 + 144 * 8, 144 * 4);
  expect(text()).toContain("Teams 5 to 12 of 12");
  expect(button("Next teams").getAttribute("aria-disabled")).toBe("true");
  await click(button("Next teams"));
  expect(previous).not.toHaveBeenCalled();
  await click(button("Previous teams"));
  expect(previous).toHaveBeenCalledWith({ left: 0, behavior: expect.any(String) });
});

it("says nothing when every team fits, or in the list", async () => {
  await mount(<BoardView {...boardProps()} seats={twelve} />);
  await layOut(64 + 144 * 12, 0);
  expect(hasButton("Next teams")).toBe(false);
  await layOut(400, 0);
  expect(hasButton("Next teams")).toBe(true);
  await click(button("List"));
  expect(hasButton("Next teams")).toBe(false);
});
