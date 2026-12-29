import { describe, expect, it } from "vitest";
import { pairShortNames, playerSurname, withoutNameSuffix } from "./player-names";

describe("playerSurname", () => {
  it.each([
    ["KC Concepcion Jr.", "Concepcion"],
    ["Harold Fannin Jr.", "Fannin"],
    ["Kenneth Walker III", "Walker"],
    ["Aaron Jones Sr.", "Jones"],
    ["David Sills V", "Sills"],
    ["Marvin Harrison Jr", "Harrison"],
    ["Pele", "Pele"],
    ["Jr.", "Jr."],
    ["New England Patriots", "Patriots"],
    ["", ""],
  ])("%s gives %s", (full, surname) => {
    expect(playerSurname(full)).toBe(surname);
  });

  it("drops only the suffix from a full name", () => {
    expect(withoutNameSuffix("Harold Fannin Jr.")).toBe("Harold Fannin");
  });
});

describe("pairShortNames", () => {
  it("keeps both full names when the surnames match", () => {
    expect(pairShortNames("Brian Robinson Jr.", "Bijan Robinson")).toEqual([
      "Brian Robinson Jr.",
      "Bijan Robinson",
    ]);
  });

  it("gives the two surnames otherwise", () => {
    expect(pairShortNames("KC Concepcion Jr.", "Harold Fannin Jr.")).toEqual(["Concepcion", "Fannin"]);
  });
});
