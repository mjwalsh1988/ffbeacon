MD-T114 build: "Run it again" carries every setting

No migration, no database access, no new route. Nothing was run in a browser.

DONE

- The results page links to /mock-draft/new?from={code}.
- The setup page reads that room only for its owner or a drafter, and only when it is finished. It joins nobody. No room, a bad code, a closed or unfinished room, a watcher and staff all get the plain form with no hint.
- Carried: format, teams, rounds, starting lineup, clock, computer picking and speed, draft order, rookie picks and rounds, team order (random or by hand only), watching, chat.
- Never carried: room name, people, team names, the order of teams, the code, any id.
- Every value goes through validateRoomSettings again with today's computer weights and offered formats. One that fails takes the usual value and is named. Creating the room checks everything again, as before.
- A lapsed sign-in keeps from (well formed codes only).
- The sentence is on step 1 and is announced once. Focus is not moved.

SENTENCES

- "Filled in from your last draft: format, teams, rounds, starting lineup, clock, computer picking, computer speed, draft order, rookie picks, rookie rounds, team order, watching and chat."
- "No longer allowed, so back to the usual setting: rounds and starting lineup."
- "That draft's format is no longer offered, so check the format."
- "The settings from that draft did not load. Check each step before you create the room."
- Computer speed is named only with computer picking on, and rookie rounds only with rookie picks on.

DECISIONS

- "Member of that room" is read as the owner or someone with a team in it. A watcher who can see the results still sees "Run it again" and gets the plain form.
- A failed or rate limited read says the settings did not load. The slot is claimed before the room is looked up, so the words say nothing about access.
- A carried lineup stays when the member changes the format, unless it is the usual lineup for its format.
- The old five key address (teams, rounds, format, clock, order) is no longer read.

FOR THE AUTO PICK FIX ROUND

- The room's computer settings are carried by carriedComputerSettings in lib/mock-draft/run-again.ts: cpuAutopick and cpuPickSpeedSeconds only.
- Each computer team's plan (mock_draft_seats.cpu_plan) is not carried. It belongs to a seat and the setup form has no field for it. A per team mode with a random default needs a decision on whether Run it again carries it. The room's cpu_weights snapshot is not carried either: a new room takes the admin's current weights.

FILES

New: lib/mock-draft/server/run-again.ts and test
Changed: lib/mock-draft/run-again.ts and test; app/mock-draft/new/page.tsx and test; app/mock-draft/[code]/results/page.tsx and test; components/mock-draft/setup/setup-form.tsx and test; docs/mock-draft/design-spec.md (section 14)

CHECKS

- npx tsc --noEmit -p .: clean (needed a larger Node heap).
- npx eslint on app/mock-draft, components/mock-draft/setup and the run-again files: clean.
- npx vitest on app/mock-draft, components/mock-draft, lib/mock-draft, app/api/mock-draft and the guard and naming tests: 2260 passed, 1 failed, 8 skipped. The failure was a wrong expectation in a new test. After fixing it, the setup, app/mock-draft and page link tests were run again: 110 passed.

UNVERIFIED

- No browser, screen reader or phone width check.
