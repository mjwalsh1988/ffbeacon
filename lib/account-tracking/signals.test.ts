/**
 * Request signals. The thing pinned hardest: a raw address never comes out of
 * captureRequestSignals, in any field, whatever the headers hold.
 */

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  USER_AGENT_MAX_CHARS,
  captureRequestSignals,
} from "@/lib/account-tracking/signals";

const ADDRESS = "203.0.113.77";
const SALT = "test-salt";

beforeEach(() => {
  vi.stubEnv("SIGNAL_SCOUT_IP_SALT", SALT);
  vi.stubEnv("LEAGUE_SYNC_IP_SALT", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("captureRequestSignals", () => {
  it("never returns the raw address, in any field", async () => {
    const signals = await captureRequestSignals(
      new Headers({
        "x-vercel-forwarded-for": ADDRESS,
        "x-real-ip": ADDRESS,
        "x-forwarded-for": `198.51.100.1, ${ADDRESS}`,
        "x-vercel-ip-country": "US",
        "x-vercel-ip-as-number": "7922",
        "user-agent": "Mozilla/5.0 (test)",
      }),
    );
    expect(JSON.stringify(signals)).not.toContain(ADDRESS);
    expect(JSON.stringify(signals)).not.toContain("198.51.100.1");
    expect(signals.addressHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes the trusted address with the salt, the way the league page budget does", async () => {
    const signals = await captureRequestSignals(new Headers({ "x-real-ip": ADDRESS }));
    const expected = createHash("sha256").update(`${SALT}:${ADDRESS}`).digest("hex");
    expect(signals.addressHash).toBe(expected);
  });

  it("gives a different hash for a different salt or a different address", async () => {
    const first = await captureRequestSignals(new Headers({ "x-real-ip": ADDRESS }));
    const other = await captureRequestSignals(new Headers({ "x-real-ip": "203.0.113.78" }));
    vi.stubEnv("SIGNAL_SCOUT_IP_SALT", "another-salt");
    const resalted = await captureRequestSignals(new Headers({ "x-real-ip": ADDRESS }));
    expect(other.addressHash).not.toBe(first.addressHash);
    expect(resalted.addressHash).not.toBe(first.addressHash);
  });

  it("prefers LEAGUE_SYNC_IP_SALT, the same order the gate reads them in", async () => {
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", "league-salt");
    const signals = await captureRequestSignals(new Headers({ "x-real-ip": ADDRESS }));
    expect(signals.addressHash).toBe(
      createHash("sha256").update(`league-salt:${ADDRESS}`).digest("hex"),
    );
  });

  it("uses the trusted address and ignores the client-controlled leftmost hop", async () => {
    const spoofed = await captureRequestSignals(
      new Headers({ "x-forwarded-for": `10.9.8.7, ${ADDRESS}` }),
    );
    const plain = await captureRequestSignals(new Headers({ "x-real-ip": ADDRESS }));
    expect(spoofed.addressHash).toBe(plain.addressHash);
  });

  it("stores no hash when no address resolves", async () => {
    const signals = await captureRequestSignals(new Headers());
    expect(signals).toEqual({
      addressHash: null,
      country: null,
      networkNumber: null,
      userAgent: null,
    });
  });

  it("stores no hash in production without a salt, and still does not throw", async () => {
    vi.stubEnv("SIGNAL_SCOUT_IP_SALT", "");
    vi.stubEnv("NODE_ENV", "production");
    const signals = await captureRequestSignals(
      new Headers({ "x-real-ip": ADDRESS, "x-vercel-ip-country": "CA" }),
    );
    expect(signals.addressHash).toBeNull();
    expect(signals.country).toBe("CA");
    expect(JSON.stringify(signals)).not.toContain(ADDRESS);
  });

  it("reads the country as two uppercase letters or not at all", async () => {
    const read = async (value: string) =>
      (await captureRequestSignals(new Headers({ "x-vercel-ip-country": value }))).country;
    expect(await read("us")).toBe("US");
    expect(await read("GB")).toBe("GB");
    expect(await read("USA")).toBeNull();
    expect(await read("1")).toBeNull();
    expect(await read("")).toBeNull();
  });

  it("reads the network number as a positive integer that fits the column", async () => {
    const read = async (value: string) =>
      (await captureRequestSignals(new Headers({ "x-vercel-ip-as-number": value }))).networkNumber;
    expect(await read("16509")).toBe(16509);
    expect(await read("0")).toBeNull();
    expect(await read("-5")).toBeNull();
    expect(await read("AS16509")).toBeNull();
    expect(await read("4294967295")).toBeNull();
    expect(await read("1.5")).toBeNull();
  });

  it("cuts the user agent to a sane length and drops control characters", async () => {
    const long = await captureRequestSignals(new Headers({ "user-agent": "a".repeat(2_000) }));
    expect(long.userAgent).toHaveLength(USER_AGENT_MAX_CHARS);
    const odd = await captureRequestSignals(
      new Headers({ "user-agent": `Mozilla${String.fromCharCode(9)}5.0` }),
    );
    expect(odd.userAgent).toBe("Mozilla 5.0");
  });

  it("never throws, even on something that is not a Headers object", async () => {
    const signals = await captureRequestSignals(null as unknown as Headers);
    expect(signals).toEqual({
      addressHash: null,
      country: null,
      networkNumber: null,
      userAgent: null,
    });
  });
});
