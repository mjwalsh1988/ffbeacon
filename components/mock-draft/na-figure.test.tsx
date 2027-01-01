import {
  FakeElement,
  FakeEvent,
  fakeDocument,
  fakeWindow,
} from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, all, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
// The window frames the slide up dialog asks for.
import "./room/room-test-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beatRateNote } from "@/lib/mock-draft/stat-words";
import { compareRows } from "@/lib/mock-draft/compare-rows";
import type { DrafterStats } from "@/lib/mock-draft/types";
import { player } from "./draft/draft-fixtures";
import { TrayRow } from "./board/tray-row";
import { AvailableRow } from "./draft/available-row";
import { CompareDialog } from "./draft/compare-dialog";
import { DraftConfirm } from "./draft/draft-confirm";
import { StatCells } from "./player-parts";

vi.mock("./room-announcer", () => ({
  useRoomAnnouncer: () => ({ polite: () => {}, assertive: () => {} }),
  AnnouncerOutlet: () => null,
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const base: DrafterStats = {
  season: 2026,
  positionFinish: 3,
  pointsPerGame: 12,
  totalPoints: 100,
  beatRate: null,
  missingReason: null,
};
const reasons: [string, DrafterStats | null][] = [
  ["fewer than 4 games", base],
  ["rookie", { ...base, missingReason: "rookie" }],
  ["did not play", { ...base, missingReason: "did_not_play" }],
];

// The whole page, as the dialogs are drawn outside the mounted box.
const everything = () => fakeDocument.body.all();
const naButtons = () =>
  everything().filter((el) => el.nodeName === "BUTTON" && el.childNodes[0]?.textContent === "N/A");
const spokenName = (stats: DrafterStats | null) => `N/A. ${beatRateNote(stats)}`;
const classes = (el: FakeElement) => (el.getAttribute("class") ?? "").split(" ");
const row = (stats: DrafterStats) => {
  const entry = player(1, { stats });
  return { key: "p:1", entry, order: 1, approxPlace: 1, boardTier: null, draftable: true, name: entry.name };
};
const drawTableRow = (stats: DrafterStats) =>
  mount(
    <table>
      <tbody>
        <AvailableRow
          row={row(stats) as never}
          mark={undefined}
          queued={false}
          canQueue={false}
          actions={false}
          blockedBy={undefined}
          lineId="l"
          topValue={1000}
          aboveDrop={undefined}
          columns={6}
          word="Draft"
          allowed
          busy={false}
          reasonId="r"
          onDraft={() => {}}
          onBlocked={() => {}}
          onToggleQueue={() => {}}
          onNotYet={() => {}}
        />
      </tbody>
    </table>,
  );

describe("a missing beat rate in a tight cell", () => {
  it.each(reasons)("says N/A and its reason as the name on the stacked line: %s", async (_, stats) => {
    await mount(createElement(StatCells, { stats, position: "QB", rowId: "p:1" }));
    const [na] = naButtons();
    expect(naButtons()).toHaveLength(1);
    // "N/A" is one text node, and the reason is hidden text in the same name, said once.
    expect(na.getAttribute("aria-label")).toBeNull();
    expect(na.getAttribute("aria-describedby")).toBeNull();
    expect(accessibleName(na)).toBe(spokenName(stats));
    expect((na.childNodes[1] as FakeElement).getAttribute("class")).toBe("sr-only");
    expect(all()[0].textContent.split(beatRateNote(stats)!)).toHaveLength(2);
    expect(na.getAttribute("data-row-control")).toBe("beat-line");
    expect(na.getAttribute("class")).toContain("before:h-11 before:w-11");
  });

  it("shows N/A in the table cell and the stacked copy under the name", async () => {
    await drawTableRow(base);
    expect(naButtons().map((el) => el.getAttribute("data-row-control"))).toEqual(["beat-line", "beat"]);
    for (const na of naButtons()) expect(accessibleName(na)).toBe(spokenName(base));
    // Only the stacked copy sits right under other controls.
    const [stacked, cell] = naButtons();
    expect(classes(stacked)).toEqual(expect.arrayContaining(["before:top-0", "before:translate-y-0"]));
    expect(classes(stacked)).not.toContain("before:top-1/2");
    expect(classes(cell)).toEqual(expect.arrayContaining(["before:top-1/2", "before:-translate-y-1/2"]));
  });

  it("leaves a real figure as it was", async () => {
    await mount(createElement(StatCells, { stats: { ...base, beatRate: 0.62 }, position: "QB" }));
    expect(naButtons()).toHaveLength(0);
    expect(all()[0].textContent).toContain("62% beat rate");
  });

  it("gives the compare table N/A and the reason, and no reason to a figure", () => {
    const rows = compareRows({
      entries: [player(1, { stats: base }), player(2)],
      sourceName: "FF Beacon",
      teams: 12,
      team: null,
      draftedWords: () => null,
    });
    const [missing, real] = rows.find((row) => row.key === "beat")!.cells;
    expect(missing).toMatchObject({ text: "N/A", note: beatRateNote(base) });
    expect(real.text).toBe("62%");
    expect(real.note).toBeUndefined();
  });
});

describe("a rookie or a missed season", () => {
  const phrases: [DrafterStats, string, string][] = [
    [{ ...base, missingReason: "rookie" }, "Rookie, no games yet", "Rookie"],
    [{ ...base, missingReason: "did_not_play" }, "Did not play in 2026", "Missed 2026"],
  ];
  const phrase = (words: string) => all().find((el) => el.nodeName === "SPAN" && el.textContent === words)!;

  it.each(phrases)("keeps the phrase beside the figure: %#", async (stats, words) => {
    await mount(createElement(StatCells, { stats, position: "QB" }));
    expect(classes(phrase(words))).toEqual(["col-span-2", "col-start-1", "row-start-1"]);
    await unmount();
    await mount(createElement(StatCells, { stats, position: "QB", lead: "Value" }));
    expect(classes(phrase(words))).toEqual(["col-start-2", "row-start-1", "sm:col-span-2"]);
  });

  it("leaves any other phrase on a line of its own", async () => {
    await mount(createElement(StatCells, { stats: { ...base, positionFinish: null }, position: "QB" }));
    expect(classes(phrase("Finish not available"))).toEqual(["col-span-full"]);
  });

  it.each(phrases)("has a short finish in the wide table: %#", async (stats, _, short) => {
    await drawTableRow(stats);
    expect(all().some((el) => el.nodeName === "TD" && el.textContent === short)).toBe(true);
  });
});

describe("the other places with an N/A", () => {
  const twoGames: DrafterStats = { ...base, weekly: [2, -3] };
  const lines = () => everything().filter((el) => el.getAttribute("data-beat-line") !== null);

  it("keeps the weekly line of two graded games on the stacked line", async () => {
    await mount(createElement(StatCells, { stats: twoGames, position: "QB" }));
    expect(naButtons()).toHaveLength(1);
    expect(lines()).toHaveLength(1);
  });

  it("shows N/A and the line in the compare dialog", async () => {
    await mount(
      <CompareDialog
        entries={[player(1, { stats: twoGames }), player(2)]}
        sourceName="FF Beacon"
        teams={12}
        formatName="Superflex"
        team={null}
        draftedWords={() => null}
        onRemove={() => {}}
        onClose={() => {}}
      />,
    );
    expect(naButtons().map(accessibleName)).toEqual([spokenName(base)]);
    expect(lines()).toHaveLength(1);
  });

  it("shows N/A in the confirm step", async () => {
    await mount(
      <DraftConfirm entry={player(1, { stats: base })} pickNo={1} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(naButtons().map(accessibleName)).toEqual([spokenName(base)]);
  });

  it("shows N/A in a tray row, known to the row focus keeper", async () => {
    await mount(
      <ul>
        <TrayRow
          row={row(base) as never}
          mark={undefined}
          queued={false}
          actions={false}
          blockedBy={undefined}
          lineId="l"
          canQueue={false}
          onToggleQueue={() => {}}
          word="Draft"
          allowed
          busy={false}
          reasonId="r"
          onDraft={() => {}}
          onBlocked={() => {}}
          onNotYet={() => {}}
        />
      </ul>,
    );
    const [na] = naButtons();
    expect(accessibleName(na)).toBe(spokenName(base));
    expect(na.getAttribute("data-row-id")).toBe("p:1");
    expect(na.getAttribute("data-row-control")).toBe("beat-line");
  });

  it("opens a bubble on focus that is not read again, and closes it on Escape", async () => {
    // The fake DOM has no layout and its window keeps no listeners.
    const keys: ((e: FakeEvent) => void)[] = [];
    Object.defineProperty(FakeElement.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ top: 10, bottom: 30, left: 10, right: 40, width: 30, height: 20 }),
    });
    Object.assign(fakeDocument.documentElement, { clientWidth: 360, clientHeight: 640 });
    vi.spyOn(fakeWindow, "addEventListener").mockImplementation(((type: string, fn: never) => {
      if (type === "keydown") keys.push(fn);
    }) as never);
    const bubble = () => everything().find((el) => el.getAttribute("role") === "presentation") ?? null;

    await mount(createElement(StatCells, { stats: base, position: "QB" }));
    expect(bubble()).toBeNull();
    await act(async () => naButtons()[0].focus());
    expect(bubble()!.textContent).toBe(beatRateNote(base));
    expect(bubble()!.getAttribute("aria-hidden")).toBe("true");
    await act(async () => keys.forEach((fn) => fn(new FakeEvent("keydown", { key: "Escape" }))));
    expect(bubble()).toBeNull();
    vi.restoreAllMocks();
  });
});
