import { describe, expect, it } from "vitest";
import { checkRelayGrounding, numberCandidates, ungroundedNames } from "./grounding";

const POST = {
  text: "Eagles are placing RB Saquon Barkley on IR with a high ankle sprain, per source. He is expected to miss 4-6 weeks. His deal was $54 million over three years.",
  playerNames: ["Saquon Barkley"],
  teamNames: ["Philadelphia Eagles", "PHI", "Eagles", "Philadelphia"],
};

describe("numberCandidates", () => {
  it("reads money suffixes as both the short and the long form", () => {
    expect(numberCandidates("$54M")[0].values).toEqual([54, 54_000_000]);
    expect(numberCandidates("$54,000,000")[0].values).toEqual([54_000_000]);
    expect(numberCandidates("1.5 billion")[0].values).toEqual([1.5, 1_500_000_000]);
  });

  it("splits a range and a clock time into their parts", () => {
    expect(numberCandidates("4-6 weeks").map((n) => n.values[0])).toEqual([4, 6]);
    expect(numberCandidates("7:30 AM").map((n) => n.values[0])).toEqual([7, 30]);
  });

  it("reads ordinals as the figure they are", () => {
    expect(numberCandidates("a 3rd round pick in 2028").map((n) => n.values[0])).toEqual([3, 2028]);
    expect(numberCandidates("21st on the depth chart")[0].values).toEqual([21]);
  });

  it("does not chop a digit-leading name down to its first digit", () => {
    expect(numberCandidates("49ers")).toEqual([]);
  });
});

