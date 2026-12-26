Reviewed: about 70 files, about 14,400 lines (estimate: 16 server action files read in full, about 55 library, component, route and migration files read in full or in part). Skipped: tests; most admin page.tsx files (searched, not read in full); lib/beacon/reference.ts lines 1-479; lib/would-you-rather/discord.ts lines 1-249; lib/would-you-rather/pool.ts lines 1-199; the inside of the FAAB priors and replay jobs; lib/membership Stripe, notify, perk code and waiting-renewal helpers; full rankings and trends jobs (searched and sampled only).

## Flow map

All of this is from reading code. Nothing was run and no data was read.

1. The gate. Every action in scope calls requireAdmin inside the action, before any read or write (lib/admin-auth.ts). Examples: app/admin/beacon/actions.ts:29, 60, 84, 114, 134, 175, 199, 255, 324, 337; app/admin/beacon/calibration/actions.ts:29, 57; app/admin/signal-scout/actions.ts:38, 71, 116, 152, 192, 229; app/admin/long-shot/actions.ts:23, 78, 85, 94, 116, 130; app/admin/would-you-rather/actions.ts:36, 64, 90, 127; app/admin/faab/actions.ts:30, 87, 141; app/admin/on-the-clock/actions.ts:33, 71; app/admin/power-pulse/actions.ts:24; app/admin/manager-pulse/actions.ts:23 and cache/actions.ts:29, 86; app/admin/site-layout/actions.ts:37; app/admin/membership/actions.ts:113, 127, 150, 161, 171, 182, 192 and settings/actions.ts:34; app/admin/system/accounts/actions.ts:32, 98 and sleeper-actions.ts:23, 46. No action in scope is missing it.
2. FF Beacon settings, weights, bands and manual values. Each box saves on its own through components/admin/setting-field.tsx into app/admin/beacon/actions.ts. Nothing public moves until the nightly job (vercel.json:41-46, 09:30 UTC) or the Recompute button (app/admin/beacon/actions.ts:336) runs lib/calculate-beacon-values.ts, then rankings, then trends.
3. Sources. On or off (actions.ts:83), site default (actions.ts:113, one database step in migration 0159 that refuses a source that is off) and order (actions.ts:133). Each clears the source memo and the home page cache.
4. Calibration. Rebuild and roll back go through one database function that refuses an incomplete version (supabase/migrations/0160_beacon_calibrated_normalization.sql:126).
5. Projections. app/admin/projections/page.tsx is read only. The switch for the FF Beacon projection engine is part of the Power Pulse settings save, which also clears the player projection cache (app/admin/power-pulse/actions.ts:43).
6. Whole-document settings: Signal Scout, Long Shot, Would You Rather, FAAB, On The Clock, Power Pulse, Manager Pulse and Beacon Ranker. The page loads the document, the form sends all of it back, a zod schema with bounds checks it, and the row is replaced. The public readers fall back to code defaults when the row is missing or unreadable, so a bad stored row does not crash a public page.
7. Long Shot puzzles. Rebuild a date, hide, unhide, settle now (app/admin/long-shot/actions.ts:41, 93, 115, 129). A rebuild is refused once anyone has played that date.
8. Would You Rather. Post now claims a row before it sends to Discord, and the database blocks a second post of the same trade (lib/would-you-rather/discord.ts:437-466). Post now has no rate limit on purpose (lib/would-you-rather/discord.ts:431-435).
9. Site layout. Strict schema, a fresh read and a version check that refuses to overwrite a newer save (app/admin/site-layout/actions.ts:33, lib/site-layout/settings.ts:131). This is the best pattern in the group.
10. Membership. Free access is granted under a per-account lock (supabase/migrations/0402_membership_hardening.sql:32). State is re-read on the server before each change, Stripe is changed before access is removed, and each step is logged (lib/membership/admin.ts). Settings are checked field by field, and moving the paywall date asks for confirmation (app/admin/membership/settings/date-change.ts:69).
11. Accounts. Suspension refuses admin accounts and also refuses when it cannot tell (lib/account-tracking/suspension.ts). The Sleeper reset runs under a lock and is logged (supabase/migrations/0404_sleeper_account_limits.sql, reset_sleeper_account).

