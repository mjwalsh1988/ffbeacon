# BUG-RELAY-BADGES: status badges the source post does not state

Built from investigate-relay-status-badges.md with every change in
review-investigate-relay-status-badges.md. Nothing was applied, written to the
database, posted or sent. Nothing was committed or staged.

## Files changed

New:

- lib/relays/availability-evidence.ts
- lib/relays/availability-evidence.test.ts
- lib/relays/types.test.ts
- components/relays/relay-card.test.tsx
- scripts/fix-relay-status-badges.ts
- supabase/migrations/0430_relay_status_values.sql
- supabase/migrations/0431_relay_status_prompt.sql

Edited:

- lib/relays/types.ts, extract.ts, write.ts, review-queue.ts
- lib/relays/extract.test.ts, write.test.ts
- lib/beacon-brief/curate.ts
- lib/brief-desk/datasets.ts, datasets.test.ts, dataset-read.ts
- components/brief-desk/blocks/injury-timeline.tsx
- components/relays/relay-card.tsx
- components/admin/brief-desk/relays-manager.tsx, relays-manager.test.tsx
- app/admin/brief-desk/actions.ts, app/admin/brief-desk/relays/page.tsx

lib/database.types.ts is unchanged. The column is typed as a string, so nothing
needed it.

## What each change does

- Ten new status values, so a practice report, a roster move and a game status
  are no longer forced into the old list. Labels are the approved ones.
- A code check (availability-evidence.ts) drops any badge the post does not
  state. It only ever removes. Negation, doubt, a question, a plan for the
  future or a status that belongs to another player gives no badge.
- New Relays and native edits of a source post go through the check. The
  owner's text edit leaves the badge alone.
- The prompt section now describes the three kinds of status separately.
- A card shows one badge as one string. The week appears only with a game
  status, and the separate week chip is shown only when there is no badge. A
  post from Monday before 6 PM or Tuesday before 9 AM Eastern shows the game
  status with no week, because its stored week may be last week's.
- Admin: a "Status badge" select on the Relay edit form, with its own save
  button. Saving a badge changes the badge alone. It does not hide, publish,
  unpublish, send to Discord or email anything, and it does not move
  updated_at. The server action checks the admin and the value.
- Weekly Brief injury timeline: lists out, doubtful, IR, PUP, out for the
  season, expected to miss time and designated to return. Reports are read
  oldest first. A full practice clears out, doubtful and expected to miss time.
  A limited or missed practice neither adds nor clears. A later report that
  changes nothing is shown beside the row.
- Waiver targets: a player with an unresolved injury report is not offered.
- The tile also counts players out for the season.
- Correction script: see below.

Projections, Discord cards, emails, RSS, share images of Relays and structured
data do not read the badge, so none of them changes.

## Text for the owner to see

Badge labels, new:

- "No injury designation"
- "Questionable to return"
- "Did not practice"
- "Limited in practice"
- "Full practice"
- "Activated to roster"
- "Elevated from practice squad"
- "Designated to return"
- "Out for the season"
- "Expected to miss time"

Unchanged labels: "Out", "Doubtful", "Questionable", "Active",
"Injured reserve", "PUP list", "Released", "Signed", "Traded", "Suspended",
"Waived".

Game status with a week: "Out, Week 16" (the same shape for the other game
statuses).

Admin:

- "Status badge"
- "No badge"
- "Save badge"
- "Save badge changes the badge alone. Nothing is published, hidden or sent to
  Discord."
- "Badge saved."
- "Badge removed."
- "Badge: Out" (the label of the stored badge, on each row)
- "Relay not found, or it is retracted."

Weekly Brief:

- Timeline note: "Players the period's Relays report as out, out for the
  season, expected to miss time, doubtful, on injured reserve, on PUP or
  designated to return, by their newest report. The status is from the report
  on the date shown. The expected return is the later end of the reported
  timeline, counted from ..." (the rest of the sentence is unchanged)