describe("checkRelayGrounding", () => {
  it("passes a relay lifted from the post", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve with a high ankle sprain.",
      facts: [
        { label: "Injury", value: "high ankle sprain" },
        { label: "Timeline", value: "4 to 6 weeks" },
        { label: "Contract", value: "$54M over 3 years" },
      ],
      timeline: "4 to 6 weeks",
    });
    expect(out.failures).toEqual([]);
    expect(out.ok).toBe(true);
  });

  it("fails a number the post never gave", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [{ label: "Timeline", value: "8 weeks" }],
      timeline: "8 weeks",
    });
    expect(out.ok).toBe(false);
    expect(out.failures.map((f) => f.check)).toContain("number");
    expect(out.failures.some((f) => f.token === "8")).toBe(true);
  });

  it("fails a team or a name the post never mentioned", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve; Kenneth Gainwell takes over.",
      facts: [],
      timeline: null,
    });
    expect(out.ok).toBe(false);
    expect(out.failures.map((f) => f.token)).toEqual(["Kenneth", "Gainwell"]);
  });

  it("accepts a resolved team name the post only abbreviated", () => {
    const post = { ...POST, text: "PHI placing Saquon Barkley on IR, high ankle sprain." };
    const out = checkRelayGrounding(post, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [{ label: "Injury", value: "high ankle sprain" }],
      timeline: null,
    });
    expect(out.ok).toBe(true);
  });

  it("matches a money figure written differently, and a word number", () => {
    const post = { ...POST, text: "Barkley signs for $54,000,000 and is out four to six weeks." };
    const out = checkRelayGrounding(post, {
      headline: "Barkley signs a $54M deal.",
      facts: [{ label: "Timeline", value: "4-6 weeks" }],
      timeline: "4-6 weeks",
    });
    expect(out.failures).toEqual([]);
  });

  it("fails a fact value that shares no content word with the post", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [{ label: "Also", value: "expected back for the playoffs" }],
      timeline: null,
    });
    expect(out.ok).toBe(false);
    expect(out.failures.some((f) => f.check === "fact")).toBe(true);
  });

  it("reads the quoted post as part of the source", () => {
    const post = {
      text: "More on this.",
      quotedText: "Jalen Hurts is questionable with a knee injury.",
      playerNames: [],
      teamNames: [],
    };
    const out = checkRelayGrounding(post, {
      headline: "Jalen Hurts is questionable with a knee injury.",
      facts: [{ label: "Status", value: "questionable" }],
      timeline: null,
    });
    expect(out.ok).toBe(true);
  });

  it("lets a spelled-out position, a hyphenated form and a sentence-initial verb through", () => {
    const post = {
      text: "The Bears activated quarterback Caleb Williams, a Pro-Bowl pick, from the PUP list.",
      playerNames: ["Caleb Williams"],
      teamNames: ["Chicago Bears", "CHI"],
    };
    const out = checkRelayGrounding(post, {
      headline: "Activated: Bears QB Caleb Williams comes off the PUP list.",
      facts: [{ label: "Also", value: "Pro Bowl pick" }],
      timeline: null,
    });
    expect(out.failures).toEqual([]);
  });

  it("still fails an invented name at the start of a sentence", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Gainwell takes over for Saquon Barkley.",
      facts: [],
      timeline: null,
    });
    expect(out.failures.map((f) => f.token)).toEqual(["Gainwell"]);
  });

  it("fails a draft round the post never gave, in digits or in words", () => {
    const post = {
      text: "The Rams are sending a 2nd round pick to Cleveland for the receiver.",
      playerNames: [],
      teamNames: ["Los Angeles Rams", "Rams", "Cleveland Browns", "Cleveland"],
    };
    const digits = checkRelayGrounding(post, {
      headline: "Rams send a 1st round pick to Cleveland.",
      facts: [],
      timeline: null,
    });
    expect(digits.ok).toBe(false);
    expect(digits.failures.some((f) => f.check === "number" && f.token === "1st")).toBe(true);

    const words = checkRelayGrounding(post, {
      headline: "Rams send a first round pick to Cleveland.",
      facts: [],
      timeline: null,
    });
    expect(words.ok).toBe(false);
    expect(words.failures.some((f) => f.check === "number" && f.token === "first")).toBe(true);

    const right = checkRelayGrounding(post, {
      headline: "Rams send a 2nd round pick to Cleveland.",
      facts: [],
      timeline: null,
    });
    expect(right.ok).toBe(true);
  });

  it("checks the team whose name starts with a digit", () => {
    const post = {
      text: "Seattle placed the tight end on injured reserve.",
      playerNames: [],
      teamNames: ["Seattle Seahawks", "SEA", "Seattle"],
    };
    const out = checkRelayGrounding(post, {
      headline: "49ers place the tight end on injured reserve.",
      facts: [],
      timeline: null,
    });
    expect(out.failures.map((f) => f.token)).toEqual(["49ers"]);
  });

  it("checks fact labels for a team name and for nothing else", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [{ label: "Chiefs sent", value: "high ankle sprain" }],
      timeline: null,
    });
    expect(out.ok).toBe(false);
    expect(out.failures.some((f) => f.check === "name" && f.token === "Chiefs")).toBe(true);

    // Title-case framing words are the label's own vocabulary, not claims.
    const generic = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [
        { label: "Event", value: "high ankle sprain" },
        { label: "Practice Status", value: "injured reserve" },
        { label: "Medical Assessment", value: "high ankle sprain" },
      ],
      timeline: null,
    });
    expect(generic.failures).toEqual([]);
  });

  it("requires a content word even when every number in the fact matched", () => {
    const out = checkRelayGrounding(POST, {
      headline: "Eagles place Saquon Barkley on injured reserve.",
      facts: [{ label: "Contract", value: "3 year rookie option picked up" }],
      timeline: null,
    });
    expect(out.ok).toBe(false);
    expect(out.failures.some((f) => f.check === "fact")).toBe(true);
  });

  describe("a city and a nickname joined into a team", () => {
    // The post behind the relay that reached Discord as "Buffalo Chargers".
    const post = {
      text: "Chargers TE Patrick Herbert, elevated off the practice squad Saturday, will make his NFL debut today in Buffalo, also marking the first time that he and his older brother Justin Herbert play together in an NFL game. The brothers played together at Oregon in 2019.",
      playerNames: ["Patrick Herbert", "Justin Herbert"],
      teamNames: ["Los Angeles Chargers", "LAC", "Chargers", "Buffalo Bills", "BUF", "Buffalo"],
    };

    it("fails a team that does not exist, even when both words are in the post", () => {
      const out = checkRelayGrounding(post, {
        headline: "Chargers TE Patrick Herbert will make his NFL debut today in Buffalo.",
        facts: [{ label: "Also", value: "Brother Justin Herbert plays for Buffalo Chargers" }],
        timeline: null,
      });
      expect(out.ok).toBe(false);
      expect(out.failures).toEqual([{ check: "name", token: "Buffalo Chargers", where: "fact" }]);
    });

    it("fails the swap in the headline, the timeline and a label too", () => {
      const out = checkRelayGrounding(post, {
        headline: "Buffalo Chargers TE Patrick Herbert makes his NFL debut.",
        facts: [{ label: "Buffalo Chargers", value: "elevated off the practice squad" }],
        timeline: "debut today with the Los Angeles Bills",
      });
      expect(out.failures.map((f) => [f.token, f.where])).toEqual([
        ["Buffalo Chargers", "headline"],
        ["Angeles Bills", "timeline"],
        ["Buffalo Chargers", "fact"],
      ]);
    });

    it("passes real teams, and a city and team kept apart by punctuation", () => {
      const out = checkRelayGrounding(post, {
        headline: "Los Angeles Chargers TE Patrick Herbert makes his NFL debut against the Buffalo Bills.",
        facts: [{ label: "Event", value: "NFL debut today in Buffalo, Chargers TE" }],
        timeline: null,
      });
      expect(out.failures).toEqual([]);
    });

    it("passes a pair the reporter wrote, such as a college team", () => {
      const college = {
        text: "Rookie Israel Abanikanda starred for the Pittsburgh Panthers before the draft.",
        playerNames: ["Israel Abanikanda"],
        teamNames: [],
      };
      const out = checkRelayGrounding(college, {
        headline: "Rookie Israel Abanikanda starred for the Pittsburgh Panthers.",
        facts: [],
        timeline: null,
      });
      expect(out.failures).toEqual([]);
    });
  });

  it("does not fail on sentence-initial function words or possessives", () => {
    const out = checkRelayGrounding(POST, {
      headline: "The Eagles' star back Saquon Barkley lands on IR.",
      facts: [],
      timeline: null,
    });
    expect(out.failures).toEqual([]);
  });
});

