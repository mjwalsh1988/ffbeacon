import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { INVITE_METADATA } from "@/lib/mock-draft/invite-links";

const access = vi.fn();
const enabled = vi.fn();
const pageData = vi.fn();
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: access }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: () => enabled().catch(() => false),
  requireMockDraftSettings: async () => ({ feature: { enabled: await enabled() } }),
}));
vi.mock("@/lib/mock-draft/server/access", () => ({
  isRoomCode: (code: unknown) => typeof code === "string" && /^[0-9a-z]{10}$/.test(code),
}));
vi.mock("../page-data", () => ({ readMockDraftPageData: pageData }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const RoomClient = vi.hoisted(() => () => null);
vi.mock("@/components/mock-draft/room/room-client", () => ({ RoomClient }));

const { default: Page, generateMetadata } = await import("./page");
const { InviteNotice } = await import("@/components/mock-draft/invite-notice");
const { SuspendedNotice } = await import("@/components/suspended-notice");

const CODE = "abcde12345";
const render = (code = CODE) => Page({ params: Promise.resolve({ code }) }) as Promise<ReactElement<{ id: string; children: ReactElement }>>;

beforeEach(() => {
  vi.clearAllMocks();
  enabled.mockResolvedValue(true);
  access.mockResolvedValue({ state: "active", userId: "u" });
  pageData.mockResolvedValue({ formats: [] });
  vi.stubGlobal("fetch", vi.fn());
});

describe("the room page", () => {
  it("is not found with the feature off or a code of the wrong shape", async () => {
    await expect(render("NOPE")).rejects.toThrow("NOT_FOUND");
    enabled.mockResolvedValue(false);
    await expect(render()).rejects.toThrow("NOT_FOUND");
  });

  it("goes to the error page, not to not found, when the settings cannot be read", async () => {
    enabled.mockRejectedValue(new Error("settings read failed"));
    await expect(render()).rejects.toThrow("settings read failed");
    access.mockResolvedValue({ state: "guest" });
    await expect(render()).rejects.toThrow("settings read failed");
    expect(pageData).not.toHaveBeenCalled();
  });

  it("shows a visitor only the invitation, and asks for nothing", async () => {
    access.mockResolvedValue({ state: "guest" });
    const page = await render();
    expect(page.type).toBe("main");
    expect(page.props.id).toBe("main");
    expect(page.props.children.type).toBe(InviteNotice);
    expect(pageData).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(await generateMetadata()).toBe(INVITE_METADATA);
  });

  it("shows a suspended member the notice", async () => {
    access.mockResolvedValue({ state: "suspended", userId: "u" });
    expect((await render()).props.children.type).toBe(SuspendedNotice);
    expect(pageData).not.toHaveBeenCalled();
  });

  it("gives a member the room by its code, and does not open it on the server", async () => {
    const page = await render();
    expect(page.props.children.type).toBe(RoomClient);
    expect(page.props.children.props).toEqual({ code: CODE, formats: [] });
    expect(fetch).not.toHaveBeenCalled();
    expect(await generateMetadata()).toMatchObject({ title: "Mock draft room", robots: { index: false } });
  });
});
