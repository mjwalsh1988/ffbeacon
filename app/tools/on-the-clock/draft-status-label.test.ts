import { describe, expect, it } from "vitest";
import { draftStatusLabel } from "./draft-status-label";

describe("draftStatusLabel", () => {
  it.each([
    ["pre_draft", "Draft not started"],
    ["drafting", "Drafting now"],
    ["paused", "Paused"],
    ["complete", "Draft complete"],
    ["some_new_code", "Unknown"],
    [null, "Unknown"],
  ])("says %s as %s", (status, label) => {
    expect(draftStatusLabel(status)).toBe(label);
  });
});
