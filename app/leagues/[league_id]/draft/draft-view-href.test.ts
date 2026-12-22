import { describe, expect, it } from "vitest";
import { draftViewHref } from "./draft-view-href";

const PATH = "/leagues/55/draft";

describe("draftViewHref", () => {
  it("names a view in the query", () => {
    expect(draftViewHref(PATH, "", "rosters")).toBe(`${PATH}?view=rosters`);
  });

  it("leaves the default view out of the address", () => {
    expect(draftViewHref(PATH, "?view=rosters", "pick")).toBe(PATH);
  });

  it("keeps the other parameters", () => {
    expect(draftViewHref(PATH, "username=beacon&view=grades", "drafted")).toBe(
      `${PATH}?username=beacon&view=drafted`,
    );
    expect(draftViewHref(PATH, "?username=beacon&view=grades", "pick")).toBe(
      `${PATH}?username=beacon`,
    );
  });
});
