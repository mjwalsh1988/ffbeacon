import { describe, expect, it } from "vitest";
import { contentWords, isTradeSideLabel, usefulRelayFacts } from "./facts";

describe("contentWords", () => {
  it("drops filler and compares inflections as one word", () => {
    expect(contentWords("has returned to the game")).toEqual(contentWords("returns game"));
    expect(contentWords("expected to play")).toEqual(contentWords("expects play"));
  });

  it("keeps numbers whole, decimals included", () => {
    expect(contentWords("worth up to $26.8 million")).toContain("26.8");
    expect(contentWords("Week 13")).toContain("13");
  });

  it("reads a possessive as the bare name", () => {
    expect(contentWords("Jayden Daniels' ankle")).toEqual(contentWords("Jayden Daniels ankle"));
    expect(contentWords("Sunday's game")).toEqual(contentWords("Sunday game"));
  });
});

describe("usefulRelayFacts", () => {
  it("drops every fact that only repeats the headline", () => {
    const facts = usefulRelayFacts("Lions downgraded OT Penei Sewell to out due to a knee injury.", [
      { label: "Player", value: "Penei Sewell" },
      { label: "Position", value: "OT" },
      { label: "Team", value: "Lions" },
      { label: "Injury", value: "knee injury" },
      { label: "Status", value: "out" },
    ]);
    expect(facts).toEqual([]);
  });

  it("keeps a fact that adds a detail, and only that one", () => {
    const facts = usefulRelayFacts("Josh Jacobs, listed as questionable, is slated to return today vs the Saints.", [
      { label: "Status", value: "questionable" },
      { label: "Team", value: "Packers" },
      { label: "Opponent", value: "Saints" },
    ]);
    expect(facts).toEqual([{ label: "Team", value: "Packers" }]);
  });

  it("treats a reworded repeat as a repeat", () => {
    const facts = usefulRelayFacts(
      "Sean McVay expects Myles Garrett to play Sunday against the 49ers despite hamstring injury.",
      [
        { label: "Status", value: "expected to play" },
        { label: "Day", value: "Sunday" },
      ],
    );
    expect(facts).toEqual([]);
  });

  it("drops a fact that only repeats a fact kept above it", () => {
    const facts = usefulRelayFacts("Chargers appoint Shane Day as interim offensive coordinator.", [
      { label: "Previous Role", value: "pass game coordinator/QB coach under Mike McDaniel" },
      { label: "Worked under", value: "Mike McDaniel" },
    ]);
    expect(facts).toHaveLength(1);
    expect(facts[0].label).toBe("Previous Role");
  });

  it("keeps both sides of a trade when either adds something", () => {
    const facts = usefulRelayFacts("Dolphins trade WR Jaylen Waddle to the Broncos.", [
      { label: "Denver receives", value: "Jaylen Waddle" },
      { label: "Miami receives", value: "2026 first-round pick, third-round pick" },
    ]);
    expect(facts.map((f) => f.label)).toEqual(["Denver receives", "Miami receives"]);
  });

  it("drops both sides of a trade when the headline already gives both", () => {
    const facts = usefulRelayFacts("Broncos get Jaylen Waddle; Dolphins get a first-round pick.", [
      { label: "Denver receives", value: "Jaylen Waddle" },
      { label: "Miami receives", value: "first-round pick" },
    ]);
    expect(facts).toEqual([]);
  });

  it("judges a bare figure with its label, so a new stat is not mistaken for a repeat", () => {
    expect(
      usefulRelayFacts("Puka Nacua had 12 catches for 120 yards.", [{ label: "Carries", value: "12" }]),
    ).toEqual([{ label: "Carries", value: "12" }]);
    expect(
      usefulRelayFacts("Bengals sign Tee Higgins to a 3-year, $60 million deal.", [
        { label: "Signing bonus", value: "$3 million" },
      ]),
    ).toEqual([{ label: "Signing bonus", value: "$3 million" }]);
    expect(
      usefulRelayFacts("No timetable for his return after surgery.", [{ label: "Season-ending", value: "No" }]),
    ).toHaveLength(1);
  });

  it("drops a figure with its unit when the headline already carries that exact phrase", () => {
    expect(
      usefulRelayFacts("Lions OT Penei Sewell is out 4 to 6 weeks with a knee injury.", [
        { label: "Timeline", value: "4 to 6 weeks" },
      ]),
    ).toEqual([]);
    expect(usefulRelayFacts("He is expected back in Week 13.", [{ label: "Return", value: "Week 13" }])).toEqual([]);
    expect(
      usefulRelayFacts("Bengals sign Tee Higgins to a 3-year deal.", [{ label: "Contract", value: "3 years" }]),
    ).toEqual([]);
  });

  it("drops a bare figure when its label and the figure are both in the headline", () => {
    expect(usefulRelayFacts("He is out for Week 13.", [{ label: "Week", value: "13" }])).toEqual([]);
  });

  it("keeps a fact filed under a second player, though its words repeat the headline", () => {
    expect(
      usefulRelayFacts("Bills expect Josh Allen to play Sunday.", [{ label: "Dion Dawkins", value: "expected to play" }]),
    ).toHaveLength(1);
    expect(
      usefulRelayFacts("Josh Allen is questionable for Sunday.", [{ label: "James Cook", value: "questionable" }]),
    ).toHaveLength(1);
    // The same shape under a category label, or under a name the headline has, is a repeat.
    expect(
      usefulRelayFacts("Josh Allen is questionable for Sunday.", [
        { label: "Practice Status", value: "questionable" },
        { label: "Josh Allen", value: "questionable" },
      ]),
    ).toEqual([]);
  });

  it("does not let a kept label hide a later fact", () => {
    expect(
      usefulRelayFacts("Bengals sign Tee Higgins to a 3-year, $60 million deal.", [
        { label: "Signing bonus", value: "$3 million" },
        { label: "Also", value: "signing bonus paid in March" },
      ]),
    ).toHaveLength(2);
  });

  it("reads a number with a thousands comma as one number", () => {
    expect(contentWords("1,200 yards")).toContain("1200");
    expect(
      usefulRelayFacts("He played 1 game and gained 200 yards after the catch.", [
        { label: "Season total", value: "1,200 receiving yards" },
      ]),
    ).toHaveLength(1);
  });

  it("keeps a negation the headline does not carry", () => {
    expect(
      usefulRelayFacts("Bills expect Josh Allen to play Sunday.", [{ label: "Dion Dawkins", value: "will not play" }]),
    ).toHaveLength(1);
  });

  it("skips empty pairs and keeps stored order", () => {
    const facts = usefulRelayFacts("Bears TE Colston Loveland has a sprained MCL.", [
      { label: "", value: "x" },
      { label: "Timeline", value: "week to week" },
      { label: "Second opinion", value: "expected to avoid injured reserve" },
    ]);
    expect(facts.map((f) => f.label)).toEqual(["Timeline", "Second opinion"]);
  });
});

describe("isTradeSideLabel", () => {
  it("matches a team followed by a trade verb, and nothing else", () => {
    expect(isTradeSideLabel("Denver receives")).toBe(true);
    expect(isTradeSideLabel("Miami gets")).toBe(true);
    expect(isTradeSideLabel("Chiefs acquire")).toBe(true);
    expect(isTradeSideLabel("Traded for")).toBe(false);
    expect(isTradeSideLabel("Status")).toBe(false);
  });
});
