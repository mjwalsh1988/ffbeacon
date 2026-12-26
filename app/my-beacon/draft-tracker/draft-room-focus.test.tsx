import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { DraftTracker, DraftTrackerBoard } from "@/lib/draft-tracker/types";

const sheet = vi.hoisted(() => ({ announcement: "", failures: undefined as unknown }));

vi.mock("@/app/my-beacon/draft-tracker/actions", () => ({
  undoPick: vi.fn(async () => ({ ok: true })),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: vi.fn() }));
vi.mock("@/components/app-shell/page-rail", () => ({
  PageRail: ({ children }: { children: ReactNode }) => <aside>{children}</aside>,
}));
vi.mock("@/components/slide-up-dialog", () => ({ SlideUpDialog: () => null }));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/available-players", () => ({
  AvailablePlayers: () => null,
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/draft-settings-card", () => ({
  DraftSettingsCard: () => null,
}));
vi.mock("@/app/my-beacon/draft-tracker/[trackerId]/roster-sheet", () => ({
  RosterSheet: (props: { announcement: string; failures: unknown }) => {
    Object.assign(sheet, { announcement: props.announcement, failures: props.failures });
    return null;
  },
}));

const { DraftRoom } = await import("./[trackerId]/draft-room");

describe("undoing the only pick somebody else made", () => {
  it("moves focus to your roster heading as the panel goes, and says what happened", async () => {
    const host = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(host);
    const root = createRoot(host as unknown as Element);
    await act(async () =>
      root.render(
        <DraftRoom
          tracker={{ id: "t1", name: "Home", trackingMode: "mine", teamCount: 2, myTeamSlot: 0, teamNames: [], status: "active", orderBy: "value" } as unknown as DraftTracker}
          board={{ status: "ok", sourceLabel: "Beacon", adpKey: null, players: [] } as unknown as DraftTrackerBoard}
          initialPicks={[{ playerId: "gone", teamSlot: null, createdAt: "2026-01-01T00:00:00.000Z" }]}
          sourceFallback={null}
        />,
      ),
    );
    const undo = () => host.all().find((el) => el.getAttribute("data-row-undo") === "gone");
    const button = undo() as FakeElement;
    await act(async () => {
      button.focus();
      button.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });

    expect(undo()).toBeUndefined();
    expect(fakeDocument.activeElement).toBe(fakeDocument.getElementById("tracker-my-roster-title"));
    const status = host.all().find((el) => el.getAttribute("role") === "status")!;
    expect(status.textContent).toContain("is back on the board.");
    expect(sheet.announcement).toBe(status.textContent);
    expect(sheet.failures).toEqual([]);
    await act(async () => root.unmount());
  });
});