// Posts the check held for manual review between 2026-09-25 and 2026-09-28,
// each read by the owner and published as faithful. None of them should need
// a person.
describe("checkRelayGrounding, false alarms from the September queue", () => {
  it("lets a relay spell out the post's TNF", () => {
    const out = checkRelayGrounding(
      {
        text: "Michael Penix Jr.\n18/25 - 256 yards - 1 TD - 1 INT\n\nBijan Robinson\n29 carries - 194 yards - 2 TD\n\nThe @AtlantaFalcons' stars showed up on TNF",
        playerNames: ["Michael Penix", "Bijan Robinson"],
        teamNames: ["Atlanta Falcons", "ATL"],
      },
      {
        headline: "Michael Penix Jr. and Bijan Robinson lead Atlanta Falcons on Thursday Night Football, Robinson with 2 TDs.",
        facts: [],
        timeline: null,
      },
    );
    expect(out.failures).toEqual([]);
  });

  it("reads a fact's words through their endings", () => {
    const out = checkRelayGrounding(
      {
        text: "49ers have decided not to place DE Nick Bosa on injured reserve, per league source.",
        playerNames: ["Nick Bosa"],
        teamNames: ["San Francisco 49ers", "SF"],
      },
      {
        headline: "49ers decline to place DE Nick Bosa on injured reserve.",
        facts: [{ label: "Status", value: "not placed on injured reserve" }],
        timeline: null,
      },
    );
    expect(out.failures).toEqual([]);
  });

  it("accepts a fact that is only the matched team", () => {
    const out = checkRelayGrounding(
      {
        text: "HC Dan Quinn confirmed that LB Leo Chenal underwent neck surgery this morning",
        playerNames: ["Leo Chenal"],
        teamNames: ["Washington Commanders", "WAS"],
      },
      {
        headline: "LB Leo Chenal underwent neck surgery this morning, HC Dan Quinn confirmed.",
        facts: [{ label: "Team", value: "Commanders" }],
        timeline: null,
      },
    );
    expect(out.failures).toEqual([]);
  });

  it("still fails a fact that adds words to a matched name", () => {
    const out = checkRelayGrounding(
      {
        text: "HC Dan Quinn confirmed that LB Leo Chenal underwent neck surgery this morning",
        playerNames: ["Leo Chenal"],
        teamNames: ["Washington Commanders", "WAS"],
      },
      {
        headline: "LB Leo Chenal underwent neck surgery this morning.",
        facts: [{ label: "Team", value: "Commanders captain" }],
        timeline: null,
      },
    );
    expect(out.failures.map((f) => f.check)).toContain("fact");
  });

  it("reads a hyphenated matchup as the two teams the post named", () => {
    const out = checkRelayGrounding(
      {
        text: "Rams at Giants on Sunday: Puka Nacua is expected to play.",
        playerNames: ["Puka Nacua"],
        teamNames: ["Los Angeles Rams", "LAR", "New York Giants", "NYG"],
      },
      { headline: "Puka Nacua expected to play in Rams-Giants on Sunday.", facts: [], timeline: null },
    );
    expect(out.failures).toEqual([]);
  });

  it("still fails a hyphenated pair with an invented half", () => {
    const out = checkRelayGrounding(
      {
        text: "Rams at Giants on Sunday: Puka Nacua is expected to play.",
        playerNames: ["Puka Nacua"],
        teamNames: ["Los Angeles Rams", "LAR"],
      },
      { headline: "Puka Nacua expected to play in Rams-Jets on Sunday.", facts: [], timeline: null },
    );
    expect(out.failures.map((f) => f.token)).toContain("Rams-Jets");
  });
});

