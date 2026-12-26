import {
  fakeDocument,
  FakeEvent,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DraftTracker,
  DraftTrackerBoard,
  TrackerPick,
  TrackerPlayer,
} from "@/lib/draft-tracker/types";

/**
 * A server action that cannot be reached REJECTS. Every screen that writes has
 * to treat that as a refusal: undo what it drew, unlock, and say so.
 */

const actions = vi.hoisted(() => ({
  createTracker: vi.fn(),
  recordPick: vi.fn(),
  undoPick: vi.fn(),
  reassignPick: vi.fn(),
  setTrackerOrder: vi.fn(),
  renameTracker: vi.fn(),
  setTrackerStatus: vi.fn(),
  clearPicks: vi.fn(),
  deleteTracker: vi.fn(),
  push: vi.fn(),
  rethrow: vi.fn(),
}));

vi.mock("@/app/my-beacon/draft-tracker/actions", () => actions);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: actions.push, refresh: vi.fn() }),
  unstable_rethrow: actions.rethrow,
}));
vi.mock("@/components/app-shell/page-rail", () => ({ PageRail: () => null }));
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div>{children}</div> : null,
}));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: ({ onConfirm }: { onConfirm: () => void }) => (
    <button type="button" data-testid="confirm" onClick={onConfirm}>
      Confirm
    </button>
  ),
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/available-players", () => ({
  AvailablePlayers: (props: {
    players: TrackerPlayer[];
    busyPlayerIds: Set<string>;
    onDraftToMe: (p: TrackerPlayer) => void;
  }) => (
    <ul>
      {props.players.map((p) => (
        <li key={p.playerId}>
          <button
            type="button"
            data-testid="mine"
            data-busy={String(props.busyPlayerIds.has(p.playerId))}
            onClick={() => props.onDraftToMe(p)}
          >
            {p.name}
          </button>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/draft-settings-card", () => ({
  DraftSettingsCard: (props: {
    orderBy: string;
    onNameTeams?: () => void;
    onChangeOrder: (next: string) => void;
  }) => (
    <div data-testid="order" data-order={props.orderBy}>
      <button type="button" data-testid="names" onClick={props.onNameTeams}>
        Names
      </button>
      {["adp", "name"].map((key) => (
        <button key={key} type="button" onClick={() => props.onChangeOrder(key)}>
          {key}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/roster-sheet", () => ({
  RosterSheet: () => null,
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/team-rosters", () => ({
  TeamRosters: () => null,
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/assign-team-dialog", () => ({
  AssignTeamDialog: () => null,
}));

const { DraftRoom } = await import("./[trackerId]/draft-room");
const { DraftWizard } = await import("./new/draft-wizard");
const { DeleteTrackerButton } = await import("./delete-tracker-button");

// The fake DOM has no select options; react-dom walks them when it mounts one.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.children;
  },
});
// react-dom builds one on every submit, and Node's refuses a fake form.
vi.stubGlobal("FormData", class {});

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

let unmount: (() => Promise<void>) | null = null;
async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}
const fire = (el: FakeElement, type: string) =>
  act(async () => {
    el.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });

const button = (root: FakeElement, text: string) => {
  const found = root.querySelectorAll("button").find((b) => b.textContent === text);
  if (!found) throw new Error(`no button "${text}"`);
  return found;
};
const alerts = (root: FakeElement) =>
  root.querySelectorAll("[role=alert]").map((el) => el.textContent);

beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

const tracker = {
  id: "t1",
  name: "Kitchen table",
  formatLabel: "PPR",
  orderBy: "value",
  trackingMode: "all",
  teamCount: 2,
  myTeamSlot: 0,
  teamNames: ["Us", "Them"],
  status: "active",
} as unknown as DraftTracker;
const board = {
  status: "ok",
  sourceLabel: "Beacon",
  adpKey: null,
  players: [
    { playerId: "p1", name: "Sam Carter" },
    { playerId: "p2", name: "Lee Moss" },
  ],
} as unknown as DraftTrackerBoard;

const room = (initialPicks: TrackerPick[] = []) => (
  <DraftRoom tracker={tracker} board={board} initialPicks={initialPicks} sourceFallback={null} />
);

const HELP = "Check your connection and try again. If it keeps happening, reload the page.";
const SAM = `The pick of Sam Carter did not save. ${HELP}`;
const LEE = "The pick of Lee Moss did not save.";

/** A write that stays in flight until the test settles it. */
function pending() {
  let settle!: { ok: () => void; fail: () => void };
  const promise = new Promise((resolve, reject) => {
    settle = {
      ok: () => resolve({ ok: true }),
      fail: () => reject(new TypeError("Failed to fetch")),
    };
  });
  return { run: () => promise, ...settle };
}
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((done) => setTimeout(done, 5));
  });
