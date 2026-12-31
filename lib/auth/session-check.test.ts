import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkSession } from "./session-check";

const withReply = (reply: () => Promise<unknown>) =>
  checkSession({ auth: { getUser: reply } } as unknown as Parameters<typeof checkSession>[0]);
const withError = (error: unknown) => withReply(async () => ({ data: { user: null }, error }));

describe("checkSession", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("names the signed-in player", async () => {
    expect(await withReply(async () => ({ data: { user: { id: "u1" } }, error: null }))).toEqual({
      state: "user",
      userId: "u1",
    });
  });

  it.each([
    ["no session", { name: "AuthSessionMissingError", status: 400 }],
    ["a deleted account", { name: "AuthApiError", status: 403 }],
    ["no error at all", null],
  ])("reads %s as a guest", async (_label, error) => {
    expect(await withError(error)).toEqual({ state: "guest" });
  });

  it.each([
    ["a network failure", { name: "AuthRetryableFetchError", status: 0 }],
    ["a gateway error", { name: "AuthRetryableFetchError", status: 503 }],
    ["a server error", { name: "AuthApiError", status: 500 }],
    ["a rate limit", { name: "AuthApiError", status: 429 }],
    ["an unreadable reply", { name: "AuthUnknownError" }],
  ])("never reads %s as a guest", async (_label, error) => {
    expect(await withError(error)).toEqual({ state: "unchecked" });
  });

  it("never reads a thrown error as a guest", async () => {
    expect(await withReply(async () => Promise.reject(new Error("down")))).toEqual({ state: "unchecked" });
  });
});
