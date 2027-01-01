/** The share picture for people in the room: who may draw it and what it never shows. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardInput } from "@/lib/mock-draft/draft-card-fixtures";

const CODE = "abcde12345";
const h = vi.hoisted(() => ({ on: true, broken: false, state: "member", result: null as unknown, drawn: "", height: 0 }));
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: React.ReactElement, options: { height: number; headers: Record<string, string> }) {
      super("png", { headers: options.headers });
      h.drawn = renderToStaticMarkup(element);
      h.height = options.height;
    }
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
vi.mock("@/lib/mock-draft/server/read-results", () => ({ readRoomResults: async () => h.result }));
vi.mock("@/lib/mock-draft/server/load-players", () => ({
  loadResultPlayers: async () => ({ playerSlugs: {}, entries: [] }),
}));
vi.mock("@/lib/mock-draft/server/access", () => ({
  isRoomCode: (value: unknown) => typeof value === "string" && /^[0-9a-z]{10}$/.test(value),
}));
vi.mock("@/lib/og/assets", async (original) => ({
  ...(await original<object>()),
  loadRemoteImages: async (urls: unknown[]) => urls.map(() => null),
}));
vi.mock("@/lib/og/picture-request", async (original) => ({
  ...(await original<object>()),
  refuseOverPictureLimit: async () => null,
}));

const { GET } = await import("./route");
const { PICTURE_DESCRIPTION_HEADER } = await import("@/lib/picture-description");

const get = (query = "?seat=2", code = CODE) =>
  GET(new Request(`https://ffbeacon.com/mock-draft/${code}/results/image${query}`), {
    params: Promise.resolve({ code }),
  });

const results = () => {
  const { teams, rounds, lineup, ...input } = cardInput();
  return {
    ok: true,
    data: {
      ...input,
      finished: true,
      roomName: "Secret Room",
      settings: { teams, rounds, lineup },
      seats: [
        { seat: 1, displayName: "Olive Owner", teamName: "Olive's Team" },
        { seat: 2, displayName: "Jo Real", teamName: "Night Owls" },
        { seat: 3, displayName: null, teamName: null },
      ],
      gradesFailed: false,
    },
  };
};

beforeEach(() => {
  h.on = true;
  h.broken = false;
  h.state = "member";
  h.drawn = "";
  h.result = results();
});

describe("mock draft share picture", () => {
  it("draws the team's card, and only the reader's own browser may keep it", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=60");
    expect(h.height).toBe(630);
    for (const words of ["NIGHT OWLS", "B+", "2nd of 4", "Superflex", "FF Beacon"]) expect(h.drawn).toContain(words);
    const said = decodeURIComponent(response.headers.get(PICTURE_DESCRIPTION_HEADER) ?? "");
    expect(said).toContain("Night Owls, dynasty startup mock draft. Draft grade B plus, 2nd of 4.");
  });

  it("draws the tall picture too", async () => {
    expect((await get("?seat=2&size=story")).status).toBe(200);
    expect(h.height).toBe(1920);
  });

  it("never draws the room's name, a member's name or another team", async () => {
    await get();
    for (const secret of ["Secret Room", "Jo Real", "Olive", "Other Team Player", "Their"]) {
      expect(h.drawn).not.toContain(secret);
    }
  });

  it("calls a team with no name by its number", async () => {
    await get("?seat=3");
    expect(h.drawn).toContain("TEAM 3");
    expect(h.drawn).toContain("NO GRADE");
  });

  it("refuses a signed-out reader, a switched off feature and a bad address", async () => {
    h.state = "guest";
    expect((await get()).status).toBe(404);
    h.state = "member";
    h.on = false;
    expect((await get()).status).toBe(404);
    h.on = true;
    expect((await get("?seat=02")).status).toBe(404);
    expect((await get("?seat=9")).status).toBe(404);
    expect((await get("?seat=2&x=1")).status).toBe(308);
    expect((await get("?seat=2&size=wide")).status).toBe(308);
    expect(h.drawn).toBe("");
  });

  it("answers 503 that nothing keeps when the settings cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.broken = true;
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(h.drawn).toBe("");
  });

  it("answers 503 for a failed read and 404 for a room it may not open", async () => {
    h.result = { ok: false, code: "failed" };
    const failed = await get();
    expect(failed.status).toBe(503);
    expect(failed.headers.get("Cache-Control")).toBe("no-store");
    h.result = { ok: false, code: "drafters_only" };
    expect((await get()).status).toBe(404);
  });
});
