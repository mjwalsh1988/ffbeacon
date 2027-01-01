import "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  mount,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BoardPicker,
  boardImportLine,
  type BoardPickerProps,
  type StaffBoardPickerRow,
} from "./board-picker";
import { button, hasButton, tags, text } from "./draft-fixtures";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));
vi.mock("next/link", () => ({
  default: ({ children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...rest}>{children}</a>
  ),
}));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const row: StaffBoardPickerRow = {
  boardId: "b1",
  name: "Michael's Rankings",
  formatName: "Superflex",
  scope: "overall",
  playerCount: 240,
  updatedAt: "2026-12-28T15:00:00Z",
  mismatch: null,
  publisher: { name: "Sam", badge: null },
};
const second: StaffBoardPickerRow = {
  ...row,
  boardId: "b2",
  name: "Running backs",
  formatName: null,
  scope: "RB",
  playerCount: null,
  mismatch: "Ranks only running backs",
};
const use = vi.fn(async () => ({ skippedPlayers: 4 }));
const back = vi.fn();
const done = vi.fn();
const h = (tag: string) => tags(tag)[0];

describe("BoardPicker", () => {
  it("focuses its heading and names the publisher beside a staff label", async () => {
    await mount(
      <BoardPicker
        kind="staff"
        mode="list"
        rows={[row, second]}
        inUseBoardId={null}
        onUse={use}
        onBack={back}
        onDone={done}
      />,
    );
    expect(active()).toBe(h("h4"));
    expect(accessibleName(h("h4"))).toBe("Choose a board");
    const first = button("Use this board Michael's Rankings");
    expect(description(first)).toContain("By Sam. Superflex. All positions. 240 players.");
    expect(description(first)).toContain("Updated December 28, 2026.");
    expect(text()).toContain("No format set. Running backs. Player count not available.");
    expect(text()).toContain("Ranks only running backs");
    await click(button("Back to orders"));
    expect(back).toHaveBeenCalled();
  });

  it("uses a board, says what was left out and marks it in use", async () => {
    function Harness() {
      const [inUse, setInUse] = useState<string | null>(null);
      return (
        <BoardPicker
          kind="mine"
          mode="setup"
          rows={[row]}
          inUseBoardId={inUse}
          onUse={async (id) => {
            setInUse(id);
            return { skippedPlayers: 4 };
          }}
          onBack={back}
          onDone={done}
        />
      );
    }
    await mount(<Harness />);
    expect(tags("h3")).toHaveLength(1);
    expect(hasButton("Refresh from my board Michael's Rankings")).toBe(false);
    await click(button("Use this board Michael's Rankings"));
    const line = "Your list follows Michael's Rankings. 4 players on it are not in this draft.";
    expect(said).toEqual([line]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain(line);
    expect(text()).toContain("In use");
    const refresh = button("Refresh from my board Michael's Rankings");
    expect(description(refresh)).toBe("Copies your latest changes into this room.");
    await click(refresh);
    expect(text()).toContain(line);
    expect(done).toHaveBeenCalledTimes(1);
  });

  const mine = (props: { onUse: BoardPickerProps["onUse"] }) => (
    <BoardPicker
      kind="mine"
      mode="tray"
      rows={[row]}
      inUseBoardId={null}
      onBack={back}
      onDone={done}
      {...props}
    />
  );
  const NOT_CHANGED = "Your list order did not change. Try again.";

  it.each([
    ["false", async () => false as const, NOT_CHANGED],
    ["rejected", () => Promise.reject(new Error("offline")), NOT_CHANGED],
    ["the server's words", async () => ({ problem: "That board is gone." }), "That board is gone."],
  ])("says and shows a failed import: %s", async (_, answer, line) => {
    done.mockClear();
    await mount(mine({ onUse: answer }));
    await click(button("Use this board Michael's Rankings"));
    expect(said).toEqual([line]);
    expect(text()).toContain(line);
    expect(done).not.toHaveBeenCalled();
  });

  it.each(["closed", "left"])("does not call done when the picker was %s", async (how) => {
    done.mockClear();
    let settle = () => {};
    let close = () => {};
    function Harness() {
      const [open, setOpen] = useState(true);
      close = () => setOpen(false);
      return (
        <>
          <button type="button">elsewhere</button>
          {open &&
            mine({
              onUse: () => new Promise((yes) => (settle = () => yes({ skippedPlayers: 0 }))),
            })}
        </>
      );
    }
    await mount(<Harness />);
    await click(button("Use this board Michael's Rankings"));
    if (how === "closed") await act(async () => close());
    await act(async () => button("elsewhere").focus());
    await act(async () => settle());
    expect(said).toEqual(["Your list follows Michael's Rankings."]);
    expect(done).not.toHaveBeenCalled();
  });

  it("announces boards that arrive after it opened, once", async () => {
    let load = (_: StaffBoardPickerRow[]) => {};
    function Harness({ kind }: { kind: "mine" | "staff" }) {
      const [rows, setRows] = useState<StaffBoardPickerRow[] | null>(null);
      load = setRows;
      return (
        <BoardPicker
          kind={kind}
          mode="list"
          rows={rows}
          inUseBoardId={null}
          onUse={use}
          onBack={back}
          onDone={done}
        />
      );
    }
    await mount(<Harness kind="staff" />);
    await act(async () => load([row, second]));
    await act(async () => load([row]));
    expect(said).toEqual(["2 boards."]);
    await unmount();
    said.length = 0;
    await mount(<Harness kind="mine" />);
    await act(async () => load([]));
    expect(said).toEqual(["You have no ranking boards yet."]);
  });

  it("names a staff board's publisher in what it says", async () => {
    await mount(
      <BoardPicker
        kind="staff"
        mode="list"
        rows={[row, { ...second, publisher: { name: "", badge: null } }]}
        inUseBoardId="b1"
        onUse={use}
        onBack={back}
        onDone={done}
      />,
    );
    expect(text()).not.toContain("Running backs");
    expect(tags("ul")[0].getAttribute("aria-labelledby")).toBe(h("h4").getAttribute("id"));
    const inUse = button("Use this board Michael's Rankings, in use");
    expect(description(inUse)).not.toContain("In use");
    await click(inUse);
    expect(said).toEqual([
      "Your list follows Michael's Rankings by Sam. 4 players on it are not in this draft.",
    ]);
  });

  it("moves focus to the next row when the focused board goes", async () => {
    let drop = () => {};
    function Harness() {
      const [rows, setRows] = useState([row, second]);
      drop = () => setRows([second]);
      return (
        <BoardPicker
          kind="staff"
          mode="list"
          rows={rows}
          inUseBoardId={null}
          onUse={use}
          onBack={back}
          onDone={done}
        />
      );
    }
    await mount(<Harness />);
    await act(async () => {
      button("Use this board Michael's Rankings").focus();
    });
    const focused = button("Use this board Michael's Rankings");
    await act(async () => {
      drop();
      focused.ownerDocument!.activeElement = focused.ownerDocument!.body;
    });
    expect(active()).toBe(button("Use this board Running backs"));
  });

  it("words the empty, loading and failed states apart", async () => {
    const base = { mode: "list" as const, inUseBoardId: null, onUse: use, onBack: back, onDone: done };
    await mount(<BoardPicker kind="mine" rows={[]} {...base} />);
    expect(text()).toContain("You have no ranking boards yet.");
    expect(accessibleName(h("a"))).toBe("Make one in Beacon Ranker (opens in a new tab)");
    await unmount();
    await mount(<BoardPicker kind="staff" rows={[]} {...base} />);
    expect(text()).toContain("No staff boards are shared right now.");
    await unmount();
    await mount(<BoardPicker kind="mine" rows={null} {...base} />);
    expect(text()).toContain("Loading boards.");
    await unmount();
    await mount(<BoardPicker kind="mine" rows={null} problem="Could not load." {...base} />);
    expect(text()).toContain("Could not load.");
    expect(text()).not.toContain("Loading boards.");
  });

  it("counts one skipped player in the singular", () => {
    expect(boardImportLine("A", 1)).toBe("Your list follows A. 1 player on it is not in this draft.");
    expect(boardImportLine("A", 0)).toBe("Your list follows A.");
  });
});
