import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CPU_MODES } from "@/lib/mock-draft/cpu-modes";
import { ComputerExplainer } from "./computer-explainer";

/** The words alone, as a screen reader gets them. */
const words = (html: string) => html.replace(/<[^>]*>/g, "");
const html = renderToStaticMarkup(<ComputerExplainer kind="dynasty-startup" />);

it("has one labeled section with an h2, and an h3 for each group", () => {
  expect(html).toContain('<section aria-labelledby="computer-picks">');
  expect(html.match(/<h2/g)).toHaveLength(1);
  expect([...html.matchAll(/<h3[^>]*>([^<]*)/g)].map((match) => match[1])).toEqual([
    "How it ranks players",
    "How it builds a team",
    "If you run out of time",
    "Example",
  ]);
});

it("labels the example and stamps one player", () => {
  expect(html).toContain(">Example</h3>");
  expect(html.match(/The pick</g)).toHaveLength(1);
  expect(html).toContain("ss-stamp ss-stamp-sm ss-stamp-accent");
});

it("says which points it weighs and when injuries are read", () => {
  expect(html).toContain("projected for the current season");
  expect(html).toContain("Injuries are read once, when the draft starts.");
});

it("says the example is made up and explains every mode and missed picks", () => {
  expect(html).toContain("These players are made up.");
  for (const mode of CPU_MODES) expect(words(html)).toContain(`${mode.label}: ${mode.meaning}`);
  expect(html).toContain("Teams start on Random");
  expect(html).toContain("random makes at least 1 of them Rebuilder and never takes the Rebuilder count past 3.");
  expect(html).toContain("the first player left in your queue");
});

it("says which mode takes a falling player only when he scores now", () => {
  expect(html).toContain("Most teams also reach for a good player who falls past his rank and ADP. A Competitor does so only if he scores now.");
});

it("claims nothing the computer drafter does not do", () => {
  for (const claim of ["lopsided", "fills its starting spots first", "much more valuable", "no two drafts match"]) {
    expect(html).not.toContain(claim);
  }
});
