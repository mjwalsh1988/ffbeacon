import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupRoomSettings } from "@/components/mock-draft/setup/setup-form";
import { DYNASTY_CPU_WEIGHTS } from "@/lib/mock-draft/kinds/dynasty-startup";

const access = vi.fn();
const enabled = vi.fn();
const adpDate = vi.fn();
vi.mock("@/lib/mock-draft/pool-loader", () => ({ readPoolAdpDate: adpDate }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: access }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  requireMockDraftSettings: async () => ({ feature: { enabled: await enabled() }, blockedWords: ["badword"] }),
}));
const readRoom = vi.fn();
vi.mock("@/lib/mock-draft/server/run-again", () => ({ readRunAgainRoom: readRoom }));
const readLeague = vi.fn();
vi.mock("@/lib/mock-draft/server/league-setup", () => ({ readLeagueForSetup: readLeague }));
vi.mock("@/lib/preferences", () => ({ resolveFormatSlug: async () => ({ slug: "sf" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("../page-data", () => ({
  KIND_SLUG: "dynasty-startup",
  readMockDraftPageData: async () => ({
    formats: [{ slug: "sf", isSuperflex: true }, { slug: "one", isSuperflex: false }],
    cpuProfile: DYNASTY_CPU_WEIGHTS,
  }),
}));
vi.mock("@/app/mock-draft/actions", () => ({ formatRanksAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { default: NewPage, metadata } = await import("./page");
const { createRoomFromSetup, createRoomWithProgress } = await import("./new-room-form");
const { endCreation, hasFreshCreationNote, noteCreationStarted, readCreation, SHOW_AFTER_MS } = await import(
  "@/components/mock-draft/setup/room-creation"
);

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const settings = { teams: 12 } as SetupRoomSettings;
const HOUSE = { id: "values", formatSlug: null } as const;
const Page = () => NewPage({ searchParams: Promise.resolve({}) });

/** The props the page hands the form. */
function formProps(node: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) return node.map(formProps).find(Boolean) ?? null;
  const props = (node as { props?: Record<string, unknown> } | null)?.props;
  if (!props) return null;
  return "formats" in props ? props : formProps(props.children);
}
const open = (query: Record<string, string | string[]> = {}) => NewPage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  enabled.mockResolvedValue(true);
  access.mockResolvedValue({ state: "active", userId: "u" });
  vi.stubGlobal("fetch", fetchMock.mockReset());
  adpDate.mockReset().mockResolvedValue(null);
  readRoom.mockReset().mockResolvedValue({ ok: false, code: "room_closed" });
  readLeague.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("the setup page", () => {
  it("is not found with the feature off", async () => {
    enabled.mockResolvedValue(false);
    await expect(Page()).rejects.toThrow("NOT_FOUND");
  });

  it("is an error, not a missing page, when the settings cannot be read", async () => {
    enabled.mockRejectedValue(new Error("settings read failed"));
    await expect(Page()).rejects.toThrow("settings read failed");
  });

  it("sends a visitor to sign in and back", async () => {
    access.mockResolvedValue({ state: "guest" });
    await expect(Page()).rejects.toThrow("REDIRECT /login?next=%2Fmock-draft%2Fnew");
  });

  it("keeps the room to run again through sign in, and no other key", async () => {
    access.mockResolvedValue({ state: "guest" });
    const query = { from: "abc123def4", teams: "10", next: "//evil.test" };
    const back = "/mock-draft/new?from=abc123def4";
    await expect(open(query)).rejects.toThrow(`REDIRECT /login?next=${encodeURIComponent(back)}`);
    expect(readRoom).not.toHaveBeenCalled();
  });

  it("keeps the league through sign in, by its id only", async () => {
    access.mockResolvedValue({ state: "guest" });
    const back = encodeURIComponent("/mock-draft/new?league=1312");
    await expect(open({ league: "1312", teams: "10" })).rejects.toThrow(`REDIRECT /login?next=${back}`);
    const plain = encodeURIComponent("/mock-draft/new");
    await expect(open({ league: "1312/../x" })).rejects.toThrow(new RegExp(`next=${plain}$`));
    expect(readLeague).not.toHaveBeenCalled();
  });

  it("has a main landmark and stays out of search", async () => {
    const page = (await Page()) as { type: string; props: { id: string } };
    expect(page.type).toBe("main");
    expect(page.props.id).toBe("main");
    expect(metadata.robots).toEqual({ index: false });
  });
});

describe("what the setup form is given", () => {
  it("draws without waiting for any ADP date", async () => {
    expect(formProps(await open())).not.toHaveProperty("adpDates");
    expect(adpDate).not.toHaveBeenCalled();
  });

  it("fills the form from the finished room, checked again here", async () => {
    readRoom.mockResolvedValue({
      ok: true,
      data: { cpuPlans: ["mix", "rebuild"], settings: {
        roomName: "Friday draft",
        draftKind: "dynasty-startup",
        formatSlug: "one",
        teams: 8,
        rounds: 25,
        lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 0, K: 0, DEF: 0 },
        draftOrder: "linear",
        seatOrder: "manual",
        pickTimerSeconds: null,
        cpuAutopick: true,
        cpuPickSpeedSeconds: 0,
        rookiePicks: false,
        rookieRounds: 4,
        watch: "seated",
        chat: false,
      } },
    });
    const prefill = formProps(await open({ from: "abc123def4" }))?.prefill;
    expect(readRoom).toHaveBeenCalledWith({ userId: "u", settings: { feature: { enabled: true }, blockedWords: ["badword"] } }, "abc123def4");
    expect(prefill).toMatchObject({ formatSlug: "one", rounds: 25, chat: false, notAllowed: ["teams"] });
    expect(prefill).toHaveProperty("cpuPlans", ["mix", "rebuild"]);
    expect(prefill).not.toHaveProperty("teams");
    expect(prefill).not.toHaveProperty("roomName");
    expect(JSON.stringify(prefill)).not.toContain("abc123def4");
  });

  it("is the plain form with no room named, and with no access to it", async () => {
    expect(formProps(await open({ teams: "10" }))?.prefill).toBeNull();
    expect(readRoom).not.toHaveBeenCalled();
    expect(formProps(await open({ from: "abc123def4" }))?.prefill).toBeNull();
  });

  it.each(["failed", "rate_limited"])("says the settings did not load: %s", async (code) => {
    readRoom.mockResolvedValue({ ok: false, code });
    expect(formProps(await open({ from: "abc123def4" }))?.prefill).toEqual({ unread: true });
  });
});

describe("what a league fills in", () => {
  const league = {
    name: "DARN",
    totalRosters: 14,
    rosterPositions: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "SUPER_FLEX", ...Array<string>(14).fill("BN")],
    scoringSettings: { rec: 1 },
    settings: { type: 2 },
  };

  it("works every setting out from the id, and takes none from the address", async () => {
    readLeague.mockResolvedValue({ ok: true, league, resolvedFormatSlug: "sf" });
    const props = formProps(await open({ league: "1312", teams: "10", rounds: "12" }));
    expect(readLeague).toHaveBeenCalledWith("u", "1312");
    expect(props?.prefill).toMatchObject({ leagueName: "DARN", leagueId: "1312", roomName: "DARN mock draft", formatSlug: "sf", teams: 14, rounds: 22 });
    expect(props?.leagueProblem).toBeNull();
  });

  it("offers the usual room name when the league's has a blocked word", async () => {
    readLeague.mockResolvedValue({ ok: true, league: { ...league, name: "BadWord FC" }, resolvedFormatSlug: "sf" });
    const prefill = formProps(await open({ league: "1312" }))?.prefill as { roomName?: string; teams: number };
    expect(prefill.roomName).toBeUndefined();
    expect(prefill.teams).toBe(14);
  });

  it("is the plain form with a reason when the league cannot be used", async () => {
    const problem = { code: "failed", leagueId: "1312" };
    readLeague.mockResolvedValue({ ok: false, problem });
    const props = formProps(await open({ league: "1312" }));
    expect(props?.prefill).toBeNull();
    expect(props?.leagueProblem).toEqual(problem);
  });

  it("is not read on a plain visit, or when a finished room is named", async () => {
    await open();
    await open({ from: "abc123def4", league: "1312" });
    expect(readLeague).not.toHaveBeenCalled();
  });
});

describe("creating a room", () => {
  it("answers the code and does not save the usual order", async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true, data: { code: "abcde12345" } }));
    expect(await createRoomFromSetup(settings, HOUSE)).toEqual({ ok: true, code: "abcde12345" });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/mock-draft");
  });

  it("saves another order, and still answers ok when only that fails", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { ok: true, data: { code: "abcde12345" } }));
    fetchMock.mockResolvedValueOnce(reply(503, { ok: false, code: "failed", error: "x" }));
    expect(await createRoomFromSetup(settings, { id: "adp" })).toEqual({
      ok: true,
      code: "abcde12345",
      orderingFailed: true,
    });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/mock-draft/abcde12345/order");
  });

  it("hands back a refusal with the open rooms, and throws when nothing answered", async () => {
    const openRooms = [{ code: "a", name: "A" }];
    fetchMock.mockResolvedValueOnce(reply(409, { ok: false, code: "too_many_rooms", error: "Too many.", openRooms }));
    expect(await createRoomFromSetup(settings, HOUSE)).toMatchObject({ ok: false, message: "Too many.", openRooms });
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(createRoomFromSetup(settings, HOUSE)).rejects.toThrow();
  });
});

