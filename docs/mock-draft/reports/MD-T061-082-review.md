MD-T061 and MD-T082 review

Totals: high 0, medium 4, low 7.

SECURITY

S1. Medium. lib/mock-draft/public-boards.ts:116-127 (same gap in
lib/ranking-boards/load-board.ts:122-126)
- Wrong: a suspended publisher is not dropped. Only the permission and the
  ownership are checked again at read time. Suspension does not remove a role.
- Failure case: an admin suspends a staff member. Their name, badge and board
  stay in every member's picker and can still be imported, and the suspended
  member cannot withdraw it.
- Fix: leave out publishers for whom isAccountSuspended
  (lib/account-tracking/suspension.ts) is true, in listPublishedBoards and in
  the "published" branch of resolveAccess. Add a test to each.

S2. Low. lib/mock-draft/public-boards.ts:120 with lib/permissions/check.ts:83
- Wrong: when a permission is revoked the stale row stays in the table. It is
  hidden at read time, by the list and by the loader, so nothing is offered.
  But it becomes live again if the permission comes back.
- Failure case: a member loses the Staff role in January and gets it back in
  June. The January board is offered to everyone at once, with nobody choosing
  it. The member could not turn it off in between: the panel is not drawn and
  withdrawBoard refuses.
- Fix: keep the read-time check. When a role is taken from a member, or a role
  loses the permission or is deleted (lib/permissions/roles-store.ts:
  setMemberRole, updateRole, deleteRole), delete the offers of members who no
  longer hold mock_draft.publish_board. Also let withdrawBoard run on session
  and ownership alone; removing your own offer needs no permission.

S3. Low. app/my-beacon/rankings/[boardId]/mock-draft-offer-actions.ts:43 with
lib/ranking-boards/load-board.ts (name: allowed.label)
- Wrong: the label is cleaned of control and zero-width characters, but any
  words are allowed, and the loader returns the label with no publisher.
- Failure case: a member holding only the publish permission names a board "FF
  Beacon Official Rankings" or "{owner}'s Rankings". Any screen that shows the
  loaded board's name alone gives no sign of who made it.
- Fix: MD-T083 must always show publisherName beside the label, in the picker
  and after import. The project has no reserved name list, so no word filter
  is proposed for a permission the owner grants by hand.

IMPLEMENTATION

I1. Medium. app/my-beacon/rankings/[boardId]/page.tsx:273-286
- Wrong: the panel is not beside CommunityPanel. In the editor CommunityPanel
  sits above the tier controls and the player list (board-editor.tsx:650). The
  offer panel comes after the whole list.
- Failure case: on a 300 player board, a keyboard or screen reader user passes
  every row and its controls to reach the switch.
- Fix: give BoardEditor an optional ReactNode prop (for example offerPanel),
  draw it straight after CommunityPanel, and pass the panel from page.tsx. The
  read-only branch is already in the right place. This needs board-editor.tsx
  added to the fixer's files.

I2. Medium. mock-draft-offer-actions.ts:30 with mock-draft-offer-panel.tsx:40-47
- Wrong: a missing permission redirects from inside the action. The spec's
  plain-words error never shows. The panel's catch also swallows Next's
  redirect error (server-action-reducer.js rejects the promise with it).
- Failure case: the role is removed while the page is open. The member presses
  the switch and is moved to My Beacon with no reason given; the catch text
  "We could not confirm that change" may flash first, and is wrong.
- Fix: use hasPermission in caller() and return { error: "You can no longer
  offer boards in mock drafts." }. Take the user id from getUser, which has
  already run. Update the two tests that expect a redirect.

I3. Low. lib/mock-draft/public-boards.ts:102, 120
- Wrong: the comment says the list throws on a failed read, but
  hasPermissionForUser answers false when its read fails.
- Failure case: a short database fault on user_roles makes the picker say there
  are no staff boards, when they exist.
- Fix: a throwing variant of the check for lists, or correct the comment and
  the build report so MD-T083 does not treat [] as certain.

I4. Low. mock-draft-offer-panel.tsx:54
- Wrong: setLabel(result.label) replaces whatever is in the field when the
  answer arrives.
- Failure case: the member turns the switch on and starts editing the name
  while it saves. The typed text is lost.
- Fix: replace the field only if it still holds the text that was sent:
  setLabel((now) => (now === sent ? result.label : now)).

I5. Low. components/mock-draft/invite-notice.tsx:35
- Wrong: "You come straight back here after." shows even when the code has the
  wrong shape and the links are plain /login.
- Failure case: a link pasted with an extra character. After signing in the
  person lands on My Beacon, not here.
- Fix: draw that line only when the link carries next. This reveals only the
  shape of the code, which the visitor already has.

The three departures
- Save name button: accept, with fixes A1 and A2.
- Confirmations that add "Board: {name}.": accept. The name is the one the page
  loaded with, so after a rename in the editor it is the old one until reload.
- Panel below the editor: reject. See I1.

ACCESSIBILITY

A1. Medium. mock-draft-offer-panel.tsx:125-134
- Wrong: "Save name" is removed from the page as soon as the save succeeds,
  while it holds focus.
- Failure case: a screen reader user presses Save name. The button goes, focus
  falls to the page body, and they are back at the top of a long page.
- Fix: move focus to the name field after a successful save when the button had
  focus, before it is removed. Or keep the button drawn while the board is
  offered, aria-disabled when nothing changed. Add a panel test for focus after
  publish, unpublish and Save name; the panel has no test today.

A2. Low. mock-draft-offer-panel.tsx:126-133
- Wrong: spec 0.3 says a button's label becomes "Saving" while its request
  runs. This one keeps "Save name".
- Failure case: on a slow connection nothing says the press was taken.
- Fix: show "Saving" while a name save is pending.

A3. Low. mock-draft-offer-panel.tsx:113-123, 50
- Wrong: a refused name is reported only in the status line. The field is not
  marked invalid or tied to the message.
- Failure case: the member clears the name and turns the switch on. They hear
  "Give it a name people see." but the field itself, when reached, says nothing
  is wrong.
- Fix: on a name error set aria-invalid on the field and point
  aria-describedby at the status line. Clear both on the next edit.

CHECKS
- tsc: clean. eslint on the files: clean. vitest (their tests, every guard and
  naming test, app/my-beacon/rankings): 21 files, 141 tests passed.
- Live table read, read only: label check is 1 to 60 characters after trim, one
  row per board (primary key), both foreign keys cascade on delete, row security
  on, one service role policy, no grants to anon or authenticated. The share
  code check on mock_draft_rooms is the same pattern as invite-links.ts. All
  match the code.

UNVERIFIED
- No browser or screen reader check. I2's on-screen result and A1 are read from
  the code, not seen.
- The room page that will hold the invite notice does not exist yet (MD-T052),
  so its one h1 and the noindex title need a check there.
