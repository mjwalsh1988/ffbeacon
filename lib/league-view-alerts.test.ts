/**
 * The league view cap alert.
 *
 * Pinned here: the recorder can never throw or hang a refused page, it skips
 * the verdict that means the database is down, and the threshold and cooldown
 * decision the cron acts on.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bucketShare,
  capKeyOf,
  decideLeagueViewAlert,
  describeCap,
  flushLeagueViewRefusals,
  recordLeagueViewRefusal,
  resetLeagueViewRefusalBuffer,
  refusalWindowStartMs,
  summarizeRefusals,
  type RefusalCounterRow,
} from "@/lib/league-view-alerts";
import {
  ANON_PER_IP_MAX,
  ANON_PER_LEAGUE_MAX,
  ANON_SITE_MAX,
  MEMBER_MAX,
  MEMBER_SITE_MAX,
} from "@/lib/league-view-gate";
import {
  DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS,
  mergeLeagueViewAlertSettings,
  validateLeagueViewAlertSettings,
} from "@/lib/league-view-alert-settings";

const HOUR = 3_600_000;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetLeagueViewRefusalBuffer();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("recordLeagueViewRefusal", () => {
  it("posts the reason, audience and league to the counter function with the secret key", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "1180226388123", signedIn: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://example.supabase.co/rest/v1/rpc/record_league_view_refusal");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      p_reason: "site",
      p_audience: "anonymous",
      p_sleeper_league_id: "1180226388123",
      p_count: 1,
    });
    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe("test-secret");
    expect(headers.authorization).toBe("Bearer test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("records a signed-in reader as a member", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await recordLeagueViewRefusal({ reason: "member", sleeperLeagueId: "42", signedIn: true });

    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      p_reason: "member",
      p_audience: "member",
      p_sleeper_league_id: "42",
      p_count: 1,
    });
  });

  it("buffers a burst and writes one call per key with its count", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    // The first refusal after a quiet spell is written at once.
    await recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "42", signedIn: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The burst behind it is held in memory, not written one by one.
    for (let i = 0; i < 50; i += 1) {
      await recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "42", signedIn: false });
    }
    await recordLeagueViewRefusal({ reason: "address", sleeperLeagueId: "7", signedIn: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await flushLeagueViewRefusals();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const bodies = fetchMock.mock.calls.slice(1).map((call) => JSON.parse(String(call[1].body)));
    expect(bodies).toContainEqual({
      p_reason: "site",
      p_audience: "anonymous",
      p_sleeper_league_id: "42",
      p_count: 50,
    });
    expect(bodies).toContainEqual({
      p_reason: "address",
      p_audience: "anonymous",
      p_sleeper_league_id: "7",
      p_count: 1,
    });

    // Nothing is written twice.
    await flushLeagueViewRefusals();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does nothing when the verdict was unavailable", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await recordLeagueViewRefusal({ reason: "unavailable", sleeperLeagueId: "42", signedIn: false });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing for a suspended account, which is not a cap being hit", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await recordLeagueViewRefusal({ reason: "suspended", sleeperLeagueId: "42", signedIn: true });
    await flushLeagueViewRefusals();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(
      recordLeagueViewRefusal({ reason: "league", sleeperLeagueId: "42", signedIn: false }),
    ).resolves.toBeUndefined();
  });

  it("resolves when the request times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }),
    );
    await expect(
      recordLeagueViewRefusal({ reason: "address", sleeperLeagueId: "42", signedIn: false }),
    ).resolves.toBeUndefined();
  });

  it("resolves on a non-200 answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 500 })),
    );
    await expect(
      recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "42", signedIn: true }),
    ).resolves.toBeUndefined();
  });

  it("resolves without a request when the environment is not configured", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "42", signedIn: false }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bounds a very long league id from the address bar", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await recordLeagueViewRefusal({ reason: "site", sleeperLeagueId: "9".repeat(5000), signedIn: false });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.p_sleeper_league_id.length).toBe(64);
  });
});

describe("describeCap", () => {
  it("names each cap in plain words with the gate's current limit", () => {
    expect(describeCap("site", "anonymous")).toEqual({
      label: "Signed-out readers, site-wide cap",
      traffic: "Signed-out",
      limit: `${ANON_SITE_MAX} signed-out league page loads across the whole site every 5 minutes`,
    });
    expect(describeCap("address", "anonymous").limit).toContain(String(ANON_PER_IP_MAX));
    expect(describeCap("league", "anonymous").limit).toContain(String(ANON_PER_LEAGUE_MAX));
    expect(describeCap("member", "member").label).toBe("Signed-in members, per-account cap");
    expect(describeCap("member", "member").limit).toContain(String(MEMBER_MAX));
    expect(describeCap("site", "member").label).toBe("Signed-in members, site-wide cap");
    expect(describeCap("site", "member").limit).toContain(String(MEMBER_SITE_MAX));
  });

  it("still describes a pairing the gate does not produce", () => {
    const cap = describeCap("address", "member");
    expect(cap.traffic).toBe("Signed-in");
    expect(cap.limit).toBeNull();
  });
});

describe("the last 60 minutes", () => {
  const TEN = Date.UTC(2026, 10, 28, 10, 0, 0);
  const row = (
    bucketMs: number,
    reason: string,
    audience: string,
    league: string,
    count: number,
  ): RefusalCounterRow => ({
    hour_bucket: new Date(bucketMs).toISOString(),
    reason,
    audience,
    sleeper_league_id: league,
    refusal_count: count,
  });

  it("counts the current hour in full and the previous hour by the share still in the window", () => {
    const now = TEN + 15 * 60_000;
    expect(bucketShare(TEN, now)).toBe(1);
    expect(bucketShare(TEN - HOUR, now)).toBeCloseTo(0.75);
    expect(bucketShare(TEN - 2 * HOUR, now)).toBe(0);
    expect(bucketShare(TEN + HOUR, now)).toBe(0);
    // On the hour the previous hour is exactly the last 60 minutes.
    expect(bucketShare(TEN - HOUR, TEN)).toBe(1);
    expect(refusalWindowStartMs(now)).toBe(TEN - HOUR);
  });

  it("totals per cap, keeps signed-in and signed-out apart, and ranks the leagues", () => {
    const now = TEN + 30 * 60_000;
    const summaries = summarizeRefusals(
      [
        row(TEN, "site", "anonymous", "111", 20),
        row(TEN, "site", "anonymous", "222", 6),
        row(TEN - HOUR, "site", "anonymous", "111", 10), // half counts: 5
        row(TEN - HOUR, "site", "anonymous", "other", 4), // half counts: 2
        row(TEN - 2 * HOUR, "site", "anonymous", "111", 500), // outside the window
        row(TEN, "site", "member", "111", 3),
      ],
      now,
    );

    expect(summaries.map((s) => [s.capKey, s.refusals])).toEqual([
      ["site:anonymous", 33],
      ["site:member", 3],
    ]);
    expect(summaries[0].leagues).toEqual([
      { sleeperLeagueId: "111", refusals: 25 },
      { sleeperLeagueId: "222", refusals: 6 },
      { sleeperLeagueId: "other", refusals: 2 },
    ]);
    expect(capKeyOf("site", "anonymous")).toBe("site:anonymous");
  });

  it("returns nothing when there are no rows", () => {
    expect(summarizeRefusals([], TEN)).toEqual([]);
  });
});

describe("decideLeagueViewAlert", () => {
  const now = Date.UTC(2026, 10, 28, 10, 15, 0);
  const base = { threshold: 25, cooldownHours: 6, lastSentAtMs: null, nowMs: now };

  it("stays quiet below the threshold", () => {
    expect(decideLeagueViewAlert({ ...base, refusals: 24 })).toEqual({
      send: false,
      reason: "below the threshold",
    });
  });

  it("alerts at the threshold and above when no alert has gone out", () => {
    expect(decideLeagueViewAlert({ ...base, refusals: 25 })).toEqual({ send: true });
    expect(decideLeagueViewAlert({ ...base, refusals: 900 })).toEqual({ send: true });
  });

  it("holds back inside the cooldown, however high the count", () => {
    expect(
      decideLeagueViewAlert({ ...base, refusals: 900, lastSentAtMs: now - 5 * HOUR - 59 * 60_000 }),
    ).toEqual({ send: false, reason: "already alerted inside the cooldown" });
  });

  it("alerts again once the cooldown has passed", () => {
    expect(decideLeagueViewAlert({ ...base, refusals: 25, lastSentAtMs: now - 6 * HOUR })).toEqual({
      send: true,
    });
  });

  it("follows the cooldown that is set", () => {
    expect(
      decideLeagueViewAlert({ ...base, cooldownHours: 1, refusals: 25, lastSentAtMs: now - 2 * HOUR }),
    ).toEqual({ send: true });
    expect(
      decideLeagueViewAlert({ ...base, cooldownHours: 24, refusals: 25, lastSentAtMs: now - 23 * HOUR }),
    ).toEqual({ send: false, reason: "already alerted inside the cooldown" });
  });
});

describe("alert settings", () => {
  it("defaults to 25 refusals an hour, a 6 hour cooldown and the shared recipient", () => {
    expect(DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS).toEqual({
      refusalsPerHourThreshold: 25,
      cooldownHours: 6,
      recipient: "",
    });
    expect(validateLeagueViewAlertSettings(DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS).ok).toBe(true);
  });

  it("fills a missing or damaged row with the defaults", () => {
    expect(mergeLeagueViewAlertSettings(null)).toEqual(DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS);
    expect(mergeLeagueViewAlertSettings("garbage")).toEqual(DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS);
    expect(
      mergeLeagueViewAlertSettings({ refusalsPerHourThreshold: 0, cooldownHours: 12, recipient: 7 }),
    ).toEqual({ refusalsPerHourThreshold: 25, cooldownHours: 12, recipient: "" });
  });

  it("refuses out-of-bounds numbers, fractions and anything that is not one address", () => {
    const d = DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS;
    expect(validateLeagueViewAlertSettings({ ...d, refusalsPerHourThreshold: 0 }).ok).toBe(false);
    expect(validateLeagueViewAlertSettings({ ...d, refusalsPerHourThreshold: 2.5 }).ok).toBe(false);
    expect(validateLeagueViewAlertSettings({ ...d, cooldownHours: 169 }).ok).toBe(false);
    expect(validateLeagueViewAlertSettings({ ...d, recipient: "not an address" }).ok).toBe(false);
    expect(validateLeagueViewAlertSettings({ ...d, recipient: "a@b.com, c@d.com" }).ok).toBe(false);
    expect(validateLeagueViewAlertSettings({ ...d, recipient: " owner@example.com " })).toEqual({
      ok: true,
      settings: { ...d, recipient: "owner@example.com" },
    });
  });
});