## Manual test steps

These all write to the live database. Note the old value first and put it back.

1. Open FF Beacon settings, empty the box for the highest boost factor and press Save. Writes 0 to one row of beacon_settings. Put the old number back at once and do not press Recompute in between.
2. Open Would You Rather settings in two tabs. Change one harmless number in the first and save, then change a different one in the second and save. Reload. Writes the settings row twice; the first change should be gone.
3. Turn one manual signal off and reload the FF Beacon page. Writes one row of beacon_manual_signals. Look at whether the page still says the numbers reflect the latest settings. Turn it back on.
4. Press Recompute, then compare one player on the rankings page and on the player's own page. Writes today's FF Beacon values, rankings and trends for every player, plus a cron_runs row.
5. Rebuild tomorrow's Long Shot puzzle. Deletes the unplayed puzzle and writes a new one.
6. Open Site layout in two tabs and save both. The second save should be refused. Writes the layout row once.
7. Do not test Post now, Suspend, Remove access or the membership renewal buttons on a real account. They post to Discord, lock a person out or change Stripe.

## Findings

### WF14-WF-01
- Category: Write flow
- Severity: High
- Title: Emptying a number box in FF Beacon settings saves zero, and any number is accepted
- What is wrong: If an admin clears a number box and presses Save, the site stores 0 and says it worked. There are no limits either, so a negative number, or a minimum larger than its maximum, is also accepted. Some of these numbers multiply every player's value: a highest boost factor of 0 would publish every FF Beacon player at the lowest allowed value on the next nightly run. Rankings and trends would then be built from those values.
- Location: app/admin/beacon/actions.ts:36-39, components/admin/setting-field.tsx:36, components/admin/setting-field.tsx:47, components/admin/setting-field.tsx:97-111, lib/beacon/engine.ts:182-185, lib/beacon/settings.ts (num helper checks only that the value is a number), lib/calculate-beacon-values.ts:718-734 (written with no check on the result), lib/calculate-beacon-values.ts:766-776 (pick multiplier of 0 makes every FF Beacon pick 0)
- Evidence: "const n = Number(raw); if (!Number.isFinite(n)) return fail(...)". In JavaScript, Number("") is 0, so an empty box passes. The factor is then used as clamp(rawFactor, factorMin, factorMax), then base * factor. The other settings pages in this group have schema bounds; this one does not.
- How checked: code trace only
- Proposed fix: In updateBeaconSetting refuse an empty string, add a small table of allowed ranges per setting key, and check that the minimum factor is not above the maximum. Also stop the recompute before writing if most values land on the floor.
- What the fix could break: A setting left out of the range table, or a range drawn too tightly, would refuse a value the owner wants. Keys without a range should still accept any number that is not blank.
- Needs database change: no
- Effort: small
- Confidence: high, the path from the box to the stored 0 and the clamp was read end to end; the live setting values were not read

### WF14-WF-02
- Category: Write flow
- Severity: Medium
- Title: A blank or tiny value band for quarterbacks would flatten every offensive player's value
- What is wrong: The value band editor checks only that the top is not lower than the bottom. A blank top box becomes 0, and with a bottom of 0 that passes. The quarterback band is used to scale the whole offensive player pool, so that one save would take quarterbacks, running backs, receivers and tight ends to zero on the next run. The server also accepts any position name and any size of number.
- Location: app/admin/beacon/actions.ts:193-227, app/admin/beacon/actions.ts:200, components/admin/value-bands-editor.tsx:80, components/admin/value-bands-editor.tsx:108, lib/calculate-beacon-values.ts:490
- Evidence: "if (fields.ceiling < fields.floor) return fail(...)" is the only check. The database rule is the same one (ceiling >= floor), so it does not help.
- How checked: code trace only
- Proposed fix: Validate with zod on the server: a known position, whole numbers from 0 to the site's top value, and a top strictly above the bottom. Refuse a blank box in the editor.
- What the fix could break: Little. A band the owner set on purpose with top equal to bottom would be refused.
- Needs database change: no
- Effort: small
- Confidence: high, the check, the editor and the use of the band were all read