// Counterexamples from the security review of the loosenings above. Each one
// is an invented team that must still fail.
describe("checkRelayGrounding, the loosenings stay narrow", () => {
  it("does not let a two-letter word license a plural team", () => {
    const out = checkRelayGrounding(
      { text: "He took a jet sweep 20 yards and missed a PAT.", playerNames: [], teamNames: [] },
      { headline: "He took a jet sweep 20 yards against the Jets.", facts: [{ label: "Opponent", value: "Pats" }], timeline: null },
    );
    expect(out.failures.map((f) => f.token)).toEqual(expect.arrayContaining(["Jets", "Pats"]));
  });

  it("fails a matched team under any label but Team", () => {
    const out = checkRelayGrounding(
      {
        text: "Leo Chenal has signed with the Chiefs, per source.",
        playerNames: ["Leo Chenal"],
        teamNames: ["Washington Commanders", "WAS", "Kansas City Chiefs", "KC"],
      },
      {
        headline: "Leo Chenal has signed with the Chiefs.",
        facts: [{ label: "Former team", value: "Commanders" }],
        timeline: null,
      },
    );
    expect(out.failures.map((f) => f.check)).toContain("fact");
  });

  it("checks a hyphenated city and nickname as a pair", () => {
    const out = checkRelayGrounding(
      {
        text: "Bills host the Chargers on Sunday.",
        playerNames: [],
        teamNames: ["Buffalo Bills", "BUF", "Los Angeles Chargers", "LAC"],
      },
      { headline: "The Buffalo-Chargers game is on Sunday.", facts: [], timeline: null },
    );
    expect(out.ok).toBe(false);
  });
});

