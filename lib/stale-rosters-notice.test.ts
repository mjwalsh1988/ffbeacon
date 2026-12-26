import { describe, expect, it } from "vitest";
import { staleRostersNotice } from "./stale-rosters-notice";

describe("staleRostersNotice", () => {
  it("says nothing when every league was current", () => {
    expect(staleRostersNotice(undefined)).toBeNull();
    expect(staleRostersNotice({ outdated: [], checkFailed: false })).toBeNull();
  });

  it("names each league with its last sync, and counts past five", () => {
    const one = staleRostersNotice({ outdated: [{ name: "Home", lastSyncedAt: "2026-09-01T16:00:00Z" }] });
    expect(one).toContain("This league was not refreshed");
    expect(one).toMatch(/Home \(last synced .*2026.*E[DS]T\)/);
    const many = staleRostersNotice({
      outdated: Array.from({ length: 7 }, (_, i) => ({ name: `L${i}`, lastSyncedAt: null })),
    });
    expect(many).toContain("L4 (last sync time unknown); and 2 more leagues.");
    expect(many).not.toContain("L5");
  });

  it("says so when the check itself failed", () => {
    expect(staleRostersNotice({ checkFailed: true })).toContain("could not check");
  });
});