### WF14-WF-03
- Category: Write flow
- Severity: Medium
- Title: Saving a settings page can quietly replace real settings with defaults or an older copy
- What is wrong: Eight settings pages save the whole set of settings at once. If the read fails when the page opens, the form fills with built-in defaults and shows no warning, so the next Save replaces everything the owner had set, including Would You Rather's Discord channels. The copy shown can also be up to a minute old, and two open tabs overwrite each other with no message. The site layout page was already built to refuse exactly this.
- Location: lib/signal-scout/settings.ts:196-212, lib/long-shot/settings.ts:204-217, lib/would-you-rather/settings.ts:179-194, lib/faab/settings.ts:545-561, lib/on-the-clock/settings.ts:743-749, lib/manager-pulse/settings.ts:35-50, lib/power-pulse/settings.ts:32-49, lib/ranking-boards/settings.ts:28-40. Pages that use them: app/admin/signal-scout/settings/page.tsx:17, app/admin/long-shot/page.tsx:47, app/admin/would-you-rather/page.tsx:39, app/admin/faab/page.tsx:58, app/admin/on-the-clock/page.tsx:15, app/admin/manager-pulse/page.tsx:15, app/admin/power-pulse/page.tsx:14, app/admin/beacon-ranker/page.tsx:14. Good pattern: lib/site-layout/settings.ts:50-59 and 131-149. app/admin/membership/settings/page.tsx:22-32 reads fresh but also has no two-tab check.
- Evidence: lib/ranking-boards/settings.ts: "if (error || !data?.settings) return DEFAULT_RANKING_BUILDER_SETTINGS;" inside a 60 second memo. The saves are plain upserts with no condition on the last save time.
- How checked: code trace only
- Proposed fix: Give admin pages a strict loader that skips the memo and reports a failed read, and show an error in place of the form. Send the loaded updated_at with the save and refuse when the row has changed since.
- What the fix could break: The public loaders must keep falling back to defaults, so the strict loader has to be separate. A missing row on a fresh database must still count as "defaults", not as a failure.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path, medium on how often it would happen because it needs a failed read or two open copies

### WF14-WF-04
- Category: Write flow
- Severity: Medium
- Title: Rebuilding a Long Shot puzzle deletes the old one before the new one exists
- What is wrong: The rebuild removes the current puzzle first and then tries to make a new one. If no question passes its limits, or something fails partway, that date has no puzzle, while the message says "Nothing was written". The check that nobody has played is also a separate step from the delete, so a game started in between on another server would be deleted with the puzzle.
- Location: app/admin/long-shot/actions.ts:51-65, lib/request-coalesce.ts:16-19 (the guard covers one server only), lib/long-shot/generate.ts:178, lib/long-shot/generate.ts:348, app/admin/long-shot/long-shot-settings-manager.tsx:265, 274 and 349 (no handling of a thrown error), supabase/migrations/0366 line 17 (attempts are deleted with the puzzle)
- Evidence: "delete().eq("id", existing.id)" at line 59 runs before generatePuzzle at line 64. Line 65 returns "No prompt passed its bounds ... Nothing was written."
- How checked: code trace only
- Proposed fix: Build the new puzzle in memory first, then replace the old one in a single database function that refuses when any attempt exists. Until then, correct the message and catch thrown errors.
- What the fix could break: Generation and saving share one function today, so splitting them touches the nightly generation too. The one-puzzle-per-date rule must hold during the swap.
- Needs database change: yes
- Effort: medium
- Confidence: high on the order of steps; the gap between check and delete is short, so losing a live attempt is unlikely

