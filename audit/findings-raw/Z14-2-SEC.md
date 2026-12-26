Reviewed: 187 files, 16,891 lines. Skipped: no whole file. In 0239 to 0243, 0245 to 0248, 0275, 0276, 0278 and 0281 the SQL was read but full-line comments were filtered out.

Checked and found sound in the final state: every table created in this range has row level security and policies in the same file; every update policy has a WITH CHECK; every security definer function has a fixed search_path and, except where public use is intended (beam_search_players, get_player_positional_finishes, account_is_active), is revoked from anon and authenticated by name; the functions that read auth.users are service role only; every view created with SQL in this repository sets security_invoker; the saved Sleeper account cannot be written by a client (0323). This is from the migration files only. The live database was not queried, so any change made outside the migrations was not seen.

### Z14-2-SEC-01
- Category: Database
- Severity: Low
- Title: A customer can see order emails that never went out, with the mail service's error
- What is wrong: When you email a customer about an order and the send fails, a copy of the message is still saved where the customer can read it. The order page lists it under "Messages from FF Beacon" as if it had been sent, and a second try adds the same message again. The delivery error, the mail service id and your internal account id on that row can also be read by the customer directly from the database API. The matching timeline entry is deliberately hidden in this case, so the two disagree.
- Location: supabase/migrations/0347_order_messages.sql:31-33 (policy), 0347_order_messages.sql:18-21 (columns); supabase/migrations/0354_commerce_rls_initplan_and_fk_indexes.sql:40 (policy restated, same reach); app/admin/orders/actions.ts:948-956; lib/commerce/orders.ts:319 and 737-738; components/commerce/order-timeline.tsx:41
- Evidence: The policy checks only that the order belongs to the reader and never looks at status. The action inserts the row whatever the result: `status: sent.status, resend_message_id: sent.resendId, error: sent.error`. For the timeline row, lib/commerce/orders.ts:737 says "A failed send is the admin's to see" and sets `visible: result.status === "sent"`. No later migration changes the grants or adds a status test.
- How checked: code trace only
- Proposed fix: Add `status = 'sent'` to order_messages_select_own. Then use column grants as 0353 does for orders, so authenticated can select only id, order_id, direction, subject, body_text and created_at, and name those columns in the owner read in loadDetail.
- What the fix could break: The status test alone breaks nothing, because the admin page reads through the service role. The column grants would make the current `select("*")` on order_messages fail for customers until that read names its columns, so the code must go live first.
- Needs database change: yes
- Effort: small
- Confidence: high, because the policy, the insert and the page were all read

### Z14-2-SEC-02
- Category: Database
- Severity: Low
- Title: Order timeline rows hand the customer your internal account id
- What is wrong: Each timeline row records which admin account did the action. Customers may read every column of the visible rows on their own orders, so they can read the admin's internal account id, plus the mail service id and template data of each email sent. The id does not give access to anything by itself, but the project rule is that nothing meant only for the admin sits where a customer can read it.
- Location: supabase/migrations/0346_order_events.sql:28 and 42-47; supabase/migrations/0405_membership_review_fixes.sql:359 (removes writes only, leaves full read); lib/commerce/orders.ts:318 and 732-747; app/admin/orders/actions.ts:155-166
- Evidence: `actor_user_id uuid references auth.users(id)` is on a table with an owner select policy and no column grants. Visible admin events are written with `actorUserId: userId`, and sent-email events store `resendId` in data.
- How checked: code trace only
- Proposed fix: Revoke select on order_events from anon and authenticated, then grant authenticated select on id, order_id, kind, actor, visible_to_customer, title, body and created_at. Change the owner read in loadDetail to name those columns.
- What the fix could break: The customer order page would lose its timeline if the grant changed before the code stopped using `select("*")` for owners. Any other customer-session read of data or actor_user_id would also need checking. None was found.
- Needs database change: yes
- Effort: small
- Confidence: high, because no column grant for this table exists in any migration