describe("checkRelayGrounding, the same thing written two ways", () => {
  const CURLY = String.fromCharCode(0x2019);
  const bare = { playerNames: [], teamNames: [] };
  const fails = (post: { text: string; quotedText?: string }, relay: { headline: string; facts?: { label: string; value: string }[] }) =>
    checkRelayGrounding({ ...bare, ...post }, { headline: relay.headline, facts: relay.facts ?? [], timeline: null }).failures;

  it("reads a curly apostrophe in the post as a plain one", () => {
    expect(
      fails(
        { text: `Aaron Rodgers told the show that he won${CURLY}t return to the Steelers.` },
        { headline: "Aaron Rodgers says he won't return to the Steelers.", facts: [{ label: "Status", value: "Won't return" }] },
      ),
    ).toEqual([]);
    expect(
      fails(
        { text: `49ers DE Nick Bosa: I don${CURLY}t think I${CURLY}m playing my best football right now.` },
        { headline: "49ers DE Nick Bosa says he is not playing his best football.", facts: [{ label: "Quote", value: "I don't think I'm playing my best football right now." }] },
      ),
    ).toEqual([]);
  });

  it("knows a team by its short name and its abbreviation", () => {
    expect(
      fails(
        { text: "Bucs are listing QB Baker Mayfield as a limited participant in practice." },
        { headline: "Baker Mayfield listed as limited participant in Buccaneers practice.", facts: [{ label: "Opponent", value: "Buccaneers" }] },
      ),
    ).toEqual([]);
    expect(
      fails(
        { text: "Justin Herbert is active", quotedText: "inactives for week 13 at TB LB Daiyan Henley" },
        { headline: "Justin Herbert is active for Week 13 at Tampa Bay." },
      ),
    ).toEqual([]);
    expect(
      fails(
        { text: "Bills LT Dion Dawkins is inactive tonight.", quotedText: "Tonight's inactives. #BUFvsMIN" },
        { headline: "Bills LT Dion Dawkins is inactive tonight.", facts: [{ label: "Opponent", value: "Minnesota Vikings" }] },
      ),
    ).toEqual([]);
  });

  it("does not read an ordinary word as a team abbreviation or short name", () => {
    expect(fails({ text: "He was in the car at the den." }, { headline: "Washington Commanders update." }).map((f) => f.token)).toEqual([
      "Washington",
      "Commanders",
    ]);
    expect(fails({ text: "He pats the ball twice." }, { headline: "Patriots update." }).map((f) => f.token)).toEqual(["Patriots"]);
    // A nickname is not a city, and an abbreviation does not excuse a wrong pair.
    expect(fails({ text: "Chargers win." }, { headline: "Angeles update." }).map((f) => f.token)).toEqual(["Angeles"]);
    expect(
      fails({ text: "Chargers at BUF tonight." }, { headline: "The Buffalo Chargers play tonight." }).map((f) => f.token),
    ).toEqual(["Buffalo Chargers"]);
  });

  it("reads a position either way, and a round from its shorthand", () => {
    expect(
      fails({ text: "Coen said S Jessie Bates and DT Jordan Davis WILL NOT play Sunday." }, { headline: "Safety Jessie Bates will not play Sunday." }),
    ).toEqual([]);
    expect(
      fails(
        { text: "Nick Rallis is out as the Arizona Cardinals' defensive coordinator. Teryl Austin takes over." },
        { headline: "Nick Rallis out; Teryl Austin to serve as interim DC." },
      ),
    ).toEqual([]);
    expect(
      fails({ text: "The Broncos are expecting to get a R4 comp pick for losing John Franklin-Myers." }, { headline: "Broncos expecting Round 4 comp pick for losing John Franklin-Myers." }),
    ).toEqual([]);
    // A position the post never gave is still an addition.
    expect(
      fails({ text: "Texans coach DeMeco Ryans said Will Anderson Jr. has an eye injury." }, { headline: "Texans DE Will Anderson Jr. has an eye injury." }).map((f) => f.token),
    ).toEqual(["DE"]);
  });

  it("reads a name the post gave only as a handle", () => {
    expect(
      fails(
        { text: "This just in: @tyschmit is done with the Dallas Cowboys." },
        { headline: "Ty Schmit is done with the Dallas Cowboys.", facts: [{ label: "Player", value: "Ty Schmit" }] },
      ),
    ).toEqual([]);
    expect(
      fails(
        { text: "The deal was finished off today by Chris Cabott of @EquitySports." },
        { headline: "The deal was finished.", facts: [{ label: "Negotiator", value: "Chris Cabott of Equity Sports" }] },
      ),
    ).toEqual([]);
    // One word of a handle is not the handle.
    expect(fails({ text: "Per @tyschmit." }, { headline: "Schmit is done." }).map((f) => f.token)).toEqual(["Schmit"]);
  });

  it("matches a reworded verb by its stem", () => {
    const post = {
      text: "Chiefs are going to hold out RB Kenneth Walker. The Colts are shutting WR Alec Pierce down. Loveland is expected to avoid being placed on injured reserve. Rodgers processes his benching. Watson returns after missing the Saints game.",
    };
    expect(
      fails(post, {
        headline: "Chiefs will hold out RB Kenneth Walker.",
        facts: [
          { label: "Status", value: "held out" },
          { label: "Action", value: "Shut down" },
          { label: "Not expected", value: "injured reserve placement" },
          { label: "Status", value: "Benched" },
          { label: "Previous", value: "Missed Saints game" },
        ],
      }),
    ).toEqual([]);
    // A word the post has no form of still fails.
    expect(fails(post, { headline: "Chiefs will hold out RB Kenneth Walker.", facts: [{ label: "Also", value: "Reunites soon" }] })).toHaveLength(2);
  });
});

