/** The picker alone: when an answer is reported, in its two modes. */

import { fakeDocument, fakeWindow, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import "@/components/game-plan-choices/_select-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { PlayerPicker } = await import("./player-picker");

const options = [
  { playerId: "a", label: "Justin Jefferson", group: "Mine" },
  { playerId: "b", label: "Bo Nix", group: "Mine" },
  { playerId: "c", label: "Bo Melton", group: "Mine" },
];
const onChange = vi.fn();
// React asks for the selection on a key press in a text box.
Object.assign(fakeWindow, { getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }) });
let root: ReturnType<typeof createRoot>;
let container: FakeElement;
const mount = async (over: object = {}) => {
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <PlayerPicker label="Players" filterLabel="Find a player" hint="" options={options} value="" onChange={onChange} clearFilterOnChange {...over} />,
    ),
  );
};
const select = () => container.querySelector("select")!;
const filter = () => container.querySelector("input")!;
const addButton = () => container.querySelectorAll("button").find((b) => b.textContent === "Add to my list")!;
const pick = (value: string) =>
  act(async () => {
    Object.assign(select(), { value });
    select().dispatchEvent(new FakeEvent("change"));
  });
const type = (text: string) =>
  act(async () => {
    // The prototype's setter, as a keystroke would: React watches the node's own.
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(filter(), text);
    filter().dispatchEvent(new FakeEvent("input"));
  });
const enter = () => act(async () => void filter().dispatchEvent(new FakeEvent("keydown", { key: "Enter" })));
const click = (el: FakeElement) => act(async () => void el.dispatchEvent(new FakeEvent("click", { button: 0 })));
/** React puts the choice on the options, as a browser would show it. */
const showing = () => container.querySelectorAll("option").find((o) => (o as unknown as { selected?: boolean }).selected)?.getAttribute("value");

beforeEach(() => onChange.mockReset());
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  fakeDocument.activeElement = fakeDocument.body;
});

describe("with an Add button", () => {
  beforeEach(() => mount({ addButtonName: "to my list", anyLabel: "Choose a player" }));

  it("reports nothing as the list is arrowed through, then the one name Add is pressed on", async () => {
    for (const id of ["a", "b", "c"]) await pick(id);
    expect(onChange).not.toHaveBeenCalled();
    await click(addButton());
    expect(onChange.mock.calls).toEqual([["c"]]);
    await click(addButton());
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("asks for a name, on the list, when Add is pressed with none", async () => {
    await click(addButton());
    expect(onChange).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(select());
    const said = select().getAttribute("aria-describedby")!.split(" ").at(-1)!;
    expect(fakeDocument.getElementById(said)?.textContent).toBe("Pick a name in the list first, then press Add.");
    await pick("a");
    expect(container.textContent).not.toContain("Pick a name in the list first");
  });

  it("adds a single match on Enter, stays in the box and leaves the announcing to the caller", async () => {
    await type("jeff");
    filter().focus();
    await enter();
    expect(onChange.mock.calls).toEqual([["a"]]);
    expect(fakeDocument.activeElement).toBe(filter());
    expect(container.querySelector('[role="status"]')!.textContent).not.toContain("selected");
  });

  it("moves to the list on Enter with several matches, adding nothing", async () => {
    await type("bo");
    await enter();
    expect(onChange).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(select());
  });

  it("adds from a match button", async () => {
    await type("nix");
    await click(container.querySelectorAll("li")[0].querySelector("button")!);
    expect(onChange.mock.calls).toEqual([["b"]]);
  });

  it("names its own empty option when nothing matches", async () => {
    await type("zzz");
    expect(container.textContent).toContain("Only the Choose a player option is left in the list.");
  });
});

describe("a list that holds more than players", () => {
  it("counts and names what it holds", async () => {
    await mount({ noun: { one: "player or pick", many: "players and picks" }, describedBy: "why" });
    expect(container.textContent).toContain("3 players and picks in the list.");
    expect(container.querySelector('[role="group"]')!.getAttribute("aria-describedby")).toBe("why");
    await type("nix");
    expect(container.textContent).toContain("1 of 3 players and picks matches.");
    await type("zzz");
    expect(container.textContent).toContain("No players and picks match that.");
  });
});

describe("without one, as Trade Ideas uses it", () => {
  beforeEach(() => mount());

  it("reports each change of the list at once and has no Add button", async () => {
    await pick("a");
    expect(onChange.mock.calls).toEqual([["a"]]);
    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(showing() ?? "").toBe("");
  });

  it("takes a single match on Enter, says so and moves to the list", async () => {
    await type("jeff");
    await enter();
    expect(onChange.mock.calls).toEqual([["a"]]);
    expect(fakeDocument.activeElement).toBe(select());
    expect(container.querySelector('[role="status"]')!.textContent).toBe("Justin Jefferson selected. Moving to the list.");
  });
});
