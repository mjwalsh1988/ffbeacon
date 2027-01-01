import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_ANSWER_LINE, callRoomApi, roomApi } from "./room-api";

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());

describe("room requests", () => {
  it("sends the site's header on reads and changes", async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true, data: 1 }));
    const api = roomApi("abcde12345");
    expect(await api.get()).toEqual({ ok: true, data: 1 });
    await api.post("/pick", { pickNo: 3, entryId: "p:x" });
    const [read, change] = fetchMock.mock.calls;
    expect(read[0]).toBe("/api/mock-draft/abcde12345");
    expect(read[1]).toMatchObject({ method: "GET", headers: { "x-requested-with": "ff-beacon" } });
    expect(change[1]).toMatchObject({
      method: "POST",
      headers: { "x-requested-with": "ff-beacon" },
      body: '{"pickNo":3,"entryId":"p:x"}',
    });
  });

  it("keeps the server's words and the room it named", async () => {
    const room = { version: 9 };
    fetchMock.mockResolvedValue(reply(409, { ok: false, error: "Taken.", code: "player_taken", room }));
    expect(await callRoomApi("/x", {})).toMatchObject({ ok: false, message: "Taken.", code: "player_taken", room });
  });

  it("reads a suspension, which has no ok field", async () => {
    fetchMock.mockResolvedValue(reply(403, { error: "Suspended.", code: "suspended" }));
    expect(await callRoomApi("/x")).toMatchObject({ ok: false, code: "suspended" });
  });

  it("calls a lost connection and a page that is not ours no answer", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await callRoomApi("/x")).toMatchObject({ code: "no_answer", message: NO_ANSWER_LINE });
    fetchMock.mockResolvedValueOnce(reply(502, { nope: 1 }));
    expect(await callRoomApi("/x")).toMatchObject({ code: "no_answer", status: 502 });
  });

  it("waits longer for a start, which builds the player list, than for anything else", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))),
    );
    const done = { start: false, pick: false };
    const api = roomApi("abcde12345");
    void api.post("/start").then(() => (done.start = true));
    void api.post("/pick").then(() => (done.pick = true));
    await vi.advanceTimersByTimeAsync(16_000);
    expect(done).toEqual({ start: false, pick: true });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(done.start).toBe(true);
    vi.useRealTimers();
  });
});
