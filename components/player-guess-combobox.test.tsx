// First: installs the in-memory DOM that react-dom reads when it loads.
import "@/app/tools/trade-calculator/characterization-dom";
import {
  allByRole,
  byId,
  byRole,
  fire,
  mount,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  MAX_OPTIONS,
  PlayerGuessCombobox,
  applySearchOutcome,
  comboboxKeyAction,
  firstSelectableIndex,
  optionTone,
  type SearchPlayerResult,
} from "./player-guess-combobox";

const r = (id: string): SearchPlayerResult => ({ id, name: id, position: "WR", team: "KC", sleeperId: null });
const results = [r("a"), r("b"), r("c")];

describe("player guess combobox", () => {
  it("renders results after the injected search resolves, capped at 8", () => {
    const many = Array.from({ length: 12 }, (_, i) => r(`p${i}`));
    const next = applySearchOutcome({ results: [], phase: "loading" }, { ok: true, results: many });
    expect(next.phase).toBe("ok");
    expect(next.results).toHaveLength(MAX_OPTIONS);
  });

  it("skips a ruled-out option with the arrow keys", () => {
    const ruledOut = new Set(["b"]);
    expect(comboboxKeyAction("ArrowDown", { open: true, activeIdx: 0, results, ruledOut })).toEqual({
      type: "move",
      index: 2,
    });
    expect(comboboxKeyAction("ArrowUp", { open: true, activeIdx: 2, results, ruledOut })).toEqual({
      type: "move",
      index: 0,
    });
    expect(firstSelectableIndex(results, new Set(["a"]))).toBe(1);
  });

  it("commits on Enter only for an open, selectable option", () => {
    expect(comboboxKeyAction("Enter", { open: true, activeIdx: 1, results, ruledOut: new Set() })).toEqual({
      type: "commit",
      index: 1,
    });
    expect(comboboxKeyAction("Enter", { open: false, activeIdx: 1, results, ruledOut: new Set() }).type).toBe("none");
    expect(comboboxKeyAction("Enter", { open: true, activeIdx: 1, results, ruledOut: new Set(["b"]) }).type).toBe(
      "none",
    );
  });

  it("closes on Escape when open", () => {
    expect(comboboxKeyAction("Escape", { open: true, activeIdx: 0, results, ruledOut: new Set() }).type).toBe("close");
    expect(comboboxKeyAction("Escape", { open: false, activeIdx: 0, results, ruledOut: new Set() }).type).toBe("none");
  });

  it("sets no text color inside the ink-filled highlighted option", () => {
    const active = optionTone(true, false);
    expect(active.row).toContain("ss-option-active");
    expect(active.meta).toBe("");
  });

  it("paints no ink text on the name or position of the highlighted row", async () => {
    vi.useFakeTimers();
    try {
      await mount(
        createElement(PlayerGuessCombobox, {
          disabled: false,
          ruledOutIds: [],
          label: "Guess",
          helpText: "Type a name",
          debounceMs: 1,
          minLength: 2,
          showTeamLogos: false,
          search: async () => ({ ok: true as const, results }),
          onSelect: () => {},
        }),
      );
      await type(byRole("combobox"), "ab");
      await tick();
      const selected = allByRole("option").find((o) => o.getAttribute("aria-selected") === "true")!;
      const text = selected.all().find((el) => el.getAttribute("class")?.includes("truncate"))!;
      expect(text.textContent).toContain("a");
      const classes = [text, ...text.all()].flatMap((el) => (el.getAttribute("class") ?? "").split(" "));
      expect(classes.filter((c) => c.startsWith("text-ink"))).toEqual([]);
    } finally {
      await unmount();
      vi.useRealTimers();
    }
  });

  it("keeps the quieter position line on options that are not highlighted", () => {
    expect(optionTone(false, false).meta).toBe("text-ink-subtle");
    const ruledOut = optionTone(true, true);
    expect(ruledOut.row).not.toContain("ss-option-active");
    expect(ruledOut.meta).toBe("text-ink-subtle");
  });

  it("keeps prior results on screen on a rate_limited answer", () => {
    const next = applySearchOutcome({ results, phase: "loading" }, { ok: false, code: "rate_limited" });
    expect(next).toEqual({ results, phase: "rate_limited" });
  });

  it("clears results on any other failure", () => {
    expect(applySearchOutcome({ results, phase: "loading" }, { ok: false, code: "server_error" })).toEqual({
      results: [],
      phase: "error",
    });
  });
});

describe("player guess combobox while the list is old or limited", () => {
  const press = async (key: string) => fire(byRole("combobox"), "keydown", { key });
  const start = async (
    search: (q: string) => Promise<{ ok: true; results: SearchPlayerResult[] } | { ok: false; code: string }>,
    onSelect: (p: SearchPlayerResult) => void = () => {},
  ) => {
    vi.useFakeTimers();
    await mount(
      createElement(PlayerGuessCombobox, {
        disabled: false,
        ruledOutIds: [],
        label: "Guess",
        helpText: "Type a name",
        debounceMs: 100,
        minLength: 2,
        showTeamLogos: false,
        search,
        onSelect,
      }),
    );
  };
  const stop = async () => {
    await unmount();
    vi.useRealTimers();
  };
  const status = () => allByRole("combobox")[0].getAttribute("aria-describedby")!.split(" ")[1];

  it("ignores Enter while the results answer earlier text", async () => {
    // React reads the selection on a key event; the in-memory DOM has none.
    Object.assign(window, { getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }) });
    const onSelect = vi.fn();
    await start(async () => ({ ok: true, results }), onSelect);
    try {
      await type(byRole("combobox"), "ab");
      await tick(150);
      await type(byRole("combobox"), "abc");
      await press("Enter");
      expect(onSelect).not.toHaveBeenCalled();
      await tick(150);
      await press("Enter");
      expect(onSelect).toHaveBeenCalledWith(results[0]);
    } finally {
      await stop();
    }
  });

  it("tries a rate limited search twice more, then says to change the text", async () => {
    const search = vi.fn(async () => ({ ok: false as const, code: "rate_limited" }));
    await start(search);
    try {
      await type(byRole("combobox"), "ab");
      await tick(150);
      expect(byId(status())!.textContent).toBe("Hold on, searching soon");
      await tick(2000);
      await tick(4000);
      expect(search).toHaveBeenCalledTimes(3);
      expect(byId(status())!.textContent).toBe("Too many searches. Change the text to try again.");
      await tick(30_000);
      expect(search).toHaveBeenCalledTimes(3);
    } finally {
      await stop();
    }
  });
});
