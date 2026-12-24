import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSharePictureToken,
  sharePicturePath,
  signedPictureCache,
  verifySharePictureToken,
} from "./share-picture-token";

vi.mock("server-only", () => ({}));

const NOW = new Date("2027-03-01T12:00:00Z");
const DAY = 86_400_000;
const mine = { sleeperLeagueId: "123", rosterId: 1 };
const make = (over: object = {}, now = NOW) => createSharePictureToken({ ...mine, userId: "u", ...over }, now)!;

beforeEach(() => vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret"));
afterEach(() => vi.unstubAllEnvs());

describe("the signed picture link", () => {
  it("names its account for its own team, for at least 7 days and under 8", () => {
    const token = make();
    expect(verifySharePictureToken(token, mine, NOW)).toEqual({
      userId: "u",
      expiresAt: new Date("2027-03-09T00:00:00Z"),
    });
    expect(verifySharePictureToken(token, mine, new Date(NOW.getTime() + 7 * DAY))).not.toBeNull();
    expect(verifySharePictureToken(token, mine, new Date(NOW.getTime() + 8 * DAY))).toBeNull();
  });

  it("is refused for another roster or league", () => {
    expect(verifySharePictureToken(make(), { ...mine, rosterId: 2 }, NOW)).toBeNull();
    expect(verifySharePictureToken(make(), { ...mine, sleeperLeagueId: "124" }, NOW)).toBeNull();
  });

  it("is refused with a later expiry or any edited byte", () => {
    const [expires, sealed] = make().split(".");
    expect(verifySharePictureToken(`${Number(expires) + 86_400}.${sealed}`, mine, NOW)).toBeNull();
    for (let at = 0; at < sealed.length; at += 1) {
      const edited = sealed.slice(0, at) + (sealed[at] === "A" ? "B" : "A") + sealed.slice(at + 1);
      expect(verifySharePictureToken(`${expires}.${edited}`, mine, NOW)).toBeNull();
    }
    expect(verifySharePictureToken(`${expires}.${sealed.slice(0, -4)}`, mine, NOW)).toBeNull();
  });

  it("has one spelling per account", () => {
    const uuid = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    const token = make({ userId: uuid });
    expect(verifySharePictureToken(token, mine, NOW)?.userId).toBe(uuid);
    const last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const good = [...last].filter((c) => verifySharePictureToken(token.slice(0, -1) + c, mine, NOW));
    expect(good).toEqual([token.at(-1)]);
    expect(make({ userId: "another" })).not.toBe(token);
  });

  it("refuses a link in the old format, even with its old signature", () => {
    const key = createHmac("sha256", "test-secret").update("ffbeacon:game-plan-share-picture:v1").digest();
    const expires = "1804550400";
    const tag = createHmac("sha256", key).update("account|u").digest("base64url").slice(0, 16);
    const signature = createHmac("sha256", key).update(`picture|123|1|${tag}|${expires}`).digest("base64url");
    expect(verifySharePictureToken(`${expires}.${tag}.${signature}`, mine, NOW)).toBeNull();
  });

  it.each([null, "", "x", "1.2.3"])("is refused when missing or junk (%j)", (token) => {
    expect(verifySharePictureToken(token, mine, NOW)).toBeNull();
  });

  it("fails closed without the server secret, and with another one", () => {
    const token = make();
    vi.stubEnv("SUPABASE_SECRET_KEY", "another");
    expect(verifySharePictureToken(token, mine, NOW)).toBeNull();
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(verifySharePictureToken(token, mine, NOW)).toBeNull();
    expect(createSharePictureToken({ ...mine, userId: "u" }, NOW)).toBeNull();
  });

  it("is the same all day, names no account and needs no escaping", () => {
    expect(make({}, new Date("2027-03-01T23:00:00Z"))).toBe(make());
    const path = sharePicturePath("123", 1, make({ userId: "user-id-in-full" }));
    expect(path).not.toContain("user-id-in-full");
    const sealed = path.slice(path.lastIndexOf(".") + 1);
    expect(Buffer.from(sealed, "base64url").toString("latin1")).not.toContain("user-id");
    expect(new URL(path, "http://x").search).toBe(path.slice(path.indexOf("?")));
  });

  it("keeps a copy for minutes, and never past the expiry", () => {
    expect(signedPictureCache(NOW, new Date(NOW.getTime() + DAY))).toBe("public, max-age=60, s-maxage=120");
    expect(signedPictureCache(NOW, new Date(NOW.getTime() + 60_000))).toBe("public, max-age=60, s-maxage=60");
  });
});
