import { describe, expect, it } from "vitest";
import { playerInitialisms, postInitialisms, postNamesNamesake, postNamesPlayer, postTextOf } from "./player-grounding";

const CURLY = String.fromCharCode(0x2019);
const E_ACUTE = String.fromCharCode(0xe9);

const names = (text: string, player: string) => postNamesPlayer({ text }, player);

describe("postNamesPlayer, the post names him", () => {
  it.each([
    // Surnames.
    ["Smith-Njigba went for 144.", "Jaxon Smith-Njigba"],
    ["Another score for Njigba.", "Jaxon Smith-Njigba"],
    ["St. Brown is active.", "Amon-Ra St. Brown"],
    ["Lions WR St Brown is active.", "Amon-Ra St. Brown"],
    ["Goff finds Brown again.", "Amon-Ra St. Brown"],
    ["J. Jefferson is out.", "Justin Jefferson"],
    ["J.Jefferson is out.", "Justin Jefferson"],
    ["Packers QB J. Love is out.", "Jordan Love"],
    ["Penix is done for the year.", "Michael Penix Jr."],
    ["Walker" + CURLY + "s ankle is fine.", "Kenneth Walker III"],
    ["The Seahawks list Williams' knee.", "Leonard Williams"],
    ["O" + CURLY + "Connell starts.", "Aidan O'Connell"],
    ["BARKLEY OUT TODAY", "Saquon Barkley"],
    ["Bo Nix starts.", "Bo Nix"],
    ["Nix starts.", "Bo Nix"],
    ["Andr" + E_ACUTE + " Szmyt is good.", "Andre Szmyt"],
    ["Big day. #JoshAllen", "Josh Allen"],
    // A one-word surname the site spells another way still has the surname.
    ["Hollywood Brown is back.", "Marquise Brown"],
    // First names.
    ["Saquon for 60 yards!", "Saquon Barkley"],
    ["Bijan is questionable.", "Bijan Robinson"],
    ["Another one for Lamar.", "Lamar Jackson"],
    ["Lamar TD", "Lamar Jackson"],
    ["Ja" + CURLY + "Marr is active.", "Ja'Marr Chase"],
    ["JaMarr is active.", "Ja'Marr Chase"],
    ["Amon-Ra is active.", "Amon-Ra St. Brown"],
    ["AmonRa is active.", "Amon-Ra St. Brown"],
    ["CeeDee sat out practice.", "CeeDee Lamb"],
    ["C.J. was limited.", "CJ Stroud"],
    ["Asked about it, Will said no.", "Will Levis"],
    // Mistyped surnames, from real posts.
    ["Saints QB Spencer Ratler has replaced Tyler Shough.", "Spencer Rattler"],
    ["Patriots quarterback Drake Mayefractured his right fibula", "Drake Maye"],
    ["WR Jordyn Tyon will be activated", "Jordyn Tyson"],
    // Handles.
    ["Welcome back @saquonbarkley", "Saquon Barkley"],
    ["Welcome back @Josh_Allen", "Josh Allen"],
    // Initials.
    ["More history for JSN this season", "Jaxon Smith-Njigba"],
    ["JSN" + CURLY + "s day", "Jaxon Smith-Njigba"],
    ["#JSN again", "Jaxon Smith-Njigba"],
    ["J.S.N. again", "Jaxon Smith-Njigba"],
    ["CMC is out.", "Christian McCaffrey"],
    ["ARSB with two.", "Amon-Ra St. Brown"],
    ["AJB is not on the report.", "A.J. Brown"],
    ["OBJ is back.", "Odell Beckham Jr."],
    ["MHJ is inactive.", "Marvin Harrison Jr."],
    ["KVN has two sacks.", "Kyle Van Noy"],
  ])("%s -> %s", (text, player) => {
    expect(names(text, player)).toBe(true);
  });
});

