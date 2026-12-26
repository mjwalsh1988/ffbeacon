/**
 * The editor's saves when the server fails or is slow (audit 347 and 350):
 * nothing queued is lost or brought back, "Saved" is only said when everything
 * is, and an import with no reply stops all saving.
 */
import "../../../tools/trade-calculator/characterization-dom";
import {
  byRole,
  click,
  mount,
  pageText,
  tick,
  unmount,
} from "../../../tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchablePlayer } from "@/lib/ranking-boards";
import { BoardEditor } from "./board-editor";
import { replaceBoardFromImport, saveBoardMeta, saveBoardPlayers } from "../actions";

type Import = (
  players: unknown[],
  provenance: { formatSlug: string; sourceSlug: null },
) => Promise<{ ok: true } | { ok: false; error: string }>;
const children = vi.hoisted(() => ({
  importBoard: null as unknown,
  add: null as unknown,
}));

vi.mock("../actions", () => ({
  saveBoardPlayers: vi.fn(),
  saveBoardMeta: vi.fn(),
  replaceBoardFromImport: vi.fn(),
}));
vi.mock("@/components/player-headshot", () => ({ PlayerHeadshot: () => null }));
vi.mock("./add-player-combobox", () => ({
  AddPlayerCombobox: ({ onAdd }: { onAdd: unknown }) => ((children.add = onAdd), null),
}));
vi.mock("./import-from-rankings", () => ({
  ImportFromRankings: ({ onImport }: { onImport: unknown }) => (
    (children.importBoard = onImport), null
  ),
}));
vi.mock("./community-panel", () => ({ CommunityPanel: () => null }));

const player = (n: number) => ({
  rowId: null,
  playerId: `p${n}`,
  slug: `p${n}`,
  name: `Player ${n}`,
  position: "RB",
  team: null,
  sleeperId: null,
});

const open = () =>
  mount(
    createElement(BoardEditor, {
      boardId: "b",
      initialName: "Mine",
      scope: "overall",
      includesDefenders: false,
      initialTiersEnabled: false,
      initialTierBreaks: [],
      initialTierLabels: {},
      initialPlayers: [player(1), player(2), player(3)],
      importSources: [],
      importFormats: [],
      defaultSourceSlug: null,
      boardFormatSlug: null,
      comparisons: [],
      community: { optOut: false, minPlayers: 10, hasFormat: false, formats: [] },
    }),
  );

const remove = async (n: number) => {
  await click(byRole("button", `Remove Player ${n} from the board`));
};
const sentRemovals = (call: number) => vi.mocked(saveBoardPlayers).mock.calls[call][1];

async function importOne() {
  let result!: Awaited<ReturnType<Import>>;
  let done: Promise<void>;
  await act(async () => {
    done = (children.importBoard as Import)([player(9)], { formatSlug: "f", sourceSlug: null }).then(
      (r) => {
        result = r;
      },
    );
  });
  await tick();
  return { done: () => done, result: () => result };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveBoardPlayers).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(saveBoardMeta).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(replaceBoardFromImport).mockReset();
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("BoardEditor saves", () => {
  it("shows the failure and keeps the removal for the next save", async () => {
    vi.mocked(saveBoardPlayers).mockRejectedValueOnce(new Error("offline"));
    await open();
    await remove(1);
    await tick(1000);
    expect(pageText()).toContain("They will be tried again with your next change.");

    await remove(2);
    await tick(1000);
    expect(sentRemovals(1)).toEqual(["p1", "p2"]);
  });

  it("does not remove a player added back since the failed save", async () => {
    let fail!: (e: Error) => void;
    vi.mocked(saveBoardPlayers).mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    );
    await open();
    await remove(1);
    await tick(1000);
    await act(async () => {
      (children.add as (p: SearchablePlayer) => void)(player(1) as unknown as SearchablePlayer);
    });
    await tick(1000);
    await act(async () => fail(new Error("offline")));
    await tick();
    expect(sentRemovals(1)).toEqual([]);
    expect(saveBoardPlayers).toHaveBeenCalledTimes(2);
  });

  it("says Saved only after the newest of two overlapping saves", async () => {
    let finish!: (r: { ok: true }) => void;
    vi.mocked(saveBoardPlayers)
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce({ ok: false, error: "Newest failed." });
    await open();
    await remove(1);
    await tick(1000);
    await remove(2);
    await tick(1000);
    // The second waits for the first.
    expect(saveBoardPlayers).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
    await tick();
    expect(pageText()).toContain("Newest failed.");
  });

  it("retries a failed name or tier save with the next change", async () => {
    vi.mocked(saveBoardMeta).mockResolvedValueOnce({ ok: false, error: "No." });
    await open();
    await click(byRole("switch", "Tiers"));
    await tick(1000);
    await remove(1);
    await tick(1000);
    expect(vi.mocked(saveBoardMeta).mock.calls[1][1]).toEqual({ tiersEnabled: true });
  });

  it("puts a failed name or tier change under a newer one", async () => {
    let fail!: (r: { ok: false; error: string }) => void;
    vi.mocked(saveBoardMeta).mockImplementationOnce(() => new Promise((resolve) => (fail = resolve)));
    await open();
    await click(byRole("switch", "Tiers"));
    await tick(1000);
    await click(byRole("switch", "Tiers"));
    await act(async () => fail({ ok: false, error: "No." }));
    await tick(1000);
    expect(vi.mocked(saveBoardMeta).mock.calls[1][1]).toEqual({ tiersEnabled: false });
  });
});

describe("BoardEditor import", () => {
  const imported = { ok: true as const, order: ["p9"], tierBreaks: [], importedTiers: false };

  it("waits for a save on its way, and does not queue its removals again", async () => {
    let finish!: (r: { ok: false; error: string }) => void;
    vi.mocked(saveBoardPlayers).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    vi.mocked(replaceBoardFromImport).mockResolvedValue(imported);
    await open();
    await remove(1);
    await tick(1000);
    const run = await importOne();
    expect(replaceBoardFromImport).not.toHaveBeenCalled();
    await act(async () => finish({ ok: false, error: "No." }));
    await act(async () => run.done());
    await tick(1000);
    expect(run.result()).toEqual({ ok: true });
    await remove(9);
    await tick(1000);
    expect(sentRemovals(1)).toEqual(["p9"]);
  });

  it("keeps the waiting removals when it fails", async () => {
    vi.mocked(replaceBoardFromImport).mockResolvedValue({ ok: false, error: "Unchanged." });
    await open();
    await remove(1);
    const run = await importOne();
    await act(async () => run.done());
    await tick(1000);
    expect(run.result()).toEqual({ ok: false, error: "Unchanged." });
    expect(sentRemovals(0)).toEqual(["p1"]);
  });

  it("saves nothing more after an import with no reply", async () => {
    vi.mocked(replaceBoardFromImport).mockRejectedValue(new Error("offline"));
    await open();
    await remove(1);
    const run = await importOne();
    await act(async () => run.done());
    await remove(2);
    await click(byRole("switch", "Tiers"));
    await tick(1000);
    expect(run.result()).toEqual({
      ok: false,
      error: "We could not confirm the import. Reload this page to see your board.",
    });
    expect(saveBoardPlayers).not.toHaveBeenCalled();
    expect(saveBoardMeta).not.toHaveBeenCalled();
    expect(pageText()).toContain("Not saving until you reload this page");
  });
});
