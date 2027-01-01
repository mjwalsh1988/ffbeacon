# MD-T093 accessibility review

Findings only. No code, database row or room was changed.

## How this was checked

Real browser (Chrome, dev server, signed in, night edition, 1384 px wide):

- /tools/mock-draft, /mock-draft/new and /admin/mock-draft: heading order, control sizes, labels and broken aria ids, by script.
- /admin/mock-draft/reports: looked at only, with no reports in it.
- /mock-draft/new: focus after each "Next" press, by script.
- The lamp, blocked and outline buttons drawn side by side: computed colors in both editions.

Reading only:

- The room (lobby, live, paused, finished) and the results page. Opening either one joins the room, which writes to the database, so neither was opened.
- /draft-card, the On The Clock grade screens, the ad bars, every dialog and sheet, all focus and speech behavior in a room.
- Phone widths. The window would not go narrow, so nothing here was seen at phone size.
- NVDA, JAWS and VoiceOver. No screen reader was run. What they say is judged from the markup.

## Findings

### High

1. The queue's Draft button disappears when a turn ends, and can leave focus nowhere.
   - Where: components/mock-draft/draft/queue-panel.tsx, the `turn.kind === "mine"` block near line 190. Used in the side rail and in the phone queue sheet.
   - Wrong: the button is drawn only on the reader's turn. Every other list draws it always and blocks it.
   - Failure: on a phone, open Queue on your turn, move to Draft on the second player, and let the clock run out. The row stays, so useRowFocusKeeper sees no change. useFocusRescue stops because a dialog is open. Focus falls to the body behind an open dialog. In the side rail the rescue sends focus to the view heading, so the reader loses the queue.
   - It also misses owner rule item 23: off the clock there is no blocked state and no reason here. An owner picking for another team gets no button in the queue at all.
   - Fix: draw the button whenever `turn.kind` is not "watching", as the tray does:
     `<DraftButton name={name} word={turn.kind === "acting" ? "Choose" : "Draft"} allowed={canDraft(turn)} busy={draftingEntryId === row.entry.entryId} reasonId={reasonId} onBlocked={() => announcer.polite(turnText(turn))} onPress={() => onDraft(row)} rowId={id} />`
     Import `canDraft` and `turnText` from ./reason-line. The phone sheet already draws the reason line (phone-sheets.tsx line 105).

### Medium

2. Owner rule item 23: blocked Draft buttons are muted, but not enough to be obvious.
   - Where: app/globals.css line 532 and DraftButton in components/mock-draft/player-parts.tsx.
   - Today: the button keeps `ss-btn ss-btn-lamp ss-btn-sm` and gains `aria-disabled="true"`, plus `aria-describedby` pointing at the reason line. The yellow fill goes. It becomes clear, with a 2 px dashed `ink-subtle` border and bold `ink-subtle` text (165 168 160 at night, 85 91 86 by day, measured). A press speaks the reason.
   - Wrong: the text is still weight 700 at 7.8 to 1 at night and 6.0 by day, next to an outline Queue button of the same size and weight. Someone who joins off the clock never sees the yellow state to compare it with.
   - Fix: add a part class after line 541 of app/globals.css:
     `.ss-btn-waiting[aria-disabled="true"] { background-color: rgb(var(--c-wash)); border-width: 1px; border-color: rgb(var(--c-rule)); color: rgb(var(--c-ink-subtle)); font-weight: 500; }`
     In DraftButton use `ss-btn ss-btn-lamp ss-btn-sm ss-btn-waiting`. It only acts while blocked. Put it on the "Not yet" button in available-table.tsx (line 340) too.
   - Contrast of the new text, from the token figures: 6.7 to 1 at night, 5.3 by day. Still readable.

   Every pick button, and its state today:

   | Place | Off the clock | Reason exposed |
   | --- | --- | --- |
   | Available list (draft/available-table.tsx) | Drawn, blocked look above | Yes |
   | Best available card (draft/spotlight-card.tsx) | Drawn, same | Yes |
   | Player card (player-card.tsx) | Drawn, same | Yes |
   | Board tray, list and queue (board/draft-tray.tsx) | Drawn, same | Yes |
   | Side rail queue and phone queue sheet (draft/queue-panel.tsx) | Not drawn | No, see finding 1 |
   | Board cells | No pick button | Not needed |
   | Watchers | No button in the available list | The line says "Take a team to draft." |