describe("checkRelayGrounding, what the looser rules must still refuse", () => {
  const tokens = (text: string, headline: string, facts: { label: string; value: string }[] = []) =>
    checkRelayGrounding({ text, playerNames: [], teamNames: [] }, { headline, facts, timeline: null }).failures.map((f) => f.token);

  it("does not read stat labels, shorthand or shouting as a team", () => {
    expect(tokens("Bijan Robinson today: 18 CAR, 92 YDS, 1 TD.", "Bijan Robinson runs against Carolina.")).toContain("Carolina");
    expect(tokens("Caleb Williams is a top-5 dynasty QB in SF leagues.", "Caleb Williams traded to San Francisco 49ers.")).toContain("49ers");
    expect(tokens("Tom Brady reflects on Super Bowl LV.", "Tom Brady reflects with Las Vegas Raiders.")).toContain("Raiders");
    expect(tokens("THIS WAS A CATCH. Terry McLaurin robbed.", "Terry McLaurin robbed, Washington Commanders say.")).toContain("Commanders");
    expect(tokens("Brandon Aubrey: 5 KO, 4 TB.", "Brandon Aubrey signs with Tampa Bay Buccaneers.")).toContain("Buccaneers");
    expect(tokens("Per @TB_Times, Mike Evans is out.", "Mike Evans is out for the Buccaneers.")).toContain("Buccaneers");
    expect(tokens("Kickoff in 10 MIN. Justin Jefferson is active.", "Justin Jefferson is active for the Minnesota Vikings.")).toContain("Vikings");
  });

  it("tells Green Bay from Tampa Bay", () => {
    expect(tokens("Packers play at TB tonight. Bucs host. Green Bay travels.", "Green Bay Buccaneers play tonight.")).toContain(
      "Bay Buccaneers",
    );
    expect(tokens("Packers play at TB tonight.", "Tampa Bay Buccaneers host the Packers tonight.")).toEqual([]);
  });

  it("does not let a surname pass on a verb or a team in the post", () => {
    expect(tokens("Cowboys rushing attack struggles with Dak Prescott out.", "Rush to start for Cowboys.", [{ label: "Starter", value: "Rush" }])).toContain("Rush");
    expect(tokens("Browns rule out their starting QB.", "Brown ruled out.")).toContain("Brown");
    expect(tokens("Packers coaches loved the tape.", "Love impresses Packers coaches.")).toContain("Love");
    expect(tokens("Bills offense is cooking.", "Cook leads Bills offense.")).toContain("Cook");
    expect(tokens("Giants trim to the 53-man roster.", "Manning to start for Giants.")).toContain("Manning");
    expect(tokens("Daniels is out. Jones is in.", "Daniel Jones is in.")).toContain("Daniel");
  });

  it("does not stretch a handle over punctuation, an email address or an invented detail", () => {
    expect(tokens("Per @joshallen, big news.", "Signed by Josh. Allen is out.")).toEqual(expect.arrayContaining(["Josh", "Allen"]));
    expect(tokens("Contact tips@patmahomes.com", "Pat Mahomes is out.")).toEqual(expect.arrayContaining(["Pat", "Mahomes"]));
    const out = checkRelayGrounding(
      { text: "Per @tyschmit, the deal is done.", playerNames: [], teamNames: [] },
      { headline: "The deal is done.", facts: [{ label: "Note", value: "Ty Schmit confirms torn ligament" }], timeline: null },
    );
    expect(out.failures).toEqual([{ check: "fact", token: "Ty Schmit confirms torn ligament", where: "fact" }]);
  });

  it("reads a position only in front of a name", () => {
    expect(tokens("Josh Allen wins it in OT.", "Offensive Tackle Josh Allen wins it.")).toEqual(expect.arrayContaining(["Offensive", "Tackle"]));
    expect(tokens("Jessie Bates visits U.S. troops.", "Safety Jessie Bates visits troops.")).toContain("Safety");
    expect(tokens("GM everyone. Brock Purdy is active.", "General Manager Brock Purdy is active.")).toContain("Manager");
  });

  it("knows the short name of a team the matcher resolved", () => {
    const out = checkRelayGrounding(
      { text: "Baker Mayfield is limited.", playerNames: [], teamNames: ["Buccaneers", "TB"] },
      { headline: "Bucs passer Baker Mayfield is limited.", facts: [], timeline: null },
    );
    expect(out.failures).toEqual([]);
  });
});

