import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BeaconRail, type BeaconRailFacts } from "./beacon-rail";

const facts: BeaconRailFacts = {
  formatShort: "Redraft PPR",
  formatFull: "Redraft PPR",
  sourceDisplay: "FF Beacon",
  boardCount: 0,
  sleeperUsername: null,
  sleeperAvatar: null,
  memberSince: "Dec 2026",
  isAdmin: false,
};
const rail = (over: Partial<BeaconRailFacts> = {}) => renderToStaticMarkup(<BeaconRail facts={{ ...facts, ...over }} />);

describe("BeaconRail, the Sleeper account", () => {
  it("asks for one when none is saved", () => {
    expect(rail()).toContain("Not connected");
    expect(rail()).toContain("Connect your Sleeper account");
  });

  it("says a failed read is one, and asks for nothing", () => {
    const html = rail({ sleeperUnread: true });
    expect(html).toContain("We could not read your saved Sleeper account right now. Reload the page.");
    expect(html).not.toContain("Not connected");
    expect(html).not.toContain("Connect your Sleeper account");
    expect(html).not.toContain("Add your handle");
    expect(html).toContain('href="/my-beacon/membership"');
  });
});