3. In Windows high contrast a blocked button looks almost the same as a live one.
   - Where: app/globals.css line 1235.
   - Wrong: the system replaces fills and text colors, and nothing maps the blocked state. Only the dashed border is left.
   - Failure: a low vision reader in high contrast sees Draft as usable for the whole draft.
   - Fix: in that media block add
     `.ss-btn:disabled, .ss-btn[aria-disabled="true"] { color: GrayText; border-color: GrayText; }`

### Low

4. While a pick is being sent, the other Draft buttons look live and do nothing.
   - Where: components/mock-draft/draft/use-draft-step.tsx line 96, and player-card.tsx line 255.
   - Failure: press Draft on one player, then on another before the answer. Nothing happens and nothing is said.
   - Fix: where `draftingEntryId !== null`, call `announcer.polite("Still sending your pick.")` before returning. In DraftButton set `aria-disabled={allowed && !busy ? undefined : true}`, and speak the same words when it is pressed while busy.

5. Owner controls do not expose why a button is blocked.
   - Where: components/mock-draft/owner/owner-controls.tsx lines 132 and 133.
   - Wrong: `aria-describedby` points at the help text only. The reason is spoken only on a press. Rows with no help expose nothing.
   - Fix: when `reason` is set, draw `<p id={`${id}-why`} className="text-sm text-ink-muted">{reason}</p>` and use `aria-describedby={[help && id, reason && `${id}-why`].filter(Boolean).join(" ") || undefined}`.

6. Pause and Resume go silent while saving.
   - Where: components/mock-draft/room/room-header.tsx lines 90 to 93.
   - Wrong: a press while `pauseBusy` does nothing, and the button is not marked unavailable.
   - Fix: add `aria-disabled={pauseBusy ? true : undefined}`.

7. The admin switch reads as a contradiction.
   - Where: app/admin/mock-draft/mock-draft-settings-manager.tsx, the Feature section.
   - Wrong: the switch is named "Mock drafts are on". When it is off, a screen reader says "Mock drafts are on, switch, off". The same words then follow as loose text.
   - Fix: name it "Mock drafts" in both the `label` prop and the visible span.

8. A wrong room code can be read twice.
   - Where: app/tools/mock-draft/join-form.tsx, `submit`.
   - Wrong: pressing "Join room" moves focus to the box, which reads the error through `aria-describedby`, and the `role="alert"` line reads it again.
   - Fix: replace `role="alert"` with a separate sr-only alert that is filled only when `document.activeElement === input.current` before the focus call. That covers pressing Enter inside the box, where focus does not move.

9. The draft card page title carries a bare "C-".
   - Where: app/draft-card/[token]/page.tsx, `title` in generateMetadata.
   - Wrong: a title is plain text, so a screen reader may say "C" and drop the minus. It is the first thing read on the page.
   - Fix: return `title: `${card.name}'s mock draft`` for the page and keep the grade in the openGraph and twitter titles only.

## Rulings asked for

- Grades: the component is right. One span, `role="img"` with the spoken name, one text node. The name carries into cells, headings and summaries, and the child text is not read again. By the markup it is read once; NVDA may add "graphic" and VoiceOver "image". No page body prints a grade outside the component. Plain "C-" remains in copied text and share pictures, which is correct, and in the page title (finding 9).
- Autopick said twice: accept it. The line is repeated only when the dialog that held it closes within a second of it being written. Closing the dialog cuts the first reading off, so the repeat is the one heard. Removing it would risk losing a pick made for the reader.
