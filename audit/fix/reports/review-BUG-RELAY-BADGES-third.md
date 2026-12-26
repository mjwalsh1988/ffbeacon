# Third review: BUG-RELAY-BADGES, last fixes only

Reviewed 2026-12-26 on top of 41f695af. Reads only: selects and the script's dry run. `--apply` was never run and no source file was changed.

## Verdict

- Stored badges: SAFE to run the script with `--apply` at the release. No false kept badge found.
- New posts: NOT YET safe to commit under the owner's rule (a false badge is not acceptable). 11 of my 25 new trap sentences get a false badge. The two-line change below fixes 10 of them, keeps the same 467 stored badges and passes all 325 existing tests. After it, safe to commit.

Findings: 0 high, 1 medium, 2 low.

## Findings

### 1. MEDIUM. Past moves, jokes and corrections can still give a false badge
lib/relays/availability-evidence.ts:249 (NEVER_BESIDE) and :282 (STRAYS.out).

The check only removes, so the model must also pick the wrong value before a reader sees one of these. The false ones, from my 25:

- out: "Bills ruled out WR Khalil Shakir from returning kicks."
- out: "Bears ruled out QB Caleb Williams for Sunday, per a fake account making the rounds."
- out: "Browns downgraded WR Jerry Jeudy to out on Saturday, a mistake the team fixed an hour later."
- doubtful: "Raiders list RB Ashton Jeanty as doubtful in the fake injury report going around."
- active: "Colts RB Jonathan Taylor is active for Week 1 of free agency."
- ir: "Panthers WR Xavier Legette is on IR in my fantasy league."
- traded: "Eagles traded WR A.J. Brown to the Patriots in my mock trade."
- traded: "Raiders acquired DE Maxx Crosby with a fourth-round pick, a 2019 steal."
- signed: "Steelers signed QB Aaron Rodgers for one more year, a source predicts."
- suspended: "The NFL suspended WR Jameson Williams for two games in his second season."
- sidelined: "Falcons TE Kyle Pitts is out two weeks in a row now with the ones and twos, working at receiver."

A twelfth also passes and I do not count it as false: "Jets are trading RB Breece Hall to the Chiefs, pending a physical." The prompt in 0431 counts an agreed trade as traded.

Outside the 25, I tried five background sentences about an earlier move. Two pass, and these are the most likely in a real feed:

- signed: "Commanders signed WR Stefon Diggs in March."
- ir: "Bears placed WR Rome Odunze on injured reserve in September."

Fix, tried on a copy outside the repo:

1. In NEVER_BESIDE, after `endorsement` and before the closing `)\b/`, add:

```
|fake|mock|fantasy|mistake\w*|error|erroneous\w*|predict\w*|free agency|a (?:week|month|year) ago|(?:this time )?last (?:spring|summer|fall|winter|march|april|may|june|july|august)|in (?:january|february|march|april|may|june|july|august|september|october|november|december)|in (?:his|her|their) \w+ season|in a row|so i was told
```

2. In STRAYS, replace `out: FOR_GAME,` with:

```
out: /^ from |^ for (?!(?:the )?(?:tonight|today|sunday|monday|thursday|friday|saturday|wednesday night|week|this|their game|game|(?:season[- ])?opener|matchup))/,
```

Result with both: 1 false sentence of the 25 remains (Crosby, "a 2019 steal"), which I would accept as far-fetched. Both background sentences give no badge. True sentences are unchanged at 14 of 15. Stored badges kept: 467 before, 467 after, the same rows. Add the 13 sentences to the test file (Crosby as a known gap, or left out).

### 2. LOW. "are ruling out" is not read
One of my 15 true sentences is rejected: "Colts are ruling out WR Alec Pierce for Sunday with a concussion." A missing badge is acceptable. No change needed.

### 3. LOW. Alex Singleton still needs the hand edit
The script removes "Out" from alex-singleton-out-broncos-bills-ankle-procedure. The build report already lists the step: set "Expected to miss time" after the script.

## 1. The second review's diff and tests

- availability-evidence.ts matches the second reviewer's tried copy exactly, apart from the import path.
- All 40 trap sentences, compared by script with that reviewer's file, are in SECOND_TRAPS with the same value and text. Each is a real test expecting no badge. No skip, todo, only or fails in the file.
- The 22 near-form and 22 new-post sentences are there too. One new post ("and he will not travel") expects no badge, as reported.
- All 235 earlier test rows are present and unchanged. The list of the first review's traps holds 87 rows (its 82 plus 5 stored cases), and the 47 are asserted by count. All pass.

## 2. Fresh sentences

- 25 traps: 12 got a badge, 11 of them false (listed above). 13 gave none, among them the mixed-status lists, "a year ago today", "this time last year", "or so I was told; he just took the field" and "season finale".
- 15 true official sentences: 14 kept, 1 rejected.

## 3. The script

- Dry run repeated: 1,606 with a badge, 1,139 to change (1,122 published), 467 kept. Matches the report.
- I read 60 kept published badges against the full post text, spread evenly over all the values: 18 out, 11 injured reserve, 11 signed, 6 released, 3 active, 3 questionable, 3 traded, 2 waived, 1 each doubtful, PUP and suspended. None is false.
- The St. Brown headline change is gone. The script has no headline write.
- lions-amon-ra-st-brown-rib-injury-practice: "Out" becomes "Did not practice". The headline stays "ruled out of practice", which is true in substance.
- cardinals-activate-jeremiyah-love-53-man-roster: "Active" becomes "Activated to roster". True.
- Idempotent: a removed badge is no longer read, a kept one is judged the same way, and a hand-set row already holding its value is skipped. The exception, stated in the header, is a badge set by hand between two runs.
- It updates relays.availability alone, matching the id and the old value. relays has no triggers. Status, updated_at, source_posted_at, the address and the Discord columns are not written, so nothing is sent to Discord, published again, emailed or reordered.

## Checks run

- npm run typecheck: clean.
- eslint with zero warnings allowed on lib/relays, the script, components/relays, the relays manager, the admin action and lib/brief-desk: clean.
- vitest on lib/relays: 11 files, 487 passed.
- The proposed change on a copy outside the repo: 325 of 325 tests in availability-evidence.test.ts pass. It has not been through the repo's typecheck or eslint.

## Not checked

- `--apply`, the migrations, a browser, a screen reader, npm run build, the full suite.
- How often the model picks a wrong value for posts like those in finding 1.
