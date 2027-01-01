# MD-T129 review: room creation loading page

Read from the code, with the checks below. No browser pass was made and no room
was created, so the timing and screen reader points are worked out from the
code, not heard. No high findings.

## Medium

### M1. Leaving the page mid-way still pulls the person into the room
components/mock-draft/setup/setup-form.tsx, submit, lines 474 to 490.

Case: press Create the room, then Back (or a menu link) while the request is
out. The host ends the loading page, but submit keeps waiting and then calls
router.push. Up to 15 seconds later (30 with a list order to save) the person is
moved off the page they chose. If they went Forward and are filling in a second
form, its contents are lost.

Fix: keep a mounted ref in SetupForm (set true in an effect, false in its
cleanup). After onCreate answers, if it is false, do not call wantArrivalFocus
or router.push. Call router.refresh() so that a rooms list on screen shows the
new room. Add a test: unmount while onCreate is pending, resolve it, expect no
push.

### M2. A refresh, a second tab or Back and Forward can make a second room
lib/mock-draft/server/create-room.ts, lines 101 to 123, and new-room-form.tsx.

A double press on one form is blocked by sending.current. Nothing ties a second
form to the first request. The only server guard is the burst limit of 1 in 5
seconds. Case: the request is slow, the person refreshes at 6 seconds and
presses Create again. Both rooms are made. The loading page names this risk
only when no answer came, and a refresh never shows that page.

Fix, smallest: in createRoomWithProgress, put a note in sessionStorage when the
request starts and clear it on a refusal or when the lobby is reached. When
/mock-draft/new loads with a fresh note (under 2 minutes), show one line above
the form: "You may already have a new room. Check your rooms before you make
another one.", with the rooms link. That covers refresh and Back and Forward.
Two tabs need a server fix: a request id made by the form, stored on the room
with a unique index on owner and id, and a repeat answers the first room's code.
That needs a migration, so it is the lead's call.

### M3. "Try again" is offered when trying again cannot work
app/mock-draft/new/new-room-form.tsx line 70, room-creating.tsx lines 68 to 72.

Every refusal without field errors or open rooms becomes "refused", with Try
again as the main button. It can never work for:
- signed_out: "Sign in to use mock drafts.", with no sign in link.
- suspended.
- The switch turned off. The route answers as room_closed, so the page reads
  "Your room was not created. This room is closed. The room owner closed it, or
  the link is wrong." That is untrue here.
- invalid_input, whose own words say to refresh the page.
- The hourly limit of 20 rooms, whose words say to wait a few seconds.

Fix: add code to the refused arm of SetupCreateResult and to CreationFailure,
filled from made.code. Show Try again only for failed, session_unchecked and
rate_limited. For signed_out show a "Sign in" link to
/login?next=/mock-draft/new. For room_closed on this request use "Mock drafts
are switched off right now. Check back soon." Otherwise show only Back to your
choices. Test each code.

### M4. The link list test fails: fix the code, not the test
lib/mock-draft/page-links.test.ts line 85, "knows every file that links to
/tools/mock-draft". The extra file is components/mock-draft/setup/room-creating.tsx.

The link is valid, and the test that every address exists passes. This test is
an inventory of linking files, not a list of exceptions. Still, the code fix is
cleaner, because the new link repeats one that setup-form.tsx already has with
the same words (lines 590 to 597).

Exactly what is needed, with no test edit:
1. new-room-form.tsx line 64: replace failCreation(run, { kind: "unknown", ... })
   with endCreation(run), then throw as now. The form then shows "We could not
   tell if the room was created. Check your rooms before you try again.", takes
   focus and has the link. Field errors and the open rooms cap already work so.
2. Remove the "unknown" kind from room-creation.ts and from room-creating.tsx
   (heading, help, link and the line 64 condition), and the Link and Route
   imports if nothing else uses them.
3. In room-creating.test.tsx replace "offers no second try when the room may
   have been made" with a test that a lost answer ends the loading page.

If M3 adds a sign in link, it points to /login, which this test does not count.

### M5. Steps are spoken late, and a failure heading is spoken twice
components/mock-draft/setup/room-creating.tsx lines 43 to 54, with
lib/mock-draft/announce-queue.ts line 154.

The queue waits 700 ms plus 60 ms for each character. "Step 1 of 3: Creating
your room and its teams" holds the next line for about 3.4 seconds. On a warm
run the person hears step 2 after step 3 has started, or never. On a failure,
focus reads the heading and the polite line then starts with the same heading.

