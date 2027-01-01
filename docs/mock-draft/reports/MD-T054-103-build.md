# MD-T054 and MD-T103 build report

## Files created

Under components/mock-draft/ unless a path says otherwise.

- MD-T054: player-parts.tsx, card-host.tsx, use-row-focus-keeper.ts,
  lib/mock-draft/stat-words.ts, draft/draft-view.tsx, draft/spotlight-card.tsx,
  draft/available-table.tsx, draft/use-available-list.ts,
  draft/list-filters.tsx, draft/reason-line.tsx, draft/draft-confirm.tsx,
  draft/order-control.tsx, draft/queue-panel.tsx
- MD-T103: lobby/plan-select.tsx, plan-tag.tsx
- Tests: lib/mock-draft/stat-words.test.ts, player-parts.test.tsx,
  use-row-focus-keeper.test.tsx, draft/draft-view.test.tsx,
  draft/order-control.test.tsx, draft/parts.test.tsx (reason line, filters,
  spotlight, confirm), lobby/plan-select.test.tsx (also covers plan-tag)
- Test helper (new, not in section 20): draft/md-t054-fixtures.ts

No existing file was changed.

## For the room shell

All of these need a RoomAnnouncerProvider above them.

DraftView (DraftViewProps in draft/draft-view.tsx)
- entries, picks, teams, lineup, rookiePicks, board?, formatRanks?
- mySeat (null with no team), pickNo, draftingEntryId, refusal (visible line
  only, the shell speaks it), askBeforeDraft, picksAnnounced, cpuAutopick
- turn (DraftTurn in draft/reason-line.tsx): mine, waiting {onClock}, paused,
  acting {teamName, automatic}, watching, finished
- onDraft(entryId): may return a promise. Resolve false when the pick was not
  made. Focus moves to "Available players" otherwise.
- queue (entry ids), onQueueChange(next). Drafted entries are already removed
  from what it sends.
- order: OrderControlProps without mode. The list order is order.choice.
- resultsHref, headingRef (the hidden h2, for 13.5)
- Slots: banner, roster (MD-T056), chat, phoneButtons (MD-T060)

The shell still does: pick speech including "You drafted", the refusal text and
speech, the autopick notice, and drawing chat only while this view is open.

OrderControl
- mineSlot and staffSlot are functions (close) => node, so PlusOrderOffer's
  "Not now" and BoardPicker's "Back to orders" can close and return focus.
- sourceName is the source's display name. formats, roomFormat, adpAsOf,
  boardAccess, boardName, error are passed in. orderName() is exported.

Other parts
- useAvailableList(input) returns rows, shown, total, filters, search and so on
  for the tray (MD-T064). QueuePanel takes its rows for the phone sheet
  (MD-T060), which needs its own ReasonLine id and headingRef.
- DraftConfirm: entry, pickNo, giveTo?, onConfirm, onCancel. For the tray and
  the player card.
- CardHostProvider: playerCard(entryId, close), memberCard(key, close). Both
  required. useCardHost() is null with no provider.
- useRowFocusKeeper({ containerRef, ids, fallbackRef, isOwnRemoval?,
  onRowGone? }) returns { ignore(id) }.
- PlanSelect: seat, plan, saving?, onChange(seat, plan). Resolve false when not
  saved, so nothing is announced. It announces the change itself.
- PlanExplainer (exported from lobby/plan-select.tsx) goes once above the team
  list. PlanTag takes plan. PLAN_LABELS is exported from plan-tag.tsx.

## Decisions where the spec was silent

- Added copy: "That order is not available right now, so the list is in {source}
  order." (list fallback), "Last season finish" (no season known), "Stats not
  available" (no stats on a stacked line), "No order number" (read on rookie
  pick rows, which show "-").
- Watchers: the right column is named "Chat", not "Your team".
- The queue's Draft button shows only on the member's own turn, not when picking
  for another team.
- The Best available reason is left out when picking for another team.
- A confirm step closed by a pause says the paused line, not "Your time ran out".
- Order rows are named by their title and tag, with the help text as the
  description, so the name is not one long sentence.
- Draft, Queue and the stacked stats line live in player-parts.tsx.
- "Staff rankings" help uses the source's display name.

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint on the new files: clean
- npx vitest run on the 7 new test files: 38 tests, all pass

## Unverified

- Nothing was run in a browser: layout at 360 px and at zoom, both editions,
  the spotlight photo size below sm, focus after a queue reorder, and what NVDA
  or VoiceOver repeats for the row header (MD-T092 check in design spec 6.4).
- The tests use the repo's small fake DOM, so there is no real tab order.

## Waiting for the morning

- Nothing. No database access.