const available = (root: FakeElement) =>
  root.querySelectorAll("[data-testid=mine]").map((el) => el.textContent);
const starting = (root: FakeElement, prefix: string) =>
  root.querySelectorAll("button").find((b) => b.textContent.startsWith(prefix))!;

describe("the draft room with no connection", () => {
  it("puts the player back, unlocks him and says so", async () => {
    actions.recordPick.mockImplementation(offline);
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");

    expect(button(root, "Sam Carter").getAttribute("data-busy")).toBe("false");
    expect(alerts(root)).toEqual([SAM]);
    expect(root.querySelector("[role=status]")?.textContent).toBe("");
    expect(actions.rethrow).toHaveBeenCalled();
  });

  it("lets the same pick be tried again", async () => {
    actions.recordPick.mockImplementationOnce(offline).mockResolvedValue({ ok: true });
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");
    await fire(button(root, "Sam Carter"), "click");

    expect(actions.recordPick).toHaveBeenCalledTimes(2);
    expect(alerts(root)).toEqual([]);
    expect(available(root)).toEqual(["Lee Moss"]);
  });

  it("removes only the failed pick when another one saves", async () => {
    const sam = pending();
    const lee = pending();
    actions.recordPick.mockImplementationOnce(sam.run).mockImplementationOnce(lee.run);
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");
    await fire(button(root, "Lee Moss"), "click");
    await settle(sam.fail);
    await settle(lee.ok);

    expect(available(root)).toEqual(["Sam Carter"]);
    expect(alerts(root)).toEqual([SAM]);
  });

  it("raises one alert for each of two failed picks", async () => {
    const sam = pending();
    const lee = pending();
    actions.recordPick.mockImplementationOnce(sam.run).mockImplementationOnce(lee.run);
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");
    await fire(button(root, "Lee Moss"), "click");
    await settle(sam.fail);
    const first = root.querySelector("[role=alert]");
    await settle(lee.fail);

    expect(alerts(root)).toEqual([SAM, LEE]);
    expect(root.querySelector("[role=alert]")).toBe(first);
    expect(available(root)).toEqual(["Sam Carter", "Lee Moss"]);
  });

  it("does not undo a pick that is still saving", async () => {
    const sam = pending();
    actions.recordPick.mockImplementation(sam.run);
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");
    const undo = starting(root, "Undo ");
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    await fire(undo, "click");
    expect(root.querySelector("[role=status]")?.textContent).toBe(
      "Sam Carter is still saving. Try again in a moment.",
    );
    await settle(sam.fail);

    expect(actions.undoPick).not.toHaveBeenCalled();
    expect(alerts(root)).toEqual([SAM]);
    expect(available(root)).toEqual(["Sam Carter", "Lee Moss"]);
  });

  it("will not clear the board while a pick is saving", async () => {
    actions.recordPick.mockImplementation(pending().run);
    const root = await mount(room());
    await fire(button(root, "Sam Carter"), "click");
    const clear = button(root, "Start the board over");
    expect(clear.getAttribute("aria-disabled")).toBe("true");
    await fire(clear, "click");
    expect(root.querySelector("[data-testid=confirm]")).toBeNull();
    expect(root.querySelector("[role=status]")?.textContent).toBe(
      "A pick is still saving. Try again in a moment.",
    );
  });

  it("keeps a pick made while a failing clear is pending", async () => {
    const clear = pending();
    actions.clearPicks.mockImplementation(clear.run);
    actions.recordPick.mockResolvedValue({ ok: true });
    const root = await mount(
      room([{ playerId: "p1", teamSlot: 0, createdAt: "2026-01-01T00:00:00.000Z" }]),
    );
    await fire(button(root, "Start the board over"), "click");
    await fire(root.querySelector("[data-testid=confirm]")!, "click");
    await fire(button(root, "Lee Moss"), "click");
    await settle(clear.fail);

    expect(available(root)).toEqual([]);
    expect(alerts(root)).toEqual([`The board was not cleared. ${HELP}`]);
  });

  it("rolls two failed order changes back to the saved order", async () => {
    const adp = pending();
    const byName = pending();
    actions.setTrackerOrder.mockImplementationOnce(adp.run).mockImplementationOnce(byName.run);
    const root = await mount(room());
    await fire(button(root, "adp"), "click");
    await fire(button(root, "name"), "click");
    await settle(adp.fail);
    await settle(byName.fail);

    expect(root.querySelector("[data-testid=order]")?.getAttribute("data-order")).toBe("value");
  });

  it("keeps the team names saved message after a save", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      // The fake window has no timers of its own.
      Object.assign(window, { setTimeout: globalThis.setTimeout });
      actions.renameTracker.mockResolvedValue({ ok: true });
      const root = await mount(room());
      const flush = (el: FakeElement, type: string) =>
        act(async () => {
          el.dispatchEvent(new FakeEvent(type, { button: 0 }));
          await vi.advanceTimersByTimeAsync(100);
        });
      await flush(root.querySelector("[data-testid=names]")!, "click");
      const form = root.querySelector("form")!;
      await flush(form, "submit");

      expect(form.querySelector("[role=status]")?.textContent).toBe("Team names saved.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("raises the room's alert when the names dialog was closed first", async () => {
    const save = pending();
    actions.renameTracker.mockImplementation(save.run);
    const root = await mount(room());
    await fire(root.querySelector("[data-testid=names]")!, "click");
    await fire(root.querySelector("form")!, "submit");
    await fire(button(root, "Cancel"), "click");
    expect(root.querySelector("form")).toBeNull();
    await settle(save.fail);

    expect(alerts(root)).toEqual([`The team names did not save. ${HELP}`]);
  });

  it("keeps the team names dialog open with the failure in it", async () => {
    actions.renameTracker.mockImplementation(offline);
    const root = await mount(room());
    await fire(root.querySelector("[data-testid=names]")!, "click");
    const form = root.querySelector("form")!;
    await fire(form, "submit");

    expect(alerts(root)).toEqual([`The team names did not save. ${HELP}`]);
    expect(form.querySelector("[role=alert]")).not.toBeNull();
    expect(form.querySelector("[role=status]")?.textContent).toBe("");
    expect(button(root, "Save names")).toBeTruthy();
  });
});

