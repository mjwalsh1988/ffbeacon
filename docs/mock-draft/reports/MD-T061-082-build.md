MD-T061 and MD-T082 build report

Files created
- components/mock-draft/invite-notice.tsx (and invite-notice.test.tsx)
- lib/mock-draft/invite-links.ts (and .test.ts)
- lib/mock-draft/public-boards.ts (and .test.ts)
- lib/mock-draft/offer-label.ts
- app/my-beacon/rankings/[boardId]/mock-draft-offer-panel.tsx
- app/my-beacon/rankings/[boardId]/mock-draft-offer-actions.ts (and .test.ts)

Files changed
- app/my-beacon/rankings/[boardId]/page.tsx (draws the offer panel)

For the room page task (MD-T052)
- For a visitor with no session, render <InviteNotice code={code} /> inside
  <main id="main"> and read nothing about the room. Use INVITE_METADATA from
  lib/mock-draft/invite-links.ts for the title and noindex.

For the board picker task (MD-T083)
- listPublishedBoards() returns boardId, label, publisherName, publisherBadge,
  formatName (null when the board has none) and changedAt (ISO, the board's
  updated_at; show it through lib/datetime.ts). It throws on a failed read.
- isPublished(boardId, userId) is there; publishedLabel(boardId, userId) also
  returns the public name.

Decisions where the spec or brief was silent or differed
- Both invite buttons go to /login?next=..., which has no separate sign-up
  address. A code that is not 10 characters of 0-9 and a-z gives plain /login.
- The panel sits under the editor (page.tsx), not inside board-editor.tsx,
  which is not an assigned file.
- A "Save name" button shows when the name of an offered board is edited.
  Without it the edit would be lost.
- The spoken lines keep the spec wording and add "Board: {board name}." so the
  confirmation names the board. A rename says "Name saved."
- Unpublish needs the same permission as publish. A member who loses it stops
  appearing in listPublishedBoards, so the offer has no effect.
- Suspended accounts are refused, as on the other board actions.
- A missing permission redirects (requirePermission behavior).
- Three small files beyond the spec list: invite-links.ts, offer-label.ts and
  the actions file.

Checks
- npx tsc --noEmit -p . : clean.
- npx eslint on the files above: clean.
- npx vitest run (new tests, app/my-beacon/rankings, every guard.test and
  naming.test): 21 files, 141 tests passed.

Unverified
- No browser or screen reader check.
- Nothing run against the database. mock_draft_public_boards is already in
  lib/database.types.ts; it was not edited.
