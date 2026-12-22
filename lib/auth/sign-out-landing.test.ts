import { describe, expect, it } from "vitest";
import { LOCKED_LEAGUE_ROUTES } from "@/lib/league-locked-pages";
import { signOutLanding } from "./sign-out-landing";

const ORIGIN = "https://ffbeacon.com";
const land = (path: string) => signOutLanding(`${ORIGIN}${path}`, ORIGIN);

describe("signOutLanding", () => {
  it("keeps a public page with its query", () => {
    for (const path of [
      "/",
      "/players/some-player?format=dynasty-sf&q=a%20b",
      "/tools/manager-pulse",
      "/tools/trade-calculator",
      "/games/long-shot",
      "/my-beacon-guide",
      "/brief",
      "/leagues/123",
      "/leagues/123/teams",
      "/leagues/123/teams/4",
      "/leagues/123/transactions",
    ]) {
      expect(land(path), path).toBe(path);
    }
  });

  it("sends every locked league section home", () => {
    for (const route of LOCKED_LEAGUE_ROUTES) {
      expect(land(`/leagues/123/${route}`), route).toBe("/");
    }
    expect(land("/leagues/123/matchups/3/4")).toBe("/");
    expect(land("/leagues/123/review")).toBe("/");
  });

  it("sends account pages home", () => {
    for (const path of [
      "/my-beacon",
      "/my-beacon/rankings?tab=1",
      "/admin",
      "/admin/system",
      "/login?next=/my-beacon",
      "/auth/callback",
      "/api/anything",
      "/reset-password",
      "/brief/preview/abc",
      "/tools/manager-pulse/somebody",
      "/tools/trade-calculator/review",
    ]) {
      expect(land(path), path).toBe("/");
    }
  });

  it("reads a locked path through mixed case and encoding", () => {
    expect(land("/My-Beacon")).toBe("/");
    expect(land("/My%2Dbeacon")).toBe("/");
    expect(land("/leagues/123/%57aivers")).toBe("/");
    expect(land("/x/%2e%2e/admin")).toBe("/");
  });

  it("goes home for anything it cannot vouch for", () => {
    const tab = String.fromCharCode(9);
    for (const referer of [
      null,
      "",
      "not a url",
      "//evil.example/x",
      "https://evil.example/rankings",
      "http://ffbeacon.com/rankings",
      "https://ffbeacon.com.evil.example/rankings",
      `${ORIGIN}//evil.example`,
      `${ORIGIN}/%2F%2Fevil.example`,
      `${ORIGIN}/a%5Cb`,
      `${ORIGIN}/my-beacon%2Frankings`,
      `${ORIGIN}/a/${tab}/b`,
      `${ORIGIN}/%E0%A4`,
      `${ORIGIN}/${"a".repeat(3000)}`,
    ]) {
      expect(signOutLanding(referer, ORIGIN), String(referer)).toBe("/");
    }
  });

  it("drops the code param and keeps the rest", () => {
    expect(land("/rankings?code=abc")).toBe("/rankings");
    expect(land("/rankings?pos=qb&code=abc")).toBe("/rankings?pos=qb");
  });
});
