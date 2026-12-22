import { describe, expect, it } from "vitest";
import { draftViewHref, draftViewPush } from "./draft-view-href";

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

describe("draftViewPush", () => {
  it("pushes nothing for the view already open", () => {
    expect(draftViewPush(PATH, "", "pick")).toBeNull();
    expect(draftViewPush(PATH, "?view=rosters", "rosters")).toBeNull();
    expect(draftViewPush(PATH, "?username=beacon&view=grades", "grades")).toBeNull();
  });

  it("pushes the address of another view", () => {
    expect(draftViewPush(PATH, "?view=rosters", "pick")).toBe(PATH);
    expect(draftViewPush(PATH, "", "rosters")).toBe(`${PATH}?view=rosters`);
  });
});
