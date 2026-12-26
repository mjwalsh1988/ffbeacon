Reviewed: 228 files, 16940 lines. Skipped: nothing.

### Z14-1-SEC-01
- Category: Database
- Severity: High
- Title: The latest chat message of every synced league may be readable by anyone
- What is wrong: When the site syncs a league it saves everything Sleeper sends about it. According to the project's own notes, that includes the last chat message in the league and who wrote it. The leagues table can be read in full by anyone holding the site's public key, which is in every visitor's browser, so one person could collect the latest chat line from every league the site has synced. This same problem was found and fixed on the draft room table, but the leagues table was left open.
- Location: supabase/migrations/0019_leagues.sql:41-43 (public read of every row and column); lib/league-pulse.ts:638 (whole Sleeper object stored); supabase/migrations/0184_otc_league_metadata_private.sql:4-20 (the earlier fix and its reasoning)
- Evidence: The policy is "for select to anon, authenticated using (true)", and the writer sets "metadata: league as unknown as ...". 0184 says the same Sleeper object carries "last_message_text, last_message_attachment, last_author_display_name" and that a public column "turns 'know one league id, read one league' into 'read every cached league at once'". lib/sleeper.ts:328-347 returns the response body unfiltered, and no later migration revokes or narrows SELECT on leagues.
- How checked: code trace only
- Proposed fix: Remove the last_message and last_author fields from the league object before it is saved, and clear those keys from existing rows with one update. This is a small exception to the rule about keeping the full original object, so the owner should approve it. The alternative is to hide the metadata column as 0184 did, but many league pages read that column with the visitor's own access and would all have to change first.
- What the fix could break: Nothing found in the app, lib or scripts folders reads the chat fields. Hiding the whole column instead would break many league pages and share images until their reads are moved to the server key.
- Needs database change: yes
- Effort: small
- Confidence: medium, the public access and the unfiltered save are certain in code, but the presence of chat text rests on the project's own note in 0184 and stored rows were not queried

### Z14-1-SEC-02
- Category: Database
- Severity: Medium
- Title: Your silent value changes and the FF Beacon value recipe can be read by the public
- What is wrong: When you change a player's value silently, the site hides it from the trend arrows, but the size of the change is saved in a column anyone can read. The same public rows hold the working behind each FF Beacon value: which outside sources fed it and their raw values, the adjustment factors, and the AI's written reasoning. Draft pick rows also record your manual pick changes. An earlier migration reworded the public description specifically so visitors would not learn that other sources feed the value.
- Location: supabase/migrations/0046_player_value_history_formula_offset.sql:21; supabase/migrations/0012_ffbeacon_native_naming_and_metadata.sql:54 (public read policy); supabase/migrations/0023_draft_pick_values.sql:41-42; lib/calculate-beacon-values.ts:430-456, 575-582 and 823-833; supabase/migrations/0080_ffbeacon_source_description.sql:5-9
- Evidence: The engine writes "formula_offset: publishedValue - marketValue" plus metadata with "contributions" and "rationale: ai.rationale", and pick rows get "manual_signals". 0080 says the new wording avoids "disclosing that other sources feed it". beacon_manual_signals itself is service role only (0040), and no later migration limits the columns of player_value_history or draft_pick_values.
- How checked: code trace only
- Proposed fix: Follow the pattern of 0353 and 0368: remove the table-wide read permission from visitors and grant back only the columns pages need, leaving out metadata. For formula_offset, either move the few reads that use it to the server key and hide it too, or accept that it stays visible.
- What the fix could break: lib/player-profile.ts:321 and lib/breakdown/load-extras.ts:499 select formula_offset, and the player page passes the visitor's own access, so hiding that column first would break player charts. Any read that selects all columns would also fail and must be found first.
- Needs database change: yes
- Effort: medium
- Confidence: high, the public policies and the written fields are both in code, though whether any silent change is live today was not checked

