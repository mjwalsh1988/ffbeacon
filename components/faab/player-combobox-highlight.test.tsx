/** The highlight starts on no option and never carries over to a new search. */
import "@/app/tools/trade-calculator/characterization-dom";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allByRole,
  byRole,
  fire,
  mount,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { PlayerCombobox, type FaabPlayer } from "./player-combobox";

const players = ["Pat One", "Pat Two", "Pat Three", "Pat Four"].map(
  (name, i) => ({ slug: `p${i}`, name, position: "WR", team: null, overall_rank: i + 1 }) as FaabPlayer,
);
const picked = vi.fn();
// react-dom reads the selection on a key press.
Object.assign(window, {
  getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }),
});

function Harness() {
  const [query, setQuery] = useState("");
  return (
    <PlayerCombobox
      players={players}
      query={query}
      onQueryChange={setQuery}
      selected={null}
      onSelect={(p) => p && picked(p.name)}
      formatName="PPR"
    />
  );
}

const press = (key: string) => fire(byRole("combobox"), "keydown", { key });
const activeId = () => byRole("combobox").getAttribute("aria-activedescendant");

beforeEach(async () => {
  vi.useFakeTimers();
  picked.mockReset();
  await mount(<Harness />);
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("the FAAB player box highlight", () => {
  it("lands the first Down press on the first player", async () => {
    await type(byRole("combobox"), "pat");
    expect(activeId()).toBeNull();
    await press("ArrowDown");
    expect(activeId()).toMatch(/-opt-0$/);
    const painted = allByRole("option").filter((o) =>
      o.getAttribute("class")?.includes("ss-option-active"),
    );
    expect(painted.map((o) => o.getAttribute("id"))).toEqual([activeId()]);
    await press("Enter");
    expect(picked).toHaveBeenCalledWith("Pat One");
  });

  it("is dropped when the name is retyped, so Enter picks nobody", async () => {
    await type(byRole("combobox"), "pat");
    for (let i = 0; i < 4; i++) await press("ArrowDown");
    expect(activeId()).toMatch(/-opt-3$/);
    await type(byRole("combobox"), "pa");
    expect(activeId()).toBeNull();
    await press("Enter");
    expect(picked).not.toHaveBeenCalled();
  });

  it("is dropped when focus leaves the box", async () => {
    await type(byRole("combobox"), "pat");
    for (let i = 0; i < 4; i++) await press("ArrowDown");
    await fire(byRole("combobox"), "focusout", { relatedTarget: null });
    expect(byRole("combobox").getAttribute("aria-expanded")).toBe("false");
    await fire(byRole("combobox"), "focusin");
    expect(byRole("combobox").getAttribute("aria-expanded")).toBe("true");
    expect(activeId()).toBeNull();
    await press("Enter");
    expect(picked).not.toHaveBeenCalled();
  });

  it("is dropped after a pick", async () => {
    await type(byRole("combobox"), "pat");
    await press("ArrowUp");
    await press("Enter");
    expect(picked).toHaveBeenLastCalledWith("Pat Four");
    await press("ArrowDown");
    expect(activeId()).toMatch(/-opt-0$/);
  });
});
