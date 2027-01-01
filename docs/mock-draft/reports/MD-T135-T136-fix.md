# MD-T135 and MD-T136 review fixes (2027-01-01)

Files changed: app/admin/mock-draft/rooms/rooms-table.tsx and
rooms-table.test.tsx.

- M1: the last failure also shows as plain text above the table
  (text-signal-danger, which is the flare ink token, no live role). The next
  delete clears it.
- M2: the confirm now names teams and chat reports.
- L1: after a failed delete, focus goes back to the row only if it is on the
  element the delete moved it to, on the row's own button, or on the body.

Decisions: the "already gone" failure shows its message too. The row's own
button counts as untouched because the dialog hands focus back to it.

Checks: vitest app/admin/mock-draft 44 passed; npm run typecheck clean;
eslint app/admin/mock-draft clean.

Not checked: the page in a browser or with a screen reader.