### Z14-1-SEC-03
- Category: Database
- Severity: Low
- Title: A Signal Scout player can read your private note about why they were hidden
- What is wrong: When you hide someone from the Signal Scout leaderboards you must type a reason. That reason, the time, and the admin account id are saved on the player's own stats row, and players are allowed to read their whole row directly from the database. A person you hid for suspected cheating could read your note. The newer Long Shot game already blocks this, so Signal Scout is the one left behind.
- Location: supabase/migrations/0128_signal_scout_user_stats.sql:48-51 and 66-68; app/admin/signal-scout/actions.ts:127-137
- Evidence: The table has "hidden_reason text null" and "hidden_by uuid null", and the owner policy is "for select to authenticated using (auth.uid() = user_id)" with no column limits. 0274 only reworded the policy. 0368:78-83 revokes the same kind of column for long_shot_user_stats.
- How checked: code trace only
- Proposed fix: Revoke SELECT on signal_scout_user_stats from signed-in users and grant back every column except hidden_reason, hidden_at and hidden_by, as 0368 does.
- What the fix could break: Very little. The stats route (app/api/games/signal-scout/me/stats/route.ts:32-37) reads with the server key and returns only safe fields, and app/games/signal-scout/page.tsx:130-132 already names only safe columns.
- Needs database change: yes
- Effort: small
- Confidence: high, the policy, the columns and the write are all explicit

### Z14-1-SEC-04
- Category: Database
- Severity: Low
- Title: Anyone who saves a trade check can read the internal scoring rules it used
- What is wrong: The trade grading rules are kept private on purpose. But each saved trade check stores a full trace of the rules that ran, including your internal rule names and the exact amounts applied, and the person who saved it can read that row directly. Someone could save many trades and work out most of the rule set.
- Location: supabase/migrations/0101_signal_check_analyses.sql:53 and 81-84; lib/signal-check/freeze.ts:166; lib/signal-check/calibration.ts:101; lib/signal-check/trade-shape.ts:254
- Evidence: 0100_signal_check_rulesets.sql says rules "are admin/debug data and must never leak to the public". The trace saves "adminDebug: `rule=${rule.adminLabel} action=... delta=...`", and lib/signal-check/types.ts:148 calls that field "never shown publicly". The owner policy gives the saver every column.
- How checked: code trace only
- Proposed fix: Limit signed-in users to the safe columns of signal_check_analyses (id, share id, public payload, format, verdict, created date) and leave rule_trace and the raw and adjusted values to the server key.
- What the fix could break: Little is expected. The readers found select only public_payload and a few safe columns, but confirm that none of them needs a withheld column with the visitor's own access.
- Needs database change: yes
- Effort: small
- Confidence: high, the stored fields and the policy are explicit; the harm is limited to business logic

### Z14-1-SEC-05
- Category: Database
- Severity: Low
- Title: An unused, heavy database function can still be run by anyone
- What is wrong: An old function that ranks every player at a position across seasons can still be called directly by any visitor, without signing in and without a rate limit. The site stopped using it because it was expensive. Someone could call it over and over to slow the database, which has already gone down once under heavy traffic.
- Location: supabase/migrations/0124_fix_get_player_positional_finishes.sql:83; supabase/migrations/0118_player_positional_finishes.sql:75; supabase/migrations/0298_positional_finishes_idp.sql:152 (current body)
- Evidence: "grant execute on function public.get_player_positional_finishes(uuid, integer[]) to anon, authenticated". 0298 states it "keeps security invoker and its grants". With no season list it totals player_stats for every season. Searching app, lib, components and scripts found only comments about it, no caller.
- How checked: code trace only
- Proposed fix: Revoke EXECUTE from public, anon and authenticated by name and keep it for service_role, or drop the function if the comparison check is no longer wanted.
- What the fix could break: Nothing found in the app. A manual comparison run with a visitor-level key would stop working.
- Needs database change: yes
- Effort: small
- Confidence: high on access, medium on impact because the running time was not measured

### Z14-1-SEC-06
- Category: Database
- Severity: Low
- Title: League error details marked admin-only are in a table anyone can read
- What is wrong: The league health notes that explain why a calculation failed are described as for admins only. They sit on the leagues table, which anyone can read in full. When something breaks, the raw error text is stored there, so internal details about the database or code could be seen by outsiders.
- Location: supabase/migrations/0212_leagues_positional_war_status.sql:26-29 and 60-61; supabase/migrations/0215_leagues_power_pulse_status.sql:45-46; supabase/migrations/0019_leagues.sql:41-43
- Evidence: The column comment says "Server-written reason for the last verdict, truncated to 500 characters. Never user-controlled, never rendered as HTML, admin-only.", while the access notes in the same file list "anon : SELECT". 0245 adds a third column with the same pattern.
- How checked: code trace only
- Proposed fix: Move the detail text to a small service-role-only table, or store a short fixed code on leagues and keep the raw message in the server logs.
- What the fix could break: The admin league health page and any league page that selects the detail columns, such as app/leagues/[league_id]/power-pulse/page.tsx:159, would need to read the new place.
- Needs database change: yes
- Effort: medium
- Confidence: medium, access is certain but the messages stored today were not looked at

Outside my piece: none.
