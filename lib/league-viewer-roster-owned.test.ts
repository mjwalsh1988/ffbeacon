import { describe, expect, it } from "vitest";
import { pickOwnRoster, rosterOwnedBy } from "@/lib/league-viewer";

/**
 * rosterOwnedBy is the per-roster ownership test that five hand-written loops
 * used to repeat (the FAAB and Who Should I Start league actions and the
 * bid-across-leagues loader). These cases pin what every one of those loops
 * did: an exact, untrimmed id compare against the owner, then against the
 * co-owners, with `co_owners` treated as untyped jsonb.
 */
describe("rosterOwnedBy", () => {
  it("matches the owner", () => {
    expect(rosterOwnedBy({ owner_user_id: "111", co_owners: [] }, "111")).toBe(true);
  });

  it("matches a co-owner", () => {
    expect(rosterOwnedBy({ owner_user_id: "222", co_owners: ["333", "111"] }, "111")).toBe(true);
  });

  it("matches nobody else", () => {
    expect(rosterOwnedBy({ owner_user_id: "222", co_owners: ["333"] }, "111")).toBe(false);
  });

  it("reads an orphan roster as owned by nobody", () => {
    expect(rosterOwnedBy({ owner_user_id: null, co_owners: [] }, "111")).toBe(false);
  });

  it("compares ids as stored, with no trimming and no case folding", () => {
    expect(rosterOwnedBy({ owner_user_id: "111", co_owners: [] }, " 111")).toBe(false);
    expect(rosterOwnedBy({ owner_user_id: "abc", co_owners: [] }, "ABC")).toBe(false);
  });

  it("ignores a co_owners value that is not an array", () => {
    for (const co of [null, undefined, "111", { 0: "111" }, 111]) {
      expect(rosterOwnedBy({ owner_user_id: "222", co_owners: co }, "111")).toBe(false);
    }
  });

  it("ignores co-owner entries that are not strings", () => {
    expect(rosterOwnedBy({ owner_user_id: "222", co_owners: [111, null, { id: "111" }] }, "111")).toBe(
      false,
    );
  });

  it("gives an empty id no roster, even an orphan one", () => {
    expect(rosterOwnedBy({ owner_user_id: "", co_owners: [""] }, "")).toBe(false);
    expect(rosterOwnedBy({ owner_user_id: null, co_owners: [] }, "")).toBe(false);
  });
});

describe("pickOwnRoster", () => {
  const roster = (id: number, owner: string | null, co: string[] = []) => ({
    sleeper_roster_id: id,
    owner_user_id: owner,
    co_owners: co,
  });

  it("takes an owned roster over a co-owned one, whatever the order", () => {
    const rows = [roster(1, "222", ["111"]), roster(5, "111")];
    expect(pickOwnRoster(rows, "111")?.sleeper_roster_id).toBe(5);
    expect(pickOwnRoster([...rows].reverse(), "111")?.sleeper_roster_id).toBe(5);
  });

  it("takes a co-owned roster when none is owned", () => {
    expect(pickOwnRoster([roster(1, "222"), roster(2, null, ["111"])], "111")?.sleeper_roster_id).toBe(2);
  });

  it("breaks a tie on the lowest roster id", () => {
    expect(pickOwnRoster([roster(9, "111"), roster(3, "111")], "111")?.sleeper_roster_id).toBe(3);
    expect(
      pickOwnRoster([roster(8, "222", ["111"]), roster(4, "333", ["111"])], "111")?.sleeper_roster_id,
    ).toBe(4);
  });

  it("answers null when none is theirs", () => {
    expect(pickOwnRoster([roster(1, "222", ["333"])], "111")).toBeNull();
    expect(pickOwnRoster([], "111")).toBeNull();
  });
});
