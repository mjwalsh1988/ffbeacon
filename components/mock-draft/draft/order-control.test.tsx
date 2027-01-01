import "@/app/tools/trade-calculator/characterization-dom";
import {
  active,
  click,
  description,
  fire,
  mount,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, hasButton, tags, text } from "./draft-fixtures";
import {
  OrderControl,
  orderName,
  type OrderControlProps,
} from "./order-control";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const onChoose = vi.fn();
const props: OrderControlProps = {
  mode: "list",
  choice: { id: "values", formatSlug: null },
  onChoose,
  sourceName: "FF Beacon",
  formats: [{ slug: "f", displayName: "Superflex" }],
  roomFormat: { slug: "f", displayName: "Superflex" },
  adpAsOf: "2026-12-01",
  boardAccess: false,
  boardName: null,
  mineSlot: (close) => (
    <button type="button" onClick={close}>
      Not now
    </button>
  ),
  staffSlot: () => null,
};

it("opens, chooses an order, closes and returns focus", async () => {
  await mount(<OrderControl {...props} />);
  const toggle = button("Order: FF Beacon rankings");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  await click(toggle);
  expect(text()).toContain("Last changed December 1, 2026.");
  expect(text()).toContain("Changes your list only. The room stays Superflex.");
  await click(button("A to Z"));
  expect(onChoose).toHaveBeenCalledWith({ id: "name" });
  expect(said).toContain("Your list is in A to Z order.");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(active()).toBe(toggle);
});

it("closes on Escape", async () => {
  await mount(<OrderControl {...props} />);
  const toggle = button("Order: FF Beacon rankings");
  await click(toggle);
  const group = tags("div").find((d) => d.getAttribute("role") === "group")!;
  await fire(group, "keydown", { key: "Escape" });
  expect(group.hasAttribute("hidden")).toBe(true);
  expect(active()).toBe(toggle);
});

it("locks board rows without access and never changes the order", async () => {
  onChoose.mockClear();
  await mount(<OrderControl {...props} mode="setup" />);
  expect(hasButton("Order: FF Beacon rankings")).toBe(false);
  const mine = button("My rankings Beacon Plus");
  expect(mine.hasAttribute("aria-pressed")).toBe(false);
  expect(mine.hasAttribute("aria-disabled")).toBe(false);
  await click(mine);
  expect(mine.getAttribute("aria-expanded")).toBe("true");
  expect(said).toContain("Beacon Plus offer. Your list order has not changed.");
  await click(button("Not now"));
  expect(active()).toBe(mine);
  expect(onChoose).not.toHaveBeenCalled();
});

it("marks the board in use and keeps it without access to a date", async () => {
  await mount(
    <OrderControl
      {...props}
      mode="setup"
      adpAsOf={null}
      boardAccess
      choice={{ id: "my_board", boardId: "b" }}
      boardName="My startup board"
      error="Your list order did not change. Try again."
    />,
  );
  expect(text()).not.toContain("Last changed");
  expect(text()).toContain("In use");
  expect(text()).toContain("Your list order did not change. Try again.");
  const inUse = button("My rankings, choose a board In use");
  expect(description(inUse)).toBe(
    "One of your Beacon Ranker boards.My startup board",
  );
});

const NOT_SAVED = "Your list order did not change. Try again.";
const FORMATS = [
  { slug: "f", displayName: "Superflex" },
  { slug: "p", displayName: "1QB PPR" },
];

it("says a failed or rejected change, and shows it with the panel closed", async () => {
  for (const answer of [
    () => false,
    () => Promise.reject(new Error("offline")),
  ]) {
    said.length = 0;
    await mount(<OrderControl {...props} onChoose={answer} />);
    await click(button("Order: FF Beacon rankings"));
    await click(button("A to Z"));
    expect(said).toEqual([NOT_SAVED]);
    const line = tags("p").find((p) => p.textContent === NOT_SAVED)!;
    for (let node = line.parentNode; node; node = node.parentNode) {
      expect((node as typeof line).hasAttribute?.("hidden") ?? false).toBe(
        false,
      );
    }
    await unmount();
  }
});

function Formats({ saved }: { saved: (choice: unknown) => void }) {
  const [choice, setChoice] = useState<OrderControlProps["choice"]>(
    props.choice,
  );
  return (
    <OrderControl
      {...props}
      formats={FORMATS}
      choice={choice}
      onChoose={(next) => {
        saved(next);
        setChoice(next);
      }}
    />
  );
}

it("names the chosen rankings format and keeps it on a second press", async () => {
  const saved = vi.fn();
  await mount(<Formats saved={saved} />);
  await click(button("Order: FF Beacon rankings"));
  const select = tags("select")[0];
  await act(async () => {
    Object.assign(select, { value: "p" });
  });
  await fire(select, "change");
  await tick();
  expect(said).toContain("Your list is in FF Beacon rankings, 1QB PPR order.");
  expect(button("Order: FF Beacon rankings, 1QB PPR")).toBeTruthy();
  await click(button("FF Beacon rankings"));
  expect(saved).toHaveBeenLastCalledWith({ id: "values", formatSlug: "p" });
  expect(orderName(props.choice, "X", null)).toBe("X rankings");
});

it("shows both tags on a board in use without access, and FF Beacon staff", async () => {
  await mount(
    <OrderControl
      {...props}
      mode="setup"
      sourceName="Other"
      choice={{ id: "my_board", boardId: "b" }}
    />,
  );
  expect(button("My rankings Beacon Plus In use")).toBeTruthy();
  expect(text()).toContain("A board shared by FF Beacon staff.");
});

it("lets a slot close the whole panel and focus the order button", async () => {
  await mount(
    <OrderControl
      {...props}
      boardAccess
      mineSlot={(_, done) => (
        <button type="button" onClick={done}>
          Use this board
        </button>
      )}
    />,
  );
  const toggle = button("Order: FF Beacon rankings");
  await click(toggle);
  await click(button("My rankings, choose a board"));
  await click(button("Use this board"));
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(active()).toBe(toggle);
});

it("says so when the ADP date could not be read", async () => {
  await mount(<OrderControl {...props} mode="setup" adpAsOf={null} adpUnread />);
  expect(text()).toContain("The date it last changed did not load.");
});