- Waiver note: "... excluding players on the injury timeline or with an
  unresolved injury report. ..."
- Tile: "Players ruled out, out for the season or placed on IR"
- Table heading "Later report", with "None" in empty cells.
- Table heading "Reported". This one is my addition: the approved note says
  "on the date shown", and the table showed no date. Remove both if unwanted.

Prompt wording (stored in the database, editable in admin):

- The full availability section is in
  supabase/migrations/0431_relay_status_prompt.sql.
- Added to the headline rules: "Use the post's own word for a practice report:
  a player who did not practice is never "ruled out"."

St. Brown headline, for you to change by hand in admin (the script does not
touch headlines):

"Lions listed WR Amon-Ra St. Brown as a non-participant in practice due to his
rib injury."

## Migration order

1. 0430_relay_status_values.sql BEFORE the deploy. It only widens the allowed
   values, so the old code keeps working.
2. Deploy.
3. 0431_relay_status_prompt.sql AFTER the deploy. It raises an error if the
   stored prompt no longer holds the wording it replaces.

The code works before 0431: the old prompt returns old values and the check
drops the ones the post does not state.

## Correction script, dry run (reads only, --apply never run)

Relays with a badge: 1,605. Rows to change: 838, of which 828 are published.

- active -> none: 326 (324 published)
- out -> none: 311 (306)
- questionable -> none: 103 (101)
- ir -> none: 25
- signed -> none: 22 (21)
- traded -> none: 13
- pup -> none: 6
- suspended -> none: 6
- doubtful -> none: 5
- released -> none: 5
- waived -> none: 2
- Hand set (14): active -> activated 1, active -> elevated 1,
  active -> no_designation 2, active -> practice_full 2, out -> out_season 2,
  out -> practice_dnp 2, out -> return_designated 1, out -> sidelined 1,
  pup -> return_designated 1, signed -> practice_limited 1

No hand-set report was missing and no Relay lacked its source post. The count
is above the review's estimate of about 783, mostly from "active" and "out".

I read samples of the removals and the kept game statuses, not all 838. Some
true statuses are removed because the sentence also holds a doubt word or
"with X" (for example a listed-as-questionable player who "would play"). That
is the intended bias. A removed badge can be set again in admin, but only AFTER
the script has been applied: a later run removes any badge the post does not
state, whoever chose it.

The script saves the old values to data/relay-status-badges/ before writing and
changes only relays.availability.

## After the push

1. Apply 0430 before the deploy.
2. Deploy.
3. Apply 0431.
4. Run: npx tsx --env-file=.env.local scripts/fix-relay-status-badges.ts
5. Read the list it prints.
6. Run it again with --apply.
7. Check the two reported pages:
   /brief/relay/lions-amon-ra-st-brown-rib-injury-practice
   /brief/relay/cardinals-activate-jeremiyah-love-53-man-roster
8. Change the St. Brown headline in admin.
9. Do all of this before the week 16 Brief is drafted (Tuesday, December 29).
10. Read the first two days of new badges.

No cache needs clearing by hand. Relay pages read the database per request; the
home page news and Brief pages that quote a Relay refresh within 5 minutes.
Week 1 to 3 Briefs that quote a Relay draw the live card, so their badges
change too.

## Checks

- npm run typecheck: clean.
- eslint on the changed files, --max-warnings 0: clean.
- vitest for lib/relays, lib/beacon-brief, lib/brief-desk, lib/league-relay,
  components/relays, components/brief-desk, components/admin/brief-desk,
  app/brief, app/admin/brief-desk: 84 files, 1,354 tests passed.
- Guard and naming tests: 11 files, 71 passed.
- The 47 review sentences are in availability-evidence.test.ts, taken from the
  reviewer's scratch file (the review text does not list them), plus more than
  twenty of my own.

## Not checked

