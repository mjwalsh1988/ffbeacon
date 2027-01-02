# Mock draft design spec 5: Mock This League

Written 2027-01-01 (MD-T139). It replaces plan section 21.4 items 5 and 31 (idea 1), which
said no to setup from a league: the owner asked for it on 2027-01-01. Earlier specs hold
where this is silent.

Owner decisions: the words "Mock This League" with one short line; dynasty leagues only;
settings only, never managers, team names or draft slots; no button while mock drafts are
switched off.

---

# 1. The way in

## 1.1 What it is

One link drawn as a button, with one line under it.

- Link: "Mock This League". `ss-btn ss-btn-violet`. Violet is the action about your own
  leagues. It is 48 px tall and has the site's focus outline.
- Line: "Practice a startup draft with this league's settings." `text-sm text-ink-muted`,
  tied to the link with `aria-describedby`. It does not say "same teams": teams in the mock
  are empty, and an 18 team league gets 16.
- Address: `/mock-draft/new?league={Sleeper league id}`. No prefetch, because opening the
  page counts against a limit.

## 1.2 Where it goes

In the masthead's row of league facts, after Roster and Scoring, so it is never above a
fact the reader came for, and the reading order is the same as what is seen.

| Width | Layout |
|---|---|
| 1536 and up | A third column beside Roster and Scoring, 240 px, with a rule on its left. The line is under the button. It uses space that was empty |
| 768 to 1535 | The last row of the header. The button is on the left, 216 px, and the line sits over "Last updated" beside it. The gaps above it are smaller to make the room |
| Under 768 | Under Scoring, above "Last updated". The button is full width, the line under it |

From 768 up the header is no taller than it was without the button. That is the rule to keep
when this changes, and it is measured, not judged by eye.

Both editions: violet fill with its own text token, and the line in the muted ink token.
Nothing is told by color.

## 1.3 When it shows

- The league is a dynasty league: Sleeper settings type 2, by `deriveKeeperStyle`. Keeper,
  redraft and chopped (type 3) leagues have none.
- The mock draft switch is on, by the cached answer the site header uses
  (`isMockDraftListed`), so a league page makes no extra read. A failed read hides the
  button. The setup page decides access itself.
- Every page drawn in `LeagueShell`, the league Draft page included. That page gets the
  same button in the same place and not a second one.
- Signed out, it goes to sign in and comes back to the same filled in form.

---

# 2. The form in league mode

## 2.1 Page

- h1 "Start a mock draft" and the eyebrow do not change.
- Description: "Check what came from your league, answer what is left, then create the room."

## 2.2 Order on the page

1. h1 and description.
2. h2 "Filled in from {league}", the league panel.
3. The step rail with three steps: "1 Clock", "2 Extras", "3 Invite".
4. h2 for each step: "Step 1 Set the clock", "Step 2 Add extras", "Step 3 Invite people".
5. "Your room" panel with "Create the room", as in the normal form.

On a phone one step shows at a time as today, and the first one also has "Create the room
now". The league panel stays above the steps.

## 2.3 The league panel

`section`, `border-t-4 border-accent bg-wash`, 16 px padding, 24 px from `sm`. No card, no
shadow. No kicker: the h2 already says it.

- The h2 in `ss-display`, 24 px on a phone and 32 px from `sm`.
- A `dl`: "Format" ("Superflex, TE premium, PPR"), "Teams" ("12"), "Rounds" ("30"),
  "Starting lineup" ("1 QB, 2 RB, 3 WR, 2 TE, 2 FLEX, 1 SUPERFLEX"). Format, Teams and
  Rounds are figures of one size, 26 px on a phone and 40 px from `sm`. The row of position
  cells (`LineupSpots`) is under the lineup and is decoration, with smaller cells on a phone.
  The list shows the values in use now. One that was changed has the tag "Changed".
- What to know about a setting that does match is a plain line, never a difference: tight
  ends under Format, taxi and injured reserve under the lineup.
- h3 "What is different from your league" and a list, when something is known not to match.
- h3 "What to check" and a list, when something could not be read. We do not call it
  different, because we do not know.
- A sentence goes when its setting is changed by hand. The tight end line stays in a format
  with the same bonus.
- The page has one name for a format, the plain one. "Your room" and the list order use it
  too when a league filled the form in.
- A link "Back to {league}", beside the button below.
- The button "Change these settings", outline, with a plus or minus.

## 2.4 The disclosure

- A real button with `aria-expanded` and `aria-controls`. Its words do not change. The
  region it controls is always in the page and is `hidden` while closed.
- Opening puts focus on the region's h3 "Settings from your league", which is how it is
  announced. Under it: "Changes here are for this mock draft only." Then Format, Teams,
  Rounds and Starting lineup, the same controls as the normal form.
