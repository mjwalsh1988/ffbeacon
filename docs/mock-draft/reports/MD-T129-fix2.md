# MD-T129 fix 2: the hourly room limit, and finding L9

## Hourly limit: fixed

- The 20 an hour limit now answers with its own code, create_limit (status 429).
  The 5 second limit keeps rate_limited and Try again.
- The person reads: "You have reached the hourly limit on new rooms. You can
  create a room again in about 13 minutes." The minutes come from their own
  limit count, read only after a refusal, under their own key. If that read
  fails: "... You can create a room again within an hour."
- No Try again button for it. A quick refusal shows the sentence on the form; a
  slow one shows it on the loading page with Back to your choices.
- The form's combined "Too many tries" sentence is gone.
- No database change. The route order is unchanged and the create route file did
  not need an edit.

Decisions: the sentence does not say "you made 20 rooms", because a try stopped
by the open room cap also counts. No clock time is shown, so no zone label. The
minutes do not count down while the sentence stays on screen.

## L9: not changed (needs a migration)

The fault: making a room is two separate saves, first the room and then its
teams. If the second one fails, the site deletes the room again. A room is left
behind only if the server stops in the instant between the two saves, or if that
delete also fails.

What the person would see: an error or no answer when they press Create, and
later a room with no teams in their rooms list. It can never start, and it uses
one of their open room places until it is closed. They should be able to close it
themselves, and the cleanup that closes idle lobbies should also take it. Neither
was tried on a room with no teams.

The database change: one new database function that saves the room and all its
teams together, so either both are saved or neither is. It only adds a function.
The site code that makes a room would then call it.

Recommendation: after launch. It is very unlikely, it harms only the person's own
rooms list, and it clears up by itself or with one close. It is worth doing the
next time a mock draft migration is being made anyway.

## Files

- lib/mock-draft/server/create-room.ts
- lib/mock-draft/server/results.ts
- lib/mock-draft/server/room-service.test.ts
- app/api/mock-draft/route-kit.ts
- app/api/mock-draft/routes.test.ts
- app/mock-draft/new/new-room-form.tsx
- app/mock-draft/new/page.test.tsx
- components/mock-draft/setup/room-creating.test.tsx

## Checks

- New tests before the change: 46 failed (server, route status, loading page).
  The added "no Try again for create_limit" screen test already passed, since an
  unknown code never had the button.
- vitest lib/mock-draft/server, app/api/mock-draft, app/mock-draft/new,
  components/mock-draft/setup, guard and naming tests: 1144 passed, 8 skipped.
- npm run typecheck: clean. eslint on the touched files: clean.

Not verified: no browser or screen reader pass, and the real limit was not hit.
