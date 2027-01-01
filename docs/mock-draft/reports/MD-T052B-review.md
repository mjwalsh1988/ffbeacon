MD-T052B review: results page, landing page, share picture and listings

Read from code only. No browser, no database, no real PNG drawn.

HIGH

H1. The shared position noun guard fails, so npm test fails.
- components/mock-draft/results/lineup-chart.tsx, SPOT_WORDS.
- Failure: lib/site.test.ts "finds no second map from position codes to English nouns" names this file.
- Fix: add `import { positionNounMap } from "@/lib/site";` and replace the map with:

```ts
const SPOT_WORDS: Record<string, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { heading: true }),
  FLEX: "Flex",
  SUPER_FLEX: "Superflex",
};
```

  DEF then reads "Team defense", the words setup already uses (setup/lineup-stepper.tsx). To keep "Defense", add `short: ["DEF"]`. Do not touch the test.

MEDIUM

M1. The menu and tools page lag after switch-off, and they are not the only ones. The builder's report names one cache. These also keep mock draft words:
- Menu and tools page: up to 5 minutes (unstable_cache in listed.ts).
- /sitemaps/core.xml: Next keeps it for an hour, and nothing clears it on save. Its header (xmlResponse in lib/sitemap/sections.ts) also lets an outside cache keep it for an hour and serve it stale for up to a day more.
- /api/og/page/mock-draft: see M2.
- Failure: the owner switches the feature off, and the sitemap still sends search engines to a page that is now a 404.
- Checked and not lagging: /plus, /contact, /about and /tools. The site header reads cookies, so they are rendered on every request (the last build's .next/prerender-manifest.json lists none of them), even though /plus and /contact say revalidate = 3600. /tools lags only through the listed flag.
- Fix, app/admin/mock-draft/actions.ts:

```ts
import { revalidatePath, revalidateTag } from "next/cache";
import { MOCK_DRAFT_LISTED_CACHE_TAG } from "@/lib/mock-draft/listed";

  if (saved.ok) {
    revalidatePath("/admin/mock-draft");
    // The menu and the tools page.
    revalidateTag(MOCK_DRAFT_LISTED_CACHE_TAG);
    // Each of these files names mock drafts only while the switch is on.
    for (const path of ["/llms.txt", "/llms-full.txt", "/sitemaps/core.xml"]) {
      revalidatePath(path);
    }
  }
```

- Fix, sitemap header: let xmlResponse take a cache control argument, and have app/sitemaps/core.xml/route.ts pass "public, max-age=0, must-revalidate", as the two llms files now do.
- Test, app/admin/mock-draft/actions.test.ts:

```ts
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag }));
vi.mock("@/lib/mock-draft/listed", () => ({ MOCK_DRAFT_LISTED_CACHE_TAG: "mock-draft-listed" }));
// in beforeEach: revalidateTag.mockClear();

  it("clears the menu flag and every stored file that lists mock drafts after a good save", async () => {
    update.mockResolvedValue({ ok: true });
    await saveMockDraftSettings({}, null);
    expect(revalidateTag).toHaveBeenCalledWith("mock-draft-listed");
    for (const path of ["/llms.txt", "/llms-full.txt", "/sitemaps/core.xml"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });
// in the refused test: expect(revalidateTag).not.toHaveBeenCalled();
```

M2. The landing page's link preview picture outlives the switch.
- app/api/og/page/[key]/route.tsx. The switch is checked, but the 200 carries HEADLINE_CARD_CACHE: one day at the edge, then up to 7 more days stale. revalidatePath does not clear that header's copies.
- Failure: /api/og/page/mock-draft still answers with the card the day after switch-off.
- Fix: pass a second argument to renderHeadlineCard: `key === "mock-draft" ? "public, max-age=0, must-revalidate" : undefined`. Undefined keeps the default for every other card.

M3. Several switch gates have no test.
- Tested off and on: both llms files, the nav tree, the listed flag, mockDraftSitemapUrls, landing page metadata.
- Not tested: the picture card's 404; app/tools/page.tsx (the entry and the tool count); the core sitemap section really reading the switch, and throwing on a failed read; that site-header-controls.tsx and section-subnav-slot.tsx pass the flag as the third argument.
- Failure: dropping `isMockDraftEnabled()` from the picture route, or passing `true` in the header, breaks no test.
- Fix: add one off and on test for each. The sitemap test calls loadSitemapSection("core") with the settings row on, off and failing.

M4. "Run it again" does not run it again.
- app/mock-draft/[code]/results/page.tsx passes runAgainHref="/mock-draft/new", which reads nothing from the address. The page also has "Start a new mock draft" going to the same place.
- Failure: a member who drafted with 10 teams and 25 rounds presses the main button and gets the defaults, with nothing to say so.
- Fix for launch: change the label in results-view.tsx to "Start another mock draft" and remove the second "Start a new mock draft" from the finished page. Bring back "Run it again" with the prefill (see NOT BUILT).

M5. The copied text says "not graded" when the grades only failed to load.
- results-view.tsx, resultsText. gradesFailed is not looked at, so a failed read is pasted into a group chat as "Team 1, Jo (not graded)".
- Fix: when there is no letter, print "grade did not load" if gradesFailed, else "not graded". Add a test for each.

M6. "Copy image link" hands out an address that is a 404 for anyone signed out. See OWNER DECISION.
- The Copy image button also falls back to that link when a browser refuses the picture, and says the link was copied.
- Fix for launch, with the member-only rule kept: let ShareStrip leave out the image link, leave it out here, and make the helper "Copy a picture of your draft, or a link to this page. People need a free account to open the link."

M7. "My mock drafts" leads to a page with no such list.
- components/mock-draft/room/room-notices.tsx, RoomGone, links to /tools/mock-draft, which has no list of the member's rooms.
- Fix: build the list (see NOT BUILT), or call the link "About mock drafts" until it exists. That file belongs to the running fix round.

M8. The landing page says "dynasty startup" in its opening sentence and never explains it. Plan 12.18 asks for a plain explanation the first time.
- Fix: first entry in TERMS: "Dynasty startup", "The first draft of a dynasty league, where you keep your players from one season to the next."

LOW

L1. Grading switched off is not told apart from a draft that could not be graded.
- results/page.tsx drops data.gradesOff. The reader gets three lines on how grades work, then "Grades are not available for this draft."
- Fix: pass gradesOff through ResultsView to GradeList. When true, leave out the three help lines and say "Draft grades are switched off right now."

L2. The format shown is today's name, not the stored one.
- readRoomResults returns format from readRoomFormat, which reads the live formats table. The stored results hold formatName. A renamed format changes an old result, and a removed one makes the whole page fail.
- Fix, read-results.ts: add `formatName: results?.formatName ?? format.displayName` and use it in the page and the picture. To survive a removed format, let the format read fail softly when formatName is stored.

L3. With no stored source, the masthead says "Values from the source used for this draft." No values or grades are shown then, so the sentence says nothing.
- Fix: make sourceName nullable in ResultsView and leave the sentence out when it is null.

L4. The join form is silent on a second wrong try.
- join-form.tsx. The same error text is set again, so the alert does not change, and focus is already in the field when Enter was pressed. A screen reader says nothing.
- Fix: keep a count of tries and put `key={tries}` on a span inside the alert paragraph, so the text is inserted again.

L5. The join form refuses a pasted room link, the thing a member is most likely to have.
- Fix: before the check, take the code from a link: `value.match(/\/mock-draft\/([0-9a-z]{10})(?:[/?#]|$)/i)?.[1] ?? value`. Keep building the address from the code alone. Help line: "Paste the room link, or type the code at the end of it."

L6. The "How it works" steps can lose their order for VoiceOver.
- app/tools/mock-draft/page.tsx. The ol has no list style, so Safari may not treat it as a list, and the drawn numbers are aria-hidden.
- Fix: add role="list" to the ol, and remove aria-hidden from the number.

L7. Copy image tells a blind reader nothing about what they copied.
- The picture is never shown on the page, so there is no alt text to check. The spoken description is only "Jo's mock draft grade and starting lineup.", also when the picture says "No grade for this draft".
- Fix: the route sets PICTURE_DESCRIPTION_HEADER (lib/picture-description.ts) with encodePictureDescription of what it drew: title, gradeWords(letter) or "No grade for this draft", place, and the starters. Copy image already reads that header out.

L8. One Copy image press can draw the picture twice.
- The button warms the picture on focus or hover, then fetches it. "private, no-store" means both are full draws, each using a picture slot and a read slot.
- Fix: Cache-Control "private, max-age=60" on the 200 only.

L9. The llms-full.txt list of tools that need a free account leaves out the mock draft.
- The builder says the cost sentence covers it. That sentence is missing when the boards feature is free or the settings read fails.
- Fix: when mockDraftOn, the sentence reads "The On The Clock draft helper, Manager Pulse, the Free Agent Finder and the Mock Draft Room need a free account."

L10. The results page has fixed metadata, so its title does not follow the switch. From reading Next 15.5, a full page load that ends in notFound() uses the not-found page's title, so I found no leak there. I did not test it.
- Fix: use generateMetadata and return {} while the switch is off, as the landing page does.

COPY

Each line is the current text, why it fails, then the rewrite.
- "People in a room" "16": watchers are not capped at 16, and 16 is the most, not the number. Rewrite: label "Most teams in a room", value "16".
- "Every team gets one, with a picture to share.": only a drafter gets a picture. Rewrite: "Every team gets a grade. Yours comes with a picture to share."
- ADP, "The average spot where a player is drafted.": never says what the letters mean. Rewrite: "Average draft position: the average spot where a player is drafted."
- Superflex, "A starting spot that takes a QB, RB, WR or TE.": explains one term with four codes. Rewrite: "A starting spot that takes a quarterback, running back, wide receiver or tight end."
- "3RR means third round reversal. ..." under the term "3RR": repeats the term. Rewrite: "Third round reversal. Round 3 runs in the same order as round 2, then the draft goes back and forth as usual."
- "Run a dynasty startup draft with friends in a live room. ..." (listings): does not say it is practice. Rewrite: "Practice a dynasty startup draft with friends in a live room. The computer drafts for any team nobody takes."
- "Screen reader ready" (picture card): vague. Rewrite: "Works with screen readers".
- "These results did not load" followed by "That did not work. Nothing changed. Try again.": "Nothing changed" makes no sense for a page that only reads. For the code "failed", write "Check your connection and try again." Keep the server's sentence for rate_limited.
- "You come straight back here after.": reads oddly. Rewrite: "You will come back to this page after you sign in." The invite notice has the same line.
- "Mock draft results are shown to FF Beacon members.": the drafters only rule makes this too broad. Rewrite: "You need an FF Beacon account to see mock draft results. Sign in or create a free account."

Several of these are the spec's final copy, so change the spec with them.

OWNER DECISION: WHO MAY SEE THE SHARE PICTURE

- What the plan and spec say: the plan asks for a branded share image (12.7) and the spec gives it a "Copy image link" button. Neither says who may open it. Both say a signed-out visitor sees no room detail.
- What happens now: only a signed-in member who may open the room can see it. Copy image works. A copied picture link shows nothing to a signed-out friend, and no preview appears in a chat.
- Choice A: keep it for members and remove the picture link button. A drafter can still paste the picture itself.
- Choice B: a public picture that a drafter turns on for their own team. It would hold the grade, the place, the number of teams, the format, the value source and the starters' names. It would not hold the room name, any member or team name, or the room code. Its address would be a separate random one that the drafter can switch off, and any wrong address would be the same 404. It must also stop working when the mock draft switch is off.
- My pick: A for launch, B later if people ask. B needs a new table or column.

NOT BUILT

- "Your mock drafts" list: required for launch. Plan section 5 promises it, and a member who loses the link can otherwise find open rooms only by hitting the room limit in setup. Needs a service in lib/mock-draft/server that lists rooms the member owns or has a team in (paged, newest first, code, name, status, format, pick and finish date, no ids), read on the landing page for signed-in members. It must not call the room read, which joins. A failed read must say so, not "You have no mock drafts yet."
- Run it again prefill: can wait, if M4's label change ships. Needs /mock-draft/new?from={code}, the code shape check, an openRoom read of the settings that joins nobody, and a wider SetupPrefill. Without room access, show the plain form.
- League Draft Room button: can wait. Needs /mock-draft/new?league={id} with the league's format, team count and starting spots, plus the switch check. Without the prefill it would promise something it does not do.
- On The Clock button: can wait. One link, shown when isMockDraftListed() is true, with an off and on test.
- Home card: can wait. Needs a switch check in app/page.tsx. The saved site layout does not know the tool, so it needs withMockDraft there too.
- Footer: can wait. It reads the static tool list, so it needs the flag passed in.
- Search: can wait, but do it first of these, since members look for tools by name. The entry must be added on the server. Putting it in the static list would show it with the switch off.
- The About page tool count: do it with the home card, so the numbers agree with the tools page.

CHECKS

- npx tsc --noEmit -p .: clean.
- npx eslint on the reviewed files: clean.
- npx vitest on the new tests, admin mock draft, results components, llms, sitemap, nav tree, lib/site.test.ts and the guard and naming tests: 292 passed, 1 failed (H1).