- The last thing in the region is "Done changing". It closes the region and puts focus back
  on the button. Closing with the button leaves focus there.
- A change is kept when the region closes.
- Changing the format keeps the league's lineup. Only the quarterback spots follow the
  format: one quarterback has no superflex spot, superflex adds one. It is said politely and
  written under the format: "The starting lineup changed to fit this format: 1 superflex spot
  removed. The other spots are the same." Going back says "The starting lineup is the one from
  your league again." A lineup the member changed by hand is left alone.
- If a filled in setting is refused, the region opens by itself, and the link in the error
  summary goes to the control.

## 2.5 What is asked

Everything a league does not say: time per pick, what happens when time runs out, computer
speed, draft order, next year's rookie picks, team order, your list order, room name, who
can watch, chat. They start on the usual defaults. The room name starts as "{league} mock
draft", cut to fit 60 characters. A league name with a blocked word is not used for it.

Computer team modes are set in the lobby, as today.

## 2.6 What a screen reader hears on arrival

Focus is left where the browser puts it. The room announcer says once, politely: "Some of
your settings were filled in from {league}." and, when it applies, "One setting is different
from your league." or "{n} settings are different from your league.", then "One setting needs
a look." or "{n} settings need a look." for what could not be read. The panel is the first
thing after the description, so reading on gives the details.

## 2.7 When the league cannot be used

The normal form with all five steps, and a notice above it with a flare edge, also said
once:

| Case | Words |
|---|---|
| The read failed, or too many in a minute | "We could not load that league just now, so nothing was filled in. Try again, or set up the room yourself." with the link "Try again" |
| No such league, or not an id | "We could not find that league, so nothing was filled in. You can still set up a room here." |
| Not dynasty | "Mock drafts are for dynasty leagues for now, so nothing was filled in from {league}. You can still set up a dynasty startup here." |

---

# 3. From a league to settings

`lib/mock-draft/league-setup.ts`, pure. Everything is worked out on the server from the
stored league row. The address carries the id only, and creating the room checks every value
again as before.

| Setting | Rule | When it cannot match |
|---|---|---|
| Format | The league's one value format, from `resolveLeagueContext` on FF Beacon values, which every mock draft uses | Not offered (best ball): the closest offered one. Any difference in scoring, superflex or best ball is said. The tight end bonus is explained and not counted |
| Teams | `total_rosters` | The nearest of 10, 12, 14, 16. Halfway goes to the larger |
| Lineup | One spot for each starting spot | Two position flex spots become flex. Spots over the limit are cut to it. Defensive players and unknown spots are left out. A lineup a computer team cannot fill becomes the usual one |
| Rounds | Starters plus bench. Taxi and injured reserve are not counted: they are stashes and not startup picks. Said when the league has any. Spots that were left out take their rounds with them | Kept between 10 and 30 |
| Missing from the league | The usual value | Said, with "check" |

Sentences:

- "Your league is {Superflex, Half PPR}. The closest format here is {Superflex, PPR}." A catch score other than 0, 0.5 or 1 is its number: "{Superflex, 0.75 points per catch}".
- About: "Tight ends here are valued for {0.5} extra points per catch. Your league gives {0.75}, so they are worth a little more there." "A little" goes when the gap is over 0.5, and it is "less" when the league gives less.
- About: "The values here have no tight end bonus. Your league gives {0.25} extra points per catch, so tight ends are worth a little more there."
- About: "Your league's {4} taxi spots and {3} injured reserve spots are left out of the rounds."
- Check: "We could not tell how many quarterbacks your league starts, so this format is for one. Check the format."
- Check: "We could not tell how your league scores, so check the format."
- "Your league has {18} teams. Mock drafts go up to 16, so this one has 16."
- "Your league has {8} teams. Mock drafts start at 10, so this one has 10."
- "Your league has {11} teams. The closest size here is 12."
- Check: "We could not tell how many teams your league has, so check the number."
- "Your league has {32} roster spots. Mock drafts go up to 30 rounds, so this one has 30."
- "Your league has {8} roster spots. Mock drafts have at least 10 rounds, so this one has 10."
- After spots that were left out, the two above start "Without the spots left out, your league has".
- "Your league starts {3} defensive players. Mock drafts do not have them, so those spots and their rounds are left out."
- "Your league has {1} starting spot that mock drafts do not have, so it and its round are left out."
- "Your league has {1} flex spot for two positions only. Here it takes a running back, wide receiver or tight end."
- "Your league has {10} flex spots. Mock drafts allow up to 5, so this one has 5."
- "Computer teams could not fill your league's lineup, so this is the usual one." What was left out, and its rounds, is still said after it.
- Check: "We could not read your league's lineup, so this is the usual one. Check the lineup and the rounds."
- Check: "We found no starting spots in your league that mock drafts have, so this is the usual lineup. Check the lineup and the rounds."
