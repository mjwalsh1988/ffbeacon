import { describe, expect, it } from "vitest";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { draftReaderIdentity, ownerIdForHandle } from "./reader-identity";

const OWN: SleeperViewer = {
  username: "beacon",
  sleeperUserId: "u-1",
  displayName: "Beacon",
  avatar: null,
  source: "saved",
};

describe("draftReaderIdentity", () => {
  it("keeps the saved reader on a link to someone else", () => {
    const reader = draftReaderIdentity({
      sleeperLeagueId: "55",
      ownViewer: OWN,
      linkUsername: "other",
      requestedUsername: "other",
    });
    expect(reader.initialUserId).toBe("u-1");
    expect(reader.roomUsername).toBe("beacon");
    expect(reader.myTeamHref).toMatch(/^\/leagues\/55\//);
    expect(reader.myTeamHref).not.toContain("username");
  });

  it("carries the URL handle for a reader with nothing saved", () => {
    const reader = draftReaderIdentity({
      sleeperLeagueId: "55",
      ownViewer: null,
      linkUsername: "other",
      requestedUsername: "other",
    });
    expect(reader.initialUserId).toBeNull();
    expect(reader.roomUsername).toBe("other");
    expect(reader.myTeamHref).toContain("username=other");
  });

  it("has no team id for a saved handle with no stored id", () => {
    const reader = draftReaderIdentity({
      sleeperLeagueId: "55",
      ownViewer: { ...OWN, sleeperUserId: null },
      linkUsername: null,
      requestedUsername: undefined,
    });
    expect(reader.initialUserId).toBeNull();
    expect(reader.roomUsername).toBe("beacon");
  });
});

describe("ownerIdForHandle", () => {
  const candidates = [
    { sleeperRosterId: 1, ownerSleeperUsername: "Someone", ownerSleeperUserId: "u-9", coOwnerIds: [] },
    { sleeperRosterId: 2, ownerSleeperUsername: "Beacon", ownerSleeperUserId: "u-1", coOwnerIds: [] },
  ];

  it("finds the owner id of the team the handle matches", () => {
    expect(ownerIdForHandle(candidates, "beacon")).toBe("u-1");
  });

  it("gives a co-owner their own id, not the owner's", () => {
    const shared = [
      {
        sleeperRosterId: 4,
        ownerSleeperUsername: "Main",
        ownerSleeperUserId: "u-9",
        coOwnerIds: ["u-7", "u-8"],
        coOwnerUsernames: [null, "Beacon"],
      },
    ];
    expect(ownerIdForHandle(shared, "beacon")).toBe("u-8");
  });

  it("is null when the handle owns no team in the league", () => {
    expect(ownerIdForHandle(candidates, "nobody")).toBeNull();
  });

  it("is null when the matched team has no stored owner id", () => {
    expect(
      ownerIdForHandle(
        [{ sleeperRosterId: 3, ownerSleeperUsername: "beacon", ownerSleeperUserId: null, coOwnerIds: [] }],
        "beacon",
      ),
    ).toBeNull();
  });
});
