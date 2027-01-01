import { describe, expect, it } from "vitest";
import { INVITE_METADATA, inviteSignInHref } from "./invite-links";

describe("inviteSignInHref", () => {
  it("carries a well formed code back to the room", () => {
    expect(inviteSignInHref("abc123xyz9")).toBe("/login?next=%2Fmock-draft%2Fabc123xyz9");
  });

  it("drops anything that is not a share code", () => {
    for (const hostile of [
      "",
      "abc123xyz",
      "abc123xyz99",
      "ABC123XYZ9",
      "//evil.com",
      "../../admin",
      "abc123xy?9",
      "abc123xy&9",
      "abc123xyz9\n",
      "abc%2F%2Fevi",
      undefined,
      null,
      1234567890,
      ["abc123xyz9"],
    ]) {
      expect(inviteSignInHref(hostile)).toBe("/login");
    }
  });

  it("keeps the invitation out of search", () => {
    expect(INVITE_METADATA.robots).toEqual({ index: false });
  });
});
