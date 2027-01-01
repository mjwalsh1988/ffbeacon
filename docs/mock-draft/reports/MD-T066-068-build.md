# MD-T066 and MD-T068 build

## Files created

All under components/mock-draft/:

- player-card.tsx and player-card.test.tsx (MD-T066)
- member-card.tsx and member-card.test.tsx (MD-T068)
- member-name-button.tsx and member-name-button.test.tsx (MD-T068)
- md-t066-068-card-load.tsx: shared loading, failed and "Try again" block, and
  the CardLoad type
- md-t066-068-lost-focus.ts: reports focus left on the body after a card closes

No existing file was edited. No database access.

Player names as buttons already come from PlayerNameButton (player-parts.tsx),
so MD-T066 needed no change to other files.

## Decisions where the spec was silent

- A second failure after "Try again" is spoken ("His numbers did not load." or
  "This card did not load."). The first load and first failure are silent. "Try
  again" stays in place, aria-disabled, while it loads again, so it keeps focus.
- The Draft row is also drawn while the numbers load or after they fail, since
  it needs only the pool entry. It is hidden for a watcher and a finished draft.
- The card shows the DraftConfirm step itself. It closes only when onDraft does
  not resolve false.
- "Dynasty rank" reads "Not available" when the player has no market value.
- The "of {n} projected weeks" line is left out when the count is null.
- The member card puts MemberName (name and badge) in the h2, so the badge line
  is part of the heading and the dialog name.
- "In this room" says "1 pick so far." for one pick. A missing join date reads
  "Join date not available".
- After muting (muted true) the button is replaced by "Muted in this room." and
  focus moves to the name if it was on that button.

## Checks

- npx vitest run on the three test files: 16 passed.
- npx eslint on the new files: clean.
- npx tsc --noEmit -p .: no errors in these files. Errors remain in files other
  agents are editing: board/draft-tray.test.tsx (lines 94 and 138) and
  draft/spotlight-card.tsx (line 78).

## Unverified

- Nothing viewed in a browser or with a screen reader. The fake DOM keeps focus
  on a removed element, so focus handovers are tested against a stand-in.

## For the room shell (MD-T052)

Mount both through CardHostProvider:

- playerCard(entryId, close): find the PlayerEntry in the pool and render
  PlayerCard with onClose={close}. Fetch only while it is open.
- memberCard(key, close): render MemberCard with onClose={close}.
- Both take load: CardLoad<Data> ({status: "loading"}, {status: "failed"} or
  {status: "ready", data}) and onRetry, which should set "loading" again. Key
  each card by its id so state does not carry over to another one.

PlayerCard also takes turn, drafted ({teamName, pickNo} or null, from the
picks), pickNo, draftingEntryId, askBeforeDraft, refusal, onDraft(entryId),
onDrafted, queued, canQueue, onToggleQueue, onFocusLost.

- onDrafted runs just before the card closes. Set state there and focus the h3
  "Available players" in a useEffect, or the dialog's own focus return wins.
- A pick from the card bypasses DraftView, so its focus keeper does not know it
  was the reader's own, and the shell still speaks "You drafted".
- The card does not announce queue changes. onToggleQueue must say "{Name}
  added to your queue, number {n}." or "removed from your queue."
- onFocusLost (both cards): the opener is gone, so focus the open view's h2 or
  list h3.

MD-T065 route data (PlayerCardData in player-card.tsx): slug, seasonNumber,
projectedWeeks, pastSeasons [{season, games, points, pointsPerGame, finish}]
(games 0 is "Did not play"; empty for a rookie), injury (InjuryInfo, null only
when not loaded). The pool entry supplies the rest.

MD-T067 route data (MemberCardData in member-card.tsx): name, badge, avatarUrl,
memberSince (ISO), bio, seat (null for a watcher), pickCount.

MemberCard also takes name (already on screen, heads the card while loading),
onMute (only for an owner or moderator viewing someone else; open the confirm
of spec 11.3), and muted. Set muted after the confirm has closed.

MemberNameButton: memberKey is the seat number as text or the watcher's member
key; pass null for a computer team.