describe("postNamesPlayer, the post does not name him", () => {
  it.each([
    ["More history for JSN this season", "Jalin Hyatt"],
    ["", "Josh Allen"],
    // Whole words, never substrings.
    ["The Browns lost.", "A.J. Brown"],
    ["Brownlee is up.", "A.J. Brown"],
    ["They are chasing a title.", "Ja'Marr Chase"],
    ["JSNX is trending.", "Jaxon Smith-Njigba"],
    ["Read https://t.co/JSN now", "Jaxon Smith-Njigba"],
    ["Per @JSN_Reports", "Jaxon Smith-Njigba"],
    // Ordinary words.
    ["The playoff chase is on.", "Ja'Marr Chase"],
    ["Will he play Sunday?", "Will Levis"],
    ["He is out. Will he return?", "Will Levis"],
    ["WILL HE PLAY", "Will Levis"],
    ["Love this team.", "Jordan Love"],
    ["He went in the 3rd round st.", "Amon-Ra St. Brown"],
    ["Van Jefferson is up.", "Kyle Van Noy"],
    // A generational suffix is not a name.
    ["Penix Jr. is out.", "Marvin Harrison Jr."],
    // Team words.
    ["Dallas is on the clock.", "Dallas Goedert"],
    ["Washington signs a kicker.", "Parker Washington"],
    ["Houston leads.", "DeAndre Houston-Carson"],
    // Somebody else with the same first name.
    ["Josh Allen is active.", "Josh Jacobs"],
    ["JOSH ALLEN IS ACTIVE", "Josh Jacobs"],
    ["C.J. Stroud is active.", "C.J. Gardner"],
    // His surname is somebody else's first name.
    ["Chase Young has two sacks.", "Ja'Marr Chase"],
    ["Chase Brown is active.", "Ja'Marr Chase"],
    ["Hunter Henry is out.", "Travis Hunter"],
    ["Jordan Love is out.", "Cam Jordan"],
    // Initials that are shorthand, a team or a state.
    ["Another TD in the red zone", "Trevor Davis"],
    ["The QB is hurt", "Quinn Bailey"],
    ["Placed on IR", "Isaiah Rodgers"],
    ["Best in the NFL", "Nick Folk-Lane"],
    ["Up next on TNF", "Tom Nash-Ford"],
    ["The MVP race", "Mike Van Pelt"],
    ["SEA leads 7-3", "Sam Ellis-Adams"],
    ["RT if you agree", "Ryan Tannehill"],
    ["An MRI is next", "Marcus Ray-Irvin"],
    ["Born in PA", "Preston Adams"],
    ["OUT for the year", "Owen Upton-Thomas"],
    // Initials must be in capitals, and must be all of them.
    ["jsn is trending", "Jaxon Smith-Njigba"],
    ["JS is trending", "Jaxon Smith-Njigba"],
    // The initials of a first name that has its own surname.
    ["A.J. Green is back.", "Aaron Jones"],
    ["T.J. Hockenson is back.", "Trevor Jackson"],
    // A shouted post is not full of initials.
    ["HUGE GAME TODAY FROM THIS ENTIRE BIT TEAM", "Brandon Ian Turner"],
  ])("%s -> not %s", (text, player) => {
    expect(names(text, player)).toBe(false);
  });

  it("has no answer for a player with no name", () => {
    expect(postNamesPlayer({ text: "Josh Allen" }, null)).toBe(false);
    expect(postNamesPlayer({ text: "Josh Allen" }, " ")).toBe(false);
  });
});

describe("postNamesPlayer, his own surname before another capitalized word", () => {
  it.each([
    ["Chase TD to open the game.", "Ja'Marr Chase"],
    ["Josh Allen Bills jersey sales are up.", "Josh Allen"],
    ["Hollywood Brown is active.", "Marquise Brown"],
  ])("%s -> %s", (text, player) => {
    expect(names(text, player)).toBe(true);
  });
});

describe("postNamesNamesake", () => {
  const namesake = (text: string, player: string, others: string[]) => postNamesNamesake({ text }, player, others);

  it("finds the other man the post spells out", () => {
    expect(namesake("Van Jefferson is out.", "Justin Jefferson", ["Justin Jefferson", "Van Jefferson"])).toBe(true);
    expect(namesake("Josh Allen is out.", "Keenan Allen", ["Josh Allen"])).toBe(true);
    expect(namesake("Chase Brown is active.", "A.J. Brown", ["Chase Brown"])).toBe(true);
  });

  it("finds nobody when the post has more than the surname, or no other man", () => {
    expect(namesake("Van Jefferson and Justin Jefferson", "Justin Jefferson", ["Van Jefferson"])).toBe(false);
    expect(namesake("Jefferson had 100 yards.", "Justin Jefferson", ["Van Jefferson"])).toBe(false);
    expect(namesake("Hollywood Brown is active.", "Marquise Brown", ["A.J. Brown", "Chase Brown"])).toBe(false);
  });
});

describe("the parts", () => {
  it("lists every way a name is shortened", () => {
    expect([...playerInitialisms("Christian McCaffrey")].sort()).toEqual(["CM", "CMC"]);
    expect([...playerInitialisms("Odell Beckham Jr.")].sort()).toEqual(["OB", "OBJ"]);
    expect([...playerInitialisms("Amon-Ra St. Brown")]).toEqual(["ARSB"]);
    expect([...playerInitialisms("Pele")]).toEqual([]);
  });

  it("finds initials and skips shorthand", () => {
    expect([...postInitialisms({ text: "JSN TD on TNF vs. SEA, CMC next" })]).toEqual(["JSN", "CMC"]);
  });

  it("reads quoted and retweeted text from a source item or a stored row", () => {
    const post = postTextOf({ text: null, quoted: { text: "Josh Allen" }, retweeted: { author_handle: "x" } });
    expect(post).toEqual({ text: "", quotedText: "Josh Allen", retweetedText: null });
    expect(postNamesPlayer(post, "Josh Allen")).toBe(true);
  });
});