### WF14-WF-05
- Category: Write flow
- Severity: Low
- Title: After Recompute, other pages can show the old FF Beacon values for up to an hour
- What is wrong: The Recompute button rewrites values, rankings and trends but clears only the admin page. The nightly job also clears the shared player value cache. Player pages, pick prices and tools that use that cache can therefore disagree with the rankings page until their own timer runs out.
- Location: app/admin/beacon/actions.ts:336-351, app/api/cron/recalculate-derived/route.ts:141, lib/player-profile-cache.ts:114, lib/player-profile-cache.ts:126, lib/player-profile-cache.ts:138, lib/pick-pricing.ts:36
- Evidence: The nightly route calls revalidateTag(CACHE_TAGS.playerValues). recomputeBeacon ends with only revalidatePath("/admin/beacon").
- How checked: code trace only
- Proposed fix: Call revalidateTag with the same tag, or tags, that the nightly route uses at the end of recomputeBeacon.
- What the fix could break: A short burst of slower page loads while the caches refill.
- Needs database change: no
- Effort: small
- Confidence: high, both endings were read side by side

### WF14-WF-06
- Category: Write flow
- Severity: Low
- Title: The "numbers reflect the latest settings" message can be wrong
- What is wrong: The page decides whether a recompute is needed by looking at a few last-changed times. It does not notice a source being turned on or off, or a manual signal being switched off, so it says everything is up to date when it is not. Recompute can also use a copy of the settings up to a minute old when a different server handles it, and the page would still say it is current.
- Location: lib/beacon-admin.ts:12-26, lib/beacon-admin.ts:34-48, app/admin/beacon/actions.ts:93, app/admin/beacon/actions.ts:326, app/admin/beacon/actions.ts:336, lib/beacon/settings.ts:209-217
- Evidence: latestTunableChange reads only created_at for manual signals and does not read source_registry. setManualSignalActive updates is_active and no time. recomputeBeacon does not clear "settings:beacon" before it runs.
- How checked: code trace only
- Proposed fix: Add an updated_at to manual signals and to source on or off changes and include both in the comparison. Clear the settings memo at the start of recomputeBeacon.
- What the fix could break: If the source sync also updates that time, the page would ask for a recompute too often, so use a time that only the admin switch sets.
- Needs database change: yes
- Effort: small
- Confidence: high for the missed changes, medium for the one-minute-old copy because it depends on which server answers

### WF14-WF-07
- Category: Write flow
- Severity: Low
- Title: Nothing stops two FF Beacon recomputes from running at once
- What is wrong: The button starts a long job that rewrites values, then rankings, then trends. A second press from another tab, or a press while the nightly job is running, starts another copy over the same rows. If the server stops a run partway, values are new while rankings and trends stay old. The project's own notes say the trends step alone takes over two minutes.
- Location: app/admin/beacon/actions.ts:336-351, lib/cron-runs.ts:573-643, app/api/cron/recalculate-derived/route.ts:19-29, app/admin/faab/page.tsx:10 (the one page in this group that sets a longer time limit)
- Evidence: recordCronRun records a run but does not check for one already running. The FF Beacon admin pages set no maxDuration. The hosting default limit was not checked, so whether a run is cut off is unknown.
- How checked: code trace only
- Proposed fix: Refuse to start when a recent run is still marked running, and set the same time limit on the FF Beacon pages as the nightly route has.
- What the fix could break: A run that died without being marked finished would block the button, so the check needs an age limit.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing guard is certain but the effect of an overlap was not tested