- npm run build and the full test suite.
- Neither migration was run, not even in a rolled-back transaction.
- Nothing was viewed in a browser or with a screen reader.
- The admin test stubs select options, which the fake DOM does not keep.
- The --apply path has not run.

## Known limits and follow-ups

- The check reads text. It cannot always tell which player a status belongs
  to.
- A coach's "will not play" becoming "Expected to miss time" rests on the
  prompt. The check only removes.
- Some true statuses are dropped for a doubt word elsewhere in the sentence.
- A line break does not end a sentence in the check.
- The weekly Brief writer is still sent the raw status value.

## Review fixes

This section replaces what is said above about the check, the dry-run counts,
the backup location, the St. Brown headline and the test counts.

### High and medium (findings 1 to 4): the check was rebuilt

lib/relays/availability-evidence.ts is now an allow list. A badge passes only
when one sentence names the Relay's primary player as the subject or object of
the status, takes a short positive form for that exact value, and holds no
negation, doubt, plan, past-status or other-subject wording outside that form.
Only team names, positions, a few labels and "X says" may come before the
subject. With no primary player there is no badge. A line break now ends a
sentence.

What this gives up (each is a missing badge, not a false one):

- Present tense roster news: "Seahawks elevate RB Joe Mixon", "are waiving".
- A pronoun: "he is out indefinitely".
- A nickname: "JSN did not practice". A shortened first name ("Cam" for
  Cameron) is read.
- Any sentence with a second clause holding "will", "expected", "but" and so
  on. The reported Love activation is one; its badge is hand set.
- "Lions rule out St. Brown, who could return in Week 17."

Tests: the 82 trap sentences from the reviewer's scratch file (probe.ts), the
findings' stored cases, the earlier 47, my own sentences, and at least one true
sentence for every value. Each sentence that must fail is tried against every
name in it as the primary player. Some expectations in the earlier lists moved
from true to false for the reasons above.

### Low

- 5: the edit panel closes after "Save badge".
- 6: the backup goes to ffbeacon-relay-status-badges/ in the system temp
  folder (data/ is not ignored). Copy it somewhere lasting if you want to keep
  it.
- 7: an out_season row is season ending "yes" with no return week.
- 8: the write.ts header says a source post edit replaces the owner's badge.
- 9: the script header says to run it once.

### Dry run (reads only, --apply never run)

Relays with a badge: 1,605. Rows to change: 1,283 (1,266 published). Rows kept
as they are: 322.

- active -> none 337, out -> none 344, questionable -> none 145
- signed -> none 138, ir -> none 104, traded -> none 75
- released -> none 45, suspended -> none 38, waived -> none 22
- pup -> none 15, doubtful -> none 6
- 14 hand-set rows, as before

This removes 445 more badges than the first build. Many of them are true,
mostly roster news. Harvey is now removed.

### Hand check of kept game badges

176 published game badges are kept (134 out, 24 active, 13 questionable, 5
doubtful). I read 40 spread across them against the source text (31 out, 6
active, 2 questionable, 1 doubtful). None is false. One is weaker than the
rest: josh-jacobs-broken-ring-finger-surgery-return-timeline keeps "Out" on
"Jacobs is out vs the Vikings before the bye", which is the reporter's word
from sources and not a team designation.

### St. Brown headline (now in the script)

The stored headline already says "ruled out of practice". The instruction was
to make it say that and not "ruled out", so I changed the false words only:

- Old: "Lions WR Amon-Ra St. Brown ruled out of practice due to rib injury."
- New: "Lions WR Amon-Ra St. Brown did not practice due to rib injury."

