import "@/app/tools/trade-calculator/characterization-dom";
import { active, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button } from "./draft/draft-fixtures";
import { useRowFocusKeeper } from "./use-row-focus-keeper";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let setIds: (ids: string[]) => void;
let ignore: (id: string) => void;
const gone = vi.fn();

function List({
  hidden = false,
  control = "queue",
}: {
  hidden?: boolean;
  control?: string;
}) {
  const [ids, set] = useState(["a", "b", "c"]);
  setIds = set;
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLButtonElement>(null);
  ignore = useRowFocusKeeper({ containerRef: box, ids, fallbackRef: heading, onRowGone: gone }).ignore;
  return (
    <div hidden={hidden}>
      <button ref={heading} type="button">
        heading
      </button>
      <div ref={box}>
        {ids.map((id) => (
          <span key={id}>
            <button type="button" data-row-id={id} data-row-control={control}>
              {id}
            </button>
            {control === "draft" && (
              <button type="button" data-row-id={id} data-row-control="name">
                {`name ${id}`}
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A removed node keeps focus in the fake DOM, so drop it as a browser would. */
async function remove(ids: string[], focused: string) {
  const el = button(focused);
  await act(async () => {
    setIds(ids);
    el.ownerDocument!.activeElement = el.ownerDocument!.body;
  });
  await tick();
}

it("moves to the row now at that place, then the last, then the fallback", async () => {
  await mount(<List />);
  await act(async () => button("b").focus());
  await remove(["a", "c"], "b");
  expect(active()).toBe(button("c"));
  expect(gone).toHaveBeenLastCalledWith("b");
  await remove(["a"], "c");
  expect(active()).toBe(button("a"));
  await remove([], "a");
  expect(active()).toBe(button("heading"));
});

it("leaves an own removal and a hidden view alone", async () => {
  gone.mockClear();
  await mount(<List />);
  await act(async () => button("b").focus());
  ignore("b");
  await remove(["a", "c"], "b");
  expect(active().nodeName).toBe("BODY");
  await unmount();
  await mount(<List hidden />);
  await act(async () => button("b").focus());
  await remove(["a", "c"], "b");
  expect(active().nodeName).toBe("BODY");
  expect(gone).not.toHaveBeenCalled();
});

let setDialog: (open: boolean) => void;

function WithDialog() {
  const [open, set] = useState(false);
  setDialog = set;
  return (
    <>
      <List />
      {open && (
        <div role="dialog" aria-modal="true">
          <button type="button">inside</button>
        </div>
      )}
    </>
  );
}

it("waits for a dialog to close before moving from a row that went", async () => {
  gone.mockClear();
  await mount(<WithDialog />);
  await act(async () => button("b").focus());
  await act(async () => setDialog(true));
  await act(async () => button("inside").focus());
  await act(async () => setIds(["a", "c"]));
  expect(active()).toBe(button("inside"));
  expect(gone).not.toHaveBeenCalled();
  const inside = button("inside");
  await act(async () => {
    setDialog(false);
    setIds(["a", "c", "d"]);
    inside.ownerDocument!.activeElement = inside.ownerDocument!.body;
  });
  expect(active()).toBe(button("c"));
  expect(gone).toHaveBeenCalledWith("b");
});

it("lands on the next row's name, never on its Draft", async () => {
  await mount(<List control="draft" />);
  await act(async () => button("b").focus());
  await remove(["a", "c"], "b");
  expect(active()).toBe(button("name c"));
});