describe("setup with no connection", () => {
  it("leaves Start drafting usable and points at the saved drafts", async () => {
    actions.createTracker.mockImplementation(offline);
    const root = await mount(
      <DraftWizard
        formats={[{ slug: "ppr", label: "PPR" }]}
        defaultFormatSlug="ppr"
        sourceLabelByFormat={{ ppr: "Beacon" }}
      />,
    );
    for (let i = 0; i < 6; i += 1) {
      const next = root.querySelectorAll("button").find((b) => b.textContent === "Continue");
      if (!next) break;
      await fire(next, "click");
    }
    await fire(button(root, "Start drafting"), "click");

    expect(alerts(root)).toEqual([
      "That did not save. Check your connection, then look under All saved drafts before you try again, in case this draft was created.",
    ]);
    await fire(button(root, "Start drafting"), "click");
    expect(actions.createTracker).toHaveBeenCalledTimes(2);
    expect(actions.push).not.toHaveBeenCalled();
  });
});

describe("deleting with no connection", () => {
  it("says so and does not report a deletion", async () => {
    actions.deleteTracker.mockImplementation(offline);
    const onDeleted = vi.fn();
    const root = await mount(
      <DeleteTrackerButton trackerId="t1" trackerName="Kitchen table" onDeleted={onDeleted} />,
    );
    await fire(root.querySelector("button")!, "click");
    await fire(root.querySelector("[data-testid=confirm]")!, "click");

    expect(alerts(root)).toEqual([
      "We could not confirm that this draft was deleted. Check your connection, then reload the page. If the draft is still listed, delete it again.",
    ]);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(root.querySelector("button")!.getAttribute("aria-disabled")).toBe("false");
  });
});