FOR THE OWNER TO CONFIRM: if the sentence you approved was the longer one
("Lions listed WR Amon-Ra St. Brown as a non-participant in practice due to his
rib injury."), change HEADLINE_FIX.to in the script before --apply.

Facts, page description, timeline and tags do not repeat "ruled out". No
Discord card is recorded for the row, and there is no body or summary. The
model's stored reading of the post repeats it; no reader sees it and it is not
changed. --apply writes the headline only while the old one is stored, and
writes no other column of it. After the push, step 8 is no longer by hand.

### Checks

- npm run typecheck: clean. eslint on the changed files: clean.
- vitest on the folders above plus the guard and naming tests: 88 files, 1,474
  tests passed; lib/brief-desk run again after the last edit, 155 passed.
- Not run: npm run build, the full suite, a browser, the migrations, --apply.

## Second review fixes

This replaces the counts, the St. Brown headline and the check's limits above.

- Findings 1 to 3 (medium): the reviewer's tried copy of
  availability-evidence.ts is applied, which is its diff plus "nose tackles?"
  in POSITIONS. Official forms such as "are placing on injured reserve",
  "season-ending injured reserve", "are trading", "are releasing", "are
  sending X to" a team, two-player lists and "expected to miss 4-6 weeks" now
  pass.
- Tests added: the 40 new traps (none gets a badge, so there is no known-gap
  todo), the 22 near-form sentences (none gets a badge) and the 22 new posts
  (21 keep their badge; "and he will not travel" is lost on purpose).
- Low 4: the headline change is removed from the script. The stored headline
  stays. The row's badge still becomes "Did not practice". Nothing on the site
  changes a headline, and the "FOR THE OWNER TO CONFIRM" note above is closed.
- Lows 5, 6 and 7: accepted as built, no code. A stated lost season only loses
  its badge; removing a newer badge can bring an older "Out" back on a redraft
  of week 15; a player the Relay does not link gets no badge.
- Low 8: the script now prints that the temp folder can be cleared and to copy
  the backup somewhere lasting.

### Dry run (reads only, --apply never run)

Relays with a badge: 1,606. Rows to change: 1,139 (1,122 published). Rows kept:
467.

- active -> none 337, out -> none 341, questionable -> none 132
- signed -> none 99, ir -> none 66, traded -> none 57
- suspended -> none 30, released -> none 27, waived -> none 17
- pup -> none 13, doubtful -> none 6, and the 14 hand-set rows

I read 30 kept and 30 stripped published badges, spread across the list,
against the post text (first 200 characters). No kept badge is false. Several
stripped ones are true but not said in an allowed form.

### After the push, additional step

After the script's --apply, set this by hand in the Relays manager:

- alex-singleton-out-broncos-bills-ankle-procedure: "Expected to miss time"
  ("will be out Friday").

Vita Vea needs no hand edit: bucs-vea-wirfs-season-ending-ir keeps "Injured
reserve".

### Checks

- npm run typecheck: clean. eslint on the changed files: clean.
- vitest on the folders above plus the guard and naming tests: passed.
- Not run: npm run build, the full suite, a browser, the migrations, --apply.

## Third check fixes

- Applied the reviewer's change to availability-evidence.ts: more words that
  mean a joke, a correction or an earlier move (NEVER_BESIDE), and "from" after
  an "out" form (STRAYS.out).
- Tests added: the 25 trap and 15 true sentences. 23 traps get no badge. One,
  "Jets are trading RB Breece Hall to the Chiefs, pending a physical", keeps
  "Traded": the reviewer does not count it as false, since an agreed trade is a
  trade. One is a known gap (below). 14 true sentences get their badge; "are
  ruling out" is not read, which is accepted.
- Low 3 (Alex Singleton hand edit) is already in "After the push".
- Dry run (reads only): 1,606 with a badge, 1,139 to change, 467 kept, the same
  rows as before.
- npm run typecheck and eslint: clean. lib/relays: 11 files, 527 passed, 1 todo.

## Known limits

- "Raiders acquired DE Maxx Crosby with a fourth-round pick, a 2019 steal."
  still reads as "Traded" (test.todo).

The admin "Status badge" control is the backstop: it changes or removes any
badge without touching the report.