describe("a name the model invented, outside the headline", () => {
  const text = "More history for JSN this season:\n\n11th game with 100 Rec yds, T-most in a season in NFL history";
  const check = (
    relay: { label?: string; value?: string; timeline?: string },
    { modelNames = ["Jalin Hyatt", "Titans"], playerNames = [] as string[], teamNames = [] as string[] } = {},
  ) =>
    checkRelayGrounding(
      { text, playerNames, teamNames, modelNames },
      {
        headline: "JSN records his 11th game with 100 Rec yds this season.",
        facts: relay.label ? [{ label: relay.label, value: relay.value ?? "11th game with 100 Rec yds" }] : [],
        timeline: relay.timeline ?? null,
      },
    );

  it("fails a fact label", () => {
    expect(check({ label: "Jalin Hyatt" }).failures).toEqual([
      { check: "name", token: "Jalin", where: "fact" },
      { check: "name", token: "Hyatt", where: "fact" },
    ]);
    expect(check({ label: "Hyatt's total" }).ok).toBe(false);
  });

  it("fails the timeline, for a player and for a team", () => {
    expect(check({ timeline: "Jalin Hyatt, Titans, this season" }).failures.map((f) => [f.token, f.where])).toEqual([
      ["Jalin", "timeline"],
      ["Hyatt", "timeline"],
      ["Titans", "timeline"],
    ]);
  });

  it("allows it once he is linked", () => {
    expect(check({ label: "Jalin Hyatt" }, { playerNames: ["Jalin Hyatt"] }).ok).toBe(true);
  });

  it("allows framing words, and a name the post has", () => {
    expect(check({ label: "Practice Status And Assessment", timeline: "This Season" }).ok).toBe(true);
    expect(check({ label: "JSN" }, { modelNames: ["JSN"] }).ok).toBe(true);
  });
});

describe("ungroundedNames, for a web address or a tag", () => {
  const named = (text: string, playerNames: string[] = []) =>
    ungroundedNames({ text: "JSN again. PHI next.", playerNames, teamNames: ["Philadelphia Eagles"], modelNames: ["Jalin Hyatt"] }, text);

  it("finds a player and a team in any case and joined", () => {
    expect(named("jalin-hyatt-11th-game")).toEqual(["jalin", "hyatt"]);
    expect(named("vrabel-titans-help")).toEqual(["titans"]);
    expect(named("JalinHyatt")).toEqual(["JalinHyatt"]);
  });

  it("leaves licensed names and other words", () => {
    expect(named("jsn-eagles-record-game")).toEqual([]);
    expect(named("jalin-hyatt", ["Jalin Hyatt"])).toEqual([]);
  });
});
