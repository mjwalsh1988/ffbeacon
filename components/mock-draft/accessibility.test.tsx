/** Accessibility rules that span mock draft components, one test or more for each. */
import { button, buttonNames, heard, mount, settle, tags, text } from "./room/room-test-dom";
import { click, description, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement, createRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PoolViewRow } from "@/lib/mock-draft/orderings";
import { player } from "./draft/draft-fixtures";
import { QueuePanel } from "./draft/queue-panel";
import { turnText, type DraftTurn } from "./draft/reason-line";
import { OwnerControls, type OwnerControlsProps } from "./owner/owner-controls";
import { DraftButton, NotYetButton } from "./player-parts";
import { RoomHeader, type RoomHeaderProps } from "./room/room-header";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const row: PoolViewRow = {
  key: "p:1",
  entry: player(1),
  name: "Player 1",
  order: 1,
  approxPlace: null,
  boardTier: null,
  draftable: true,
};

describe("the queue's Draft button", () => {
  let setTurn: (turn: DraftTurn) => void;
  const onDraft = vi.fn();
  function Queue({ first }: { first: DraftTurn }) {
    const [turn, set] = useState(first);
    setTurn = set;
    return (
      <>
        <p id="why">{turnText(turn)}</p>
        <QueuePanel
          rows={[row]}
          queue={["p:1"]}
          onQueueChange={() => {}}
          turn={turn}
          cpuAutopick
          reasonId="why"
          draftingEntryId={null}
          onDraft={onDraft}
          headingRef={createRef<HTMLHeadingElement>()}
          pickWasRead={() => false}
        />
      </>
    );
  }

  it("stays when the turn ends, blocked, with the reason attached and spoken", async () => {
    await mount(<Queue first={{ kind: "mine" }} />);
    const draft = button("Draft Player 1");
    draft.focus();
    const waiting: DraftTurn = { kind: "waiting", onClock: "Team 7" };
    await act(async () => setTurn(waiting));
    expect(button("Draft Player 1")).toBe(draft);
    expect(draft.getAttribute("aria-disabled")).toBe("true");
    expect(description(draft)).toBe(turnText(waiting));
    await click(draft);
    await settle();
    expect(heard()).toBe(turnText(waiting));
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("says Choose for an owner picking for a team, and is not drawn for a watcher", async () => {
    await mount(<Queue first={{ kind: "acting", teamName: "Team 4", automatic: false }} />);
    expect(button("Choose Player 1").getAttribute("aria-disabled")).toBeNull();
    await act(async () => setTurn({ kind: "watching" }));
    expect(buttonNames().filter((name) => /^(Draft|Choose) /.test(name))).toEqual([]);
  });
});

describe("the look of a button that has to wait", () => {
  it("is carried by every Draft and Not yet button", async () => {
    await mount(
      <>
        <DraftButton name="A" allowed={false} busy={false} reasonId="r" onPress={() => {}} onBlocked={() => {}} />
        <NotYetButton name="B" />
      </>,
    );
    for (const name of ["Draft A", "Not yet B"]) {
      expect(button(name).getAttribute("class")).toContain("ss-btn-waiting");
    }
    expect(button("Not yet B").getAttribute("aria-disabled")).toBe("true");
    // One place draws them, so the two lists cannot drift.
    for (const path of ["components/mock-draft/draft/available-row.tsx", "components/mock-draft/board/tray-actions.tsx"]) {
      expect(source(path)).toContain("<NotYetButton");
      expect(source(path)).not.toMatch(/>\s*Not yet/);
    }
  });

  it("is quieter than a live button, from theme tokens, after the general blocked rule", () => {
    const css = source("app/globals.css");
    const at = css.indexOf('.ss-btn-waiting[aria-disabled="true"]');
    expect(at).toBeGreaterThan(css.indexOf('.ss-btn[aria-disabled="true"]'));
    const rule = css.slice(at, css.indexOf("}", at));
    for (const part of ["--c-wash", "--c-rule", "--c-ink-subtle", "border-width: 1px", "font-weight: 500"]) {
      expect(rule).toContain(part);
    }
    expect(rule).not.toMatch(/#[0-9a-f]{3}/i);
  });

  it("is gray in Windows high contrast", () => {
    const css = source("app/globals.css");
    const block = css.slice(css.lastIndexOf("@media (forced-colors: active)"), css.indexOf("@layer utilities"));
    expect(block).toMatch(
      /\.ss-btn:disabled,\s*\.ss-btn\[aria-disabled="true"\] \{\s*color: GrayText;\s*border-color: GrayText;/,
    );
  });
});

describe("a press while the pick is sending", () => {
  it("marks the button unavailable and answers in words", async () => {
    const onPress = vi.fn();
    await mount(
      <DraftButton name="A" allowed busy reasonId="r" onPress={onPress} onBlocked={() => {}} />,
    );
    const drafting = button("Drafting A");
    expect(drafting.getAttribute("aria-disabled")).toBe("true");
    await click(drafting);
    await settle();
    expect(heard()).toBe("Still sending your pick.");
    expect(onPress).not.toHaveBeenCalled();
  });
});

const controls = (over: Partial<OwnerControlsProps> = {}): OwnerControlsProps => ({
  open: true,
  onClose: vi.fn(),
  isOwner: true,
  status: "live",
  onClockTeamName: "Team 7",
  lastPick: null,
  settings: { pickTimerSeconds: null, cpuAutopick: true, cpuPickSpeedSeconds: 2 },
  teams: [],
  onPause: vi.fn(),
  onResume: vi.fn(),
  onRestartClock: vi.fn(),
  onChangeSettings: vi.fn(),
  onPickForTeam: vi.fn(),
  onComputerPick: vi.fn(),
  onUndoLast: vi.fn(),
  onChooseFix: vi.fn(),
  onSetAutopick: vi.fn(),
  onOpenSeat: vi.fn(),
  onMakeOwner: vi.fn(),
  onCloseRoom: vi.fn(),
  ...over,
});

describe("owner controls", () => {
  it("expose why a button is blocked, without writing the same line twice", async () => {
    await mount(createElement(OwnerControls, controls()));
    await settle();
    expect(description(button("Restart this pick's clock"))).toBe(
      "Gives Team 7 the full time again. | This room has no timer.",
    );
    expect(description(button("Choose a pick to fix"))).toBe("No picks have been made yet.");
    expect(description(button("Undo last pick"))).toBe("No picks have been made yet.");
    expect(tags("p").filter((p) => p.textContent === "No picks have been made yet.")).toHaveLength(2);
  });

  it("says Saving when a button is pressed while a request runs", async () => {
    const given = controls({ busy: "pause" });
    await mount(createElement(OwnerControls, given));
    await settle();
    await click(button("Saving"));
    await settle();
    expect(heard()).toContain("Saving.");
    expect(given.onPause).not.toHaveBeenCalled();
  });
});

describe("Pause while saving", () => {
  it("is marked unavailable and says so on a press", async () => {
    const onPause = vi.fn();
    const props: RoomHeaderProps = {
      status: "live",
      roomName: "Friday mock",
      myTeam: null,
      formatName: "Superflex",
      teams: 12,
      rounds: 20,
      rookiePicks: false,
      thirdRoundReversal: false,
      isOwner: true,
      canManage: false,
      canTakeTeam: false,
      pauseBusy: true,
      onPause,
      onResume: vi.fn(),
      onOpenControls: vi.fn(),
      onOpenSettings: vi.fn(),
      onTakeTeam: vi.fn(),
    };
    await mount(createElement(RoomHeader, props));
    expect(button("Saving").getAttribute("aria-disabled")).toBe("true");
    await click(button("Saving"));
    await settle();
    expect(heard()).toBe("Saving.");
    expect(onPause).not.toHaveBeenCalled();
    expect(text()).toContain("Saving");
  });
});

describe("the admin feature switch", () => {
  it("has a name that reads right with its state", () => {
    const manager = source("app/admin/mock-draft/mock-draft-settings-manager.tsx");
    expect(manager).toContain('label="Mock drafts"');
    expect(manager).not.toContain("Mock drafts are on");
  });
});