describe("creating a room with its loading page", () => {
  const notes = new Map<string, string>();
  beforeEach(() => {
    notes.clear();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => notes.get(key) ?? null,
        setItem: (key: string, value: string) => void notes.set(key, value),
        removeItem: (key: string) => void notes.delete(key),
      },
    });
  });
  afterEach(() => {
    endCreation();
    vi.useRealTimers();
  });

  /** Answers once the loading page is up. */
  const slow = async (answer: () => unknown) => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(() => new Promise((done) => setTimeout(done, SHOW_AFTER_MS + 100)).then(answer));
    const sent = createRoomWithProgress(settings, HOUSE).catch(() => null);
    await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 100);
    return sent;
  };

  it("ends the loading page on a lost answer and keeps the note", async () => {
    await slow(() => {
      throw new TypeError("offline");
    });
    expect(readCreation().phase).toBe("idle");
    expect(hasFreshCreationNote()).toBe(true);
  });

  it("keeps no note of a room that was refused, but keeps an older one", async () => {
    const no = reply(503, { ok: false, code: "failed", error: "The room was not created. Try again." });
    fetchMock.mockResolvedValueOnce(no);
    await createRoomWithProgress(settings, HOUSE);
    expect(hasFreshCreationNote()).toBe(false);
    noteCreationStarted();
    fetchMock.mockResolvedValueOnce(no);
    await createRoomWithProgress(settings, HOUSE);
    expect(hasFreshCreationNote()).toBe(true);
  });

  it("does not repeat the form's words on the loading page's failure", async () => {
    await slow(() => reply(503, { ok: false, code: "failed", error: "The room was not created. Try again." }));
    expect(readCreation().failure).toMatchObject({ code: "failed", message: "Something went wrong on our side." });
  });

  it.each([
    ["room_closed", 404, "This room is closed.", "Mock drafts are switched off right now. Check back soon."],
    ["rate_limited", 429, "You are doing that too quickly.", "You are doing that too quickly."],
    ["create_limit", 429, "Create a room again in about 9 minutes.", "Create a room again in about 9 minutes."],
    ["suspended", 403, "This account is suspended.", "This account is suspended."],
    ["invalid_input", 400, "Refresh the page and try again.", "Refresh the page and try again."],
    ["signed_out", 401, "Sign in to use mock drafts.", "Sign in to use mock drafts."],
  ])("says what is true for %s", async (code, status, error, words) => {
    await slow(() => reply(status, { ok: false, code, error }));
    expect(readCreation().failure?.code).toBe(code);
    expect(readCreation().failure?.message).toMatch(words);
  });

  it("counts a step for saving another order, and ends on the code", async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true, data: { code: "abcde12345" } }));
    await createRoomWithProgress(settings, { id: "adp" });
    expect(readCreation()).toMatchObject({
      steps: ["create", "order", "open", "lobby"],
      step: "open",
      code: "abcde12345",
    });
  });

  it("leaves open rooms to the form, and passes on a lost answer", async () => {
    const openRooms = [{ code: "a", name: "A" }];
    fetchMock.mockResolvedValueOnce(reply(409, { ok: false, code: "too_many_rooms", error: "Too many.", openRooms }));
    await createRoomWithProgress(settings, HOUSE);
    expect(readCreation().phase).toBe("idle");
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(createRoomWithProgress(settings, HOUSE)).rejects.toThrow();
  });
});
