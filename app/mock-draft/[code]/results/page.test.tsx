/** The results page: the switch, who may see it, and each state in words. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const CODE = "abcde12345";
const h = vi.hoisted(() => ({
  on: true,
  broken: false,
  state: "member",
  result: null as unknown,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  getMockDraftSettings: async () => ({ feature: { enabled: h.on && !h.broken } }),
  requireMockDraftSettings: async () => {
    if (h.broken) throw new Error("settings read failed");
    return { feature: { enabled: h.on } };
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: h.state, userId: "user-1" }),
}));
const read = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => h.result);
vi.mock("@/lib/mock-draft/server/read-results", () => ({
  readRoomResults: (...args: unknown[]) => read(...args),
}));
vi.mock("@/lib/mock-draft/server/access", () => ({
  isRoomCode: (value: unknown) => typeof value === "string" && /^[0-9a-z]{10}$/.test(value),
}));
const readShare = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ ok: true, data: null }));
vi.mock("@/lib/mock-draft/server/share-card", () => ({ readMyShare: (...args: unknown[]) => readShare(...args) }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/mock-draft/room/room-notices", () => ({
  RoomGone: () => <h1>This room is closed</h1>,
}));
vi.mock("@/components/suspended-notice", () => ({ SuspendedNotice: () => <h1>Suspended</h1> }));
vi.mock("@/components/mock-draft/results/results-chat", () => ({
  ResultsChat: ({ code }: { code: string }) => <p>{`Chat of ${code}`}</p>,
}));
vi.mock("@/components/mock-draft/results/results-view", () => ({
  ResultsView: (props: Record<string, unknown>) => <pre>{JSON.stringify(props)}</pre>,
}));
vi.mock("@/lib/mock-draft/server/load-players", () => ({ loadResultPlayers: async () => ({ playerSlugs: {}, entries: [] }) }));

const { default: Page, generateMetadata } = await import("./page");

const draw = async (code = CODE) =>
  renderToStaticMarkup(await Page({ params: Promise.resolve({ code }) }));

beforeEach(() => {
  h.on = true;
  h.broken = false;
  h.state = "member";
  read.mockClear();
  h.result = { ok: true, data: { finished: false, code: CODE, roomName: "Friday draft" } };
});

describe("/mock-draft/[code]/results", () => {
  it("is noindex, and has no title of its own while the switch is off", async () => {
    expect(await generateMetadata()).toEqual({ title: "Mock draft results", robots: { index: false } });
    h.on = false;
    expect(await generateMetadata()).toEqual({});
  });

  it("is not found while the switch is off or the code has the wrong shape", async () => {
    await expect(draw("NOPE")).rejects.toThrow("NOT_FOUND");
    h.on = false;
    await expect(draw()).rejects.toThrow("NOT_FOUND");
    expect(read).not.toHaveBeenCalled();
  });

  it("goes to the error page, not to not found, when the settings cannot be read", async () => {
    h.broken = true;
    await expect(draw()).rejects.toThrow("settings read failed");
    // The page's own error is the one to show, so the title does not throw first.
    expect(await generateMetadata()).toEqual({});
    expect(read).not.toHaveBeenCalled();
  });

  it("asks a signed-out visitor to sign in and reads nothing about the room", async () => {
    h.state = "guest";
    const html = await draw();
    expect(html).toContain("Sign in to see these results");
    expect(html).toContain(encodeURIComponent(`/mock-draft/${CODE}/results`));
    expect(html).toContain("You need an FF Beacon account to see mock draft results.");
    expect(html).toContain("You will come back to this page after you sign in.");
    expect(read).not.toHaveBeenCalled();
  });

  it("shows a missing room, a drafters only room and one the reader was removed from the same way", async () => {
    h.result = { ok: false, code: "room_closed", message: "a" };
    const missing = await draw();
    h.result = { ok: false, code: "drafters_only", message: "b" };
    expect(await draw()).toBe(missing);
    h.result = { ok: false, code: "removed_by_owner", message: "c" };
    expect(await draw()).toBe(missing);
  });

  it("says a failed read in words", async () => {
    h.result = { ok: false, code: "failed", message: "That did not work. Nothing changed. Try again." };
    const html = await draw();
    expect(html).toContain("These results did not load");
    expect(html).toContain("Check your connection and try again.");
    expect(html).not.toContain("Nothing changed");
    h.result = { ok: false, code: "rate_limited", message: "Wait a few seconds." };
    expect(await draw()).toContain("Wait a few seconds.");
  });

  it("links back to the room while the draft is going", async () => {
    const html = await draw();
    expect(html).toContain(`/mock-draft/${CODE}`);
    expect(html).toContain("/mock-draft/new");
  });

  it("passes the stored results straight to the view", async () => {
    h.result = {
      ok: true,
      data: {
        finished: true,
        code: CODE,
        roomName: "Friday draft",
        settings: {
          roomName: "Friday draft",
          formatSlug: "dynasty-ppr-sflex",
          teams: 10,
          rounds: 20,
          pickTimerSeconds: null,
          draftOrder: "snake_3rr",
          lineup: {},
        },
        formatName: "Superflex",
        finishedAt: null,
        seats: [],
        picks: [],
        mySeat: null,
        canRunAgain: false,
        grades: null,
        lineups: null,
        gradesFailed: true,
        gradesOff: false,
        valueSourceName: "FF Beacon",
      },
    };
    const html = await draw();
    expect(html).toContain("&quot;sourceName&quot;:&quot;FF Beacon&quot;");
    expect(html).toContain("&quot;formatName&quot;:&quot;Superflex&quot;");
    expect(html).toContain("&quot;gradesFailed&quot;:true");
    expect(html).toContain("&quot;gradesOff&quot;:false");
    // A watcher would only get an empty form.
    expect(html).toContain("&quot;runAgainHref&quot;:null");
    expect(html).toContain("Back to the room");
    expect(html).not.toContain("Start a new mock draft");
    // A watcher has no card to read.
    expect(readShare).not.toHaveBeenCalled();
    expect(html).toContain("&quot;share&quot;:null");

    expect(html).not.toContain("Chat of");
    expect(html).not.toContain("chatId");

    const { data } = h.result as { data: { settings: object } };
    Object.assign(data, { mySeat: 2, canRunAgain: true, settings: { ...data.settings, chat: true } });
    const drafter = await draw();
    expect(drafter).toContain(`Chat of ${CODE}`);
    expect(drafter).toContain("&quot;chatId&quot;:&quot;draft-chat&quot;");
    expect(drafter).toContain("&quot;share&quot;:null");
    expect(drafter).toContain(`/mock-draft/new?from=${CODE}`);
    readShare.mockResolvedValue({ ok: false, code: "failed" });
    // A failed read is not the same as off.
    expect(await draw()).toContain("&quot;share&quot;:&quot;failed&quot;");
  });
});
