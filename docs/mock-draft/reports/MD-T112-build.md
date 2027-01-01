MD-T112 build report: terms, privacy and the bio line

Every new line shows only while the mock draft switch is on. A switch that cannot be read counts as off. No SQL, no database writes.

New sentences

/terms, section 5 "Your content" (needs the switch only)
1. A public draft card for your mock draft team is off until you turn it on, and then anyone with the link can see the team name you chose, your grade, place, awards, steals and the players you picked. It never shows other members, and turning it off removes the public address.

/terms, section 9, "What a member can open" (needs the switch, the mock draft ranking boards switch, and readable membership settings; DATE is the paywall start date)
2. Before DATE: Mock drafts are free with an account. Until DATE, any account can use its own ranking boards, or one offered by our staff, in a mock draft. From that date this is part of Beacon Plus.
3. From DATE: Mock drafts are free with an account. Using your own ranking boards, or one offered by our staff, in a mock draft is part of Beacon Plus.
4. Both: If your membership ends during a mock draft, the rankings you already chose stay in that draft until it ends.

/privacy, section 1, new heading "Mock drafts"
5. For mock drafts we store each room and its settings, who has each team and its team name, every pick and whether a person or the computer made it, chat messages, reports of chat messages, a record of changes to the room, and when you were last in it with the choices you made there.
6. People in a room with you can see your display name, your photo, your badge, your bio and the month you joined. This includes people who are only watching. Anyone signed in who has the link can watch, unless the room is set to people with a team only. The people in a room can read its chat. A message removed from the chat is kept until the chat is deleted, so that a report can be checked.
7. A public draft card is made only if you turn it on. We store the name you choose for it with your account and team. Anyone who has the link can see that name, your grade, place, awards, steals and the players you picked, with no account. It never shows the room or other members. Turning it off removes the public address. Pictures people already saved or posted stay where they are.

/privacy, section 6 "How long we keep it" (numbers are the admin's saved settings; defaults 24, 72, 30)
8. Mock drafts: a room that made at least one pick keeps its settings, teams and picks with no end date. A room that never made a pick is removed once it has gone unused for 24 hours. A paused room that nobody returns to for 72 hours is closed, and its picks stay. Chat messages, and reports about them, are deleted about 30 days after a draft finishes or its room closes. A public draft card stays until you turn it off or your account is deleted.
9. Mock drafts when an account is deleted: we take you out of every open room, and a computer can draft for your team. A room you own passes to another person in it, or closes. Picks are kept, and your name and team name are removed from your old teams. Your chat messages lose your name. Your public draft cards are deleted.

/my-beacon/profile, under the Bio field (tied with aria-describedby)
10. People in a mock draft room with you can see your bio.

Decisions where the brief or plan was silent
- Sentence 1 sits in section 5 and needs only the mock draft switch, so it still shows if the membership settings cannot be read.
- Sentence 6 names the photo as well as the four items in the brief, because lib/mock-draft/server/member-card.ts shows it. Watchers can open member cards, so sentences 6 and 10 include them.
- Sentence 9 says "take you out of" rather than "removes your rooms": leave-rooms.ts hands over or closes a room, it does not delete it.
- The terms sentences are in lib/legal/membership-facts.ts as a new field, mockBoards.

Files
- app/terms/page.tsx
- app/privacy/page.tsx (now async)
- lib/legal/membership-facts.ts
- lib/legal/membership-facts.test.ts
- app/my-beacon/profile/page.tsx
- app/my-beacon/profile/page.test.tsx
- app/my-beacon/profile/profile-form.tsx
- app/my-beacon/profile/profile-form.test.tsx (new)

Checks
- npx tsc --noEmit -p . : clean.
- npx eslint on the files above: clean.
- npx vitest run lib/legal app/my-beacon/profile, review-code-rule, nfl-weather-host-guard, client-errors/prune, guard.test, naming.test: 18 files, 130 tests passed.

For the lead
- The mock-draft-cleanup cron is not in vercel.json (its schedule in lib/cron-runs.ts is empty). The retention sentences (8) are only true once it is scheduled. Do that before the switch goes on.
- The public draft card code and migration 0475 were not in the tree when this was written. Sentences 1, 7 and 8 follow design-spec-2.md part A; check them against the built card, including that account deletion removes the card (the spec's cascade).
- The effective dates on /terms and /privacy are unchanged (December 30, 2026). The owner or lead decides whether to move them, and whether the site's policy change notice should run, when mock drafts go on.
- Not viewed in a browser or with a screen reader.