### WF14-WF-08
- Category: Write flow
- Severity: Low
- Title: Reset to defaults can switch a public tool on or off if one read fails
- What is wrong: Both reset buttons promise to leave the tool's on or off switch alone. They read the current switch first but ignore a failed read. In that case On The Clock would go to its default, which is off, and Signal Scout would go to its default, which is on, even if the owner had taken it offline.
- Location: app/admin/on-the-clock/actions.ts:75-82, app/admin/signal-scout/actions.ts:232-239, lib/signal-scout/default-settings.ts:16, lib/on-the-clock/settings.ts:756-757
- Evidence: "const { data: current } = await admin..." drops the error, then validateSignalScoutSettings(current?.settings ?? {}) fills game_enabled with its default of true.
- How checked: code trace only
- Proposed fix: Read the error too, and stop with "Could not read the current settings, nothing was changed."
- What the fix could break: Nothing expected. A missing row must still be allowed to reset.
- Needs database change: no
- Effort: small
- Confidence: high, both actions were read; it needs a failed read to happen

### WF14-WF-09
- Category: Write flow
- Severity: Low
- Title: Clearing an old Manager Pulse version stops at 1,000 rows and may fail on large sets
- What is wrong: The button loads the ids of old rows and then deletes them by list. The database returns at most 1,000 rows to one read, so a larger set is only partly cleared while the page reports success. A list that long may also be too long for one request. The check that protects the live version uses a copy of the settings that falls back to defaults on a failed read, so in that case the live reports could be cleared.
- Location: app/admin/manager-pulse/cache/actions.ts:95-102, app/admin/manager-pulse/cache/actions.ts:104-131, app/admin/manager-pulse/cache/actions.ts:50-73, lib/manager-pulse/settings.ts:35-50
- Evidence: select("id").eq("model_version", version) has no paging, then delete().in("id", reportIds). The project rule asks for paging above 1,000 rows and for splitting long id lists.
- How checked: code trace only
- Proposed fix: Delete directly with .eq("model_version", version) and ask for an exact count. Read the current version with a strict read that stops on failure.
- What the fix could break: One very large delete could reach the database time limit; delete in batches if the tables grow.
- Needs database change: no
- Effort: small
- Confidence: medium, the code is clear but the current row counts were not read

### WF14-WF-10
- Category: Write flow
- Severity: Low
- Title: Several FF Beacon admin buttons report success when nothing changed or the change was half done
- What is wrong: Moving a source up or down is two separate saves. If the second fails, two sources share a position and later moves between them do nothing but still report success. Turning off a source ignores a failed check of whether it is the site default, so the default could be turned off. Changing a source, weight, format name or manual signal that no longer exists also reports success.
- Location: app/admin/beacon/actions.ts:133-167, app/admin/beacon/actions.ts:86-93, app/admin/beacon/actions.ts:56, app/admin/beacon/actions.ts:171, app/admin/beacon/actions.ts:326
- Evidence: toggleSource reads "const { data: row }" without the error and then tests row?.is_default. moveSource orders by priority only and swaps with two updates.
- How checked: code trace only
- Proposed fix: Renumber the whole order in one database function. Stop when the default check fails. Ask each update to return the changed row and report an error when there is none.
- What the fix could break: Little. Renumbering changes stored position numbers but not the order.
- Needs database change: yes
- Effort: small
- Confidence: high, each action was read in full

### WF14-WF-11
- Category: Write flow
- Severity: Low
- Title: Two active "set value" signals on one player give an unpredictable result
- What is wrong: An admin can create a second manual signal that sets a player's value while an older one is still active, with no warning. The calculation keeps whichever it reads last, but the read has no order, so the older number may win. The value could then change between runs with no edit.
- Location: lib/beacon/signals/manual.ts:38-45, lib/beacon/signals/manual.ts:141-146, lib/beacon/engine.ts:89, app/admin/beacon/actions.ts:241
- Evidence: The comment in manual.ts says the order is creation order, but the query in loadManualSignals has no order clause.
- How checked: code trace only
- Proposed fix: Order the read by created_at and then id, and warn or refuse when an active "set value" signal already covers the same player and format.
- What the fix could break: If duplicates exist today, the winning value may change once.
- Needs database change: no
- Effort: small
- Confidence: high on the missing order; whether any duplicates exist was not checked