### Z14-2-SEC-03
- Category: Database
- Severity: Low
- Title: League error notes marked admin-only can be read by anyone
- What is wrong: The leagues table can be read by every visitor, signed in or not. It also holds internal notes about why a league calculation failed, and the database's own description of two of them says "admin-only". Those notes can include raw database error text, which tells a stranger about the site's internals. No personal data or secret was found in them.
- Location: supabase/migrations/0245_leagues_manager_ledger_status.sql:27 and 44-45; supabase/migrations/0261_leagues_capture_completed.sql:22; supabase/migrations/0215_leagues_power_pulse_status.sql:28 and 45-46; public read policy at supabase/migrations/0019_leagues.sql:42; written at lib/league-manager-ledger.ts:110, 515 and 754
- Evidence: 0245 describes the column as "Never user-controlled, never rendered as HTML, admin-only." The ledger stores text such as `ledger upsert failed: ${error.message}` in it. No migration restricts which columns of leagues a visitor can select.
- How checked: code trace only
- Proposed fix: Smallest: store a short fixed reason code in these columns and send the raw error text to the server log only. Fuller: move the detail columns to a service-role-only table keyed by league id.
- What the fix could break: The settled season and week are also encoded in the detail text and read back to decide whether to recalculate, so that part must keep its format. The Power Pulse page also reads power_pulse_detail, so moving that column means changing that page. The admin league health page would show less detail with the smallest fix.
- Needs database change: no for the smallest fix, yes for moving the columns
- Effort: small
- Confidence: medium, because the exposure is certain from the policies but how often raw error text is stored was not checked in live data

### Z14-2-SEC-04
- Category: Database
- Severity: Suggestion
- Title: Some private tables still carry default table permissions that others had removed
- What is wrong: Supabase gives visitors broad default permissions on each new table, and row level security is what blocks them. Row level security does not cover the command that empties a whole table. The project removed those defaults on many tables for this reason, but not on the ones listed here. No way to use this through the public API is known, since that API has no command to empty a table, so this is a second lock and not an open door.
- Location: supabase/migrations/0225_would_you_rather.sql:75, 97, 157 and 244; 0231_would_you_rather_discord_voters.sql:72; 0234_league_relay.sql:55, 77 and 121; 0270_donation_receipts.sql:41; 0340_league_blueprint_settings.sql:22; 0341_league_blueprint_cache.sql:60; 0342_market_signals.sql:135 and 162; 0343_commerce_settings.sql:17; 0347_order_messages.sql:12; 0348_order_deliverables.sql:16
- Evidence: A search of all migrations found no revoke naming any of these tables and no change to the default privileges. 0373_faab_priors_lease_and_grants.sql:21 gives the project's own reason: "TRUNCATE is not governed by RLS at all".
- How checked: code trace only
- Proposed fix: One migration that revokes all from anon and authenticated on the service-only tables, and revokes only insert, update, delete and truncate on the ones that have a read policy for visitors or customers (would_you_rather_votes, league_roster_age_history, order_messages, order_deliverables).
- What the fix could break: Any page that reads one of these tables with a visitor's session would start getting a permission error where it now gets an empty answer. Check each table's readers first and keep select where a select policy exists.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the missing revokes are certain from the files but the live grants were not queried

### Z14-2-SEC-05
- Category: Database
- Severity: Suggestion
- Title: An old, slow view that was meant to be removed is still open to the public
- What is wrong: When the latest player market data moved to a real table, the old view was kept "for one release" and was to be dropped later. No later migration drops it. The data in it is public, so nothing private leaks, but the project measured it at over a second per read, and anyone can still call it through the public API to make the database do that work.
- Location: supabase/migrations/0272_player_market_latest_table.sql:29-31 and 50; lib/database.types.ts:10068 (still in the generated types)
- Evidence: 0272 says "It is dropped in a later migration once the sync has run at least once". A search of app, lib, scripts and supabase finds no drop and no reader outside 0272 itself. The view was created with security_invoker (0120_player_market_snapshots.sql:87), so it does not bypass row level security.
- How checked: code trace only
- Proposed fix: `drop view if exists public.player_market_latest_view;` in a new migration, then regenerate the types.
- What the fix could break: Nothing found in the code uses it. An outside script that reads it by name would stop working.
- Needs database change: yes
- Effort: small
- Confidence: high, because the view is in the generated types and no migration drops it

Outside my piece
- leagues.power_pulse_detail was added by supabase/migrations/0215_leagues_power_pulse_status.sql:28 (another piece) and has the same exposure as Z14-2-SEC-03; it is covered there.
