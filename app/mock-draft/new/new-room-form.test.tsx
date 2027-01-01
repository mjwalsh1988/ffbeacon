import "@/app/tools/trade-calculator/characterization-dom";
import { fire, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, type AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tags, text } from "@/components/mock-draft/draft/draft-fixtures";
import {
  endCreation,
  noteCreationStarted,
  readCreation,
  SHOW_AFTER_MS,
} from "@/components/mock-draft/setup/room-creation";
import type { SetupFormProps } from "@/components/mock-draft/setup/setup-form";
import { getKind } from "@/lib/mock-draft/kinds";
import { DYNASTY_CPU_WEIGHTS } from "@/lib/mock-draft/kinds/dynasty-startup";
import { NewRoomForm } from "./new-room-form";

vi.mock("@/components/mock-draft/arrival-focus", () => ({ useArrivalFocus: () => {}, wantArrivalFocus: () => {} }));
const router = { push: vi.fn(), refresh: vi.fn() };
const announcer = { polite: () => {} };
vi.mock("@/components/mock-draft/room-announcer", () => ({
  useRoomAnnouncer: () => announcer,
  RoomAnnouncerProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => router,
}));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => createElement("a", props),
}));

const notes = new Map<string, string>();
const storage = {
  getItem: (key: string) => notes.get(key) ?? null,
  setItem: (key: string, value: string) => void notes.set(key, value),
  removeItem: (key: string) => void notes.delete(key),
};
const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

const kind = getKind("dynasty-startup")!;
const props = {
  kindSlug: kind.slug,
  cpuProfile: DYNASTY_CPU_WEIGHTS,
  formats: [
    {
      slug: "dynasty-ppr-sflex",
      displayName: "Superflex",
      scoringType: "ppr",
      isSuperflex: true,
      isTePremium: false,
      tePremiumBonus: 0,
    },
  ],
  memberName: "Jo",
  rookieClassYear: 2027,
  sourceName: "FF Beacon",
} satisfies Partial<SetupFormProps>;

const WARNING = "You may already have a new room. Check your rooms before you make another one.";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
  (window as unknown as { sessionStorage: unknown }).sessionStorage = storage;
  notes.clear();
  router.push.mockReset();
  router.refresh.mockReset();
});
afterEach(async () => {
  await unmount();
  endCreation();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the new room form", () => {
  it("never pulls someone who left into the room", async () => {
    let answer!: (value: unknown) => void;
    fetchMock.mockImplementation((url: string) =>
      url.endsWith("/boards")
        ? Promise.resolve(reply(503, { ok: false, code: "failed", error: "x" }))
        : new Promise((resolve) => (answer = resolve)),
    );
    await mount(<NewRoomForm {...props} />);
    await fire(tags("form")[0]!, "submit");
    await tick();
    expect(readCreation().phase).toBe("working");
    await unmount();
    await act(async () => answer(reply(200, { ok: true, data: { code: "abcde12345" } })));
    await tick(SHOW_AFTER_MS);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("warns after a reload that a room may already have been made", async () => {
    fetchMock.mockResolvedValue(reply(503, { ok: false, code: "failed", error: "x" }));
    noteCreationStarted();
    await mount(<NewRoomForm {...props} />);
    expect(text()).toContain(WARNING);
    const link = tags("a").find((el) => el.textContent === "Check your rooms")!;
    expect(link.getAttribute("href")).toBe("/tools/mock-draft");
  });

  it("says nothing of it on a plain visit", async () => {
    fetchMock.mockResolvedValue(reply(503, { ok: false, code: "failed", error: "x" }));
    await mount(<NewRoomForm {...props} />);
    expect(text()).not.toContain(WARNING);
  });
});