Fix: call announcer.drop(["notice"]) and then announcer.now(line), so that only
the current step is spoken. For a failure, make the line the message and help
text without the heading. Update the test that expects "Your room was not
created. The room was not created."

### M6. The page can flash up just before the lobby
components/mock-draft/setup/room-creation.ts lines 23 and 79.

The owner asked for it past about 1 to 2 seconds. It shows at 600 ms, with no
check of how close the end is. Case: the room is on screen as "Loading the room"
at 500 ms, the loading page covers it at 600 and the lobby replaces that at 700.
Focus moves twice in a tenth of a second, and speech is cut off twice.

Fix: set SHOW_AFTER_MS to 1000. In room-creating-host.tsx, when arrived becomes
true and the loading page is not up, call endCreation() and leave the room's own
"Loading the room" in place. useArrivalFocus then focuses the lobby heading.
Do not add a minimum time on screen: it would hold a finished bar.

## Low

### L1. A list order that did not save is shown as Done
new-room-form.tsx line 67, room-creating.tsx line 130. When /order fails,
"Saving your list order" gets Done and a filled segment. The lobby then says it
was not saved. Fix: carry orderingFailed into the state and show "Not saved" for
that step, with an unfilled segment.

### L2. "Open your room" drops the warning about the list order
room-creating.tsx line 80. The normal move adds ?order=failed and this link does
not, so after a slow opening nobody is told. Fix: with the L1 flag, add
?order=failed to the href.

### L3. The current segment looks half finished
room-creating.tsx line 115. A step is drawn half full as soon as it starts, and
aria-valuenow says 0 of 3. With reduced motion it is a still, half full bar, so
it claims progress that has not happened. Fix: keep the segment empty and mark it
as current another way, such as an accent border (border-accent) with the pulse
on the border.

### L4. Nothing is said during a long wait
One step can take 15 seconds, and the page is silent until 30 seconds after the
room was made. "This can take a few seconds" is no longer true by then. Fix:
after 10 seconds on one step, change that line to "This is taking longer than
usual. We are still working on it." and say it once, politely. Do not move the
bar.

### L5. The layout is the right place, but it also covers the results pages
app/mock-draft/layout.tsx. Something must outlive the move from /new to the
room, so hosts inside the two pages could not work. The server render, caching,
metadata and the picture route do not change, and the room page still never reads
the room on the server. The cost is that both results pages, signed out included,
now load the host, the announcer and the loading page. Fix, optional: move the
layout, new/ and [code]/page.tsx into a route group, and leave results/ outside
it. The addresses stay the same, but page-links.test.ts looks for pages by folder
and would need to understand groups, so leaving it as it is would be reasonable.

### L6. Focus is lost if the room page errors or is not found
app/error.tsx and app/not-found.tsx sit above this layout. If the room page
throws during the move, the host goes with it and focus falls to the body. The
error page is a role="alert", so it is spoken. Fix: add app/mock-draft/error.tsx,
inside the layout, that draws the same error page and focuses its h1.

### L7. Repeated copy on a failure
room-creating.tsx lines 31 and 64. The common server message is "The room was
not created. Your choices are still here. Try again." It sits under "Your room
was not created" and above "Your choices are still here." Fix: for code "failed"
show only "Something went wrong on our side." and keep the help line.

### L8. Two elements have the id main while the loading page is up
room-creating-host.tsx line 76. The hidden page keeps its own main with the same
id. The skip link finds the visible one, as it comes first, but the id is not
unique. Fix: use a main with no id only if the skip link is handled another way.
Otherwise leave it and say why in a comment.

### L9. Not from this task: the room and its teams are two separate writes
lib/mock-draft/server/create-room.ts lines 123 to 138. If the server stops
between them, or the clean-up delete fails, a room with no teams stays and counts
toward the cap. The step label says both are made together. Fix: one database
function that inserts both. This needs a migration.

## Checks

- eslint on app/mock-draft/layout.tsx, app/mock-draft/new and
  components/mock-draft/setup: clean.
- vitest on app/mock-draft, components/mock-draft/setup, page-links, and every
  file matching guard.test.ts or naming.test.ts: 217 passed, 2 failed. One is
  M4. The other is lib/projections/raw-column-guard.test.ts, which names
  lib/mock-draft/pool-loader.ts and its test, not files of this task.
- Search of components/mock-draft/setup for hex colors, rgb, gradients, rounded
  classes and characters outside ASCII: none.
- Not checked: phone width, day edition, a real screen reader, production timing.
