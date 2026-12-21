import { describe, expect, it } from "vitest";
import { rosterOwnedBy } from "@/lib/league-viewer";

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
