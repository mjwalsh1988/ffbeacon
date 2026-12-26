# Server actions and writes caused by viewing a page

Phase 0 recon, 2026-12-24. Made by reading code only. Nothing was run against the app or the database.

## How to read this

- Entry format: function name and line, caller, access check, validation and limits, writes, undo.
- "getUser" means supabase.auth.getUser() on the cookie session. "Suspended" means suspendedRefusal(), which refuses a suspended account and lets guests pass.
- "Limit" means a database rate limit claim. Every claim writes a counter row, even on an action listed as read only. A claim that errors is refused.
- "Sync" means a Sleeper league sync. It rewrites shared rows: leagues, rosters, league_users, league_transactions, league_drafts, draft_selections, league_matchups, league_activity and the per-league model caches.
- requireAdmin(path) is the admin gate.
- Depth: the 29 non-admin files were read. The admin files were searched for each function, its check and its main writes, but their bodies were not all read in full. "Undo" is judged from the code and was not tried.

## Counts

59 files hold 241 actions, all with a file-level "use server" under app/. No inline server actions were found in components/ or lib/.

- Writes the caller's own private data: 44
- Writes shared or public data: 10
- Sends something to other people: 2
- Money: 15
- Admin only: 154
- Read only, apart from rate limit counters: 16 (an extra class, because none of the five fits)

## Findings to look at

- No action was found with a missing sign-in, ownership or admin check. Guest-open actions appear intentional.
- searchFreeAgent, app/my-beacon/sleeper-leagues/free-agent-actions.ts:56, has no rate limit, yet one call can sync up to 12 stale leagues (line 90) using league ids sent by the browser. The comment in lib/league-on-demand-sync.ts:77-81 says each caller holds its own per-minute limit, which is not true here. The site-wide Sleeper budget still applies.
- listImportLeagues, app/tools/trade-calculator/import-actions.ts:246, limits a typed username (line 225) but not the saved-username path.
- No app rate limit: saveSourcePreference, saveFormatPreference (both open to guests), declineSuggestion, saveSuggestion, removeSavedSuggestion, saveProfile, updateIntakeAction, and all board, draft tracker, bookmark and account actions. Bookmarks and trackers have row caps.
- removeSavedSuggestion, app/actions/trade-finder.ts:720, relies on RLS alone for ownership. Its comment says so. The policy itself was not checked here.
- revokeOtherSessions, app/my-beacon/account/actions.ts:16, has no suspension check. Low impact.
- recordPasswordSignUpAction, app/login/actions.ts:105, accepts a user id from the browser when there is no session. It is limited to accounts under 15 minutes old and fills empty fields only.
- cancelMembershipRenewalAction skips the suspension check on purpose, so a suspended member can still stop paying.

## Private: writes the caller's own data (44)

### app/actions/bookmarks.ts

Check: requireCaller 66-75 (getUser 70, suspended 72), writes filtered by user_id plus RLS. Validation: path and label normalizers, uuid pattern. No rate limit; a trigger caps rows.

- addBookmark 115. Callers: components/bookmarks/use-bookmark-target.ts, app/my-beacon/bookmarks/bookmarks-manager.tsx. Writes user_bookmarks: user_id, path, label, sort_order, updated_at. Undo: delete it.
- renameBookmark 180. Caller: use-bookmark-actions.ts. Writes label, updated_at. Undo: rename back.
- deleteBookmark 216. Callers: use-bookmark-actions.ts, use-bookmark-target.ts. Deletes the row and renumbers sort_order. Undo: add again and move into place; the row gets a new id.
- moveBookmark 255. Caller: use-bookmark-actions.ts. Writes sort_order. Undo: move back.
- setBookmarkBarEnabled 291. Caller: use-bookmark-actions.ts. Writes user_preferences.bookmarks_bar_enabled. Undo: toggle back.

### app/actions/current-league.ts

- rememberCurrentLeague 36. Callers: components/cockpit/remember-league.tsx (runs by itself when a league page opens), app/tools/faab/league-panel.tsx. Check: getUser 49, suspended 51, own roster 83. Digits-only id, 30 a minute (57). Writes user_preferences.current_sleeper_league_id, updated_at. Undo: open the previous league.

### app/actions/game-plan-choices.ts

- saveGamePlanChoice 109. Callers: components/game-plan-choices/choices-panel.tsx, pass-deal.tsx. Check: suspended 115, then choicesAccess 129 (signed in, Beacon Plus, own team). Zod 110, 30 a minute (134). Writes game_plan_choices by service role and trade_suggestion_declines through the session. Undo: add then remove one choice. Do not use reset, which clears everything. Passed deals can only be restored all at once.

### app/actions/league-list.ts

- refreshMyLeagueList 23. Caller: components/league-list-refresh.tsx. Check: getUser 27, suspended 30. No input, 4 a minute (34). Replaces one cached league list, with a Sleeper call; can fill in a missing Sleeper id. Nothing to undo.

### app/actions/preferences.ts

Guests allowed. Validation: slug pattern plus an active-row check. No rate limit.

- saveSourcePreference 13. Caller: components/source-toggle.tsx. Writes the source cookie and, if signed in, user_preferences.default_source_slug. Undo: choose the old source.
- saveFormatPreference 54. Callers: components/format-toggle.tsx, source-toggle.tsx. Writes the format cookie and user_preferences.default_format_config_id. Undo: choose the old format.

### app/actions/sleeper-handle.ts

- saveSleeperHandle 144. Caller: components/sleeper-handle/save-handle-form.tsx. Check: getUser 157, suspended 165. Username normalized 149, 6 a minute (168), Sleeper lookup. RPC save_sleeper_account writes the Sleeper identity; revalidates three /my-beacon paths. DO NOT TEST: a change to another account is allowed once per 30 days.
- clearSleeperHandle 277. Caller: account-manager.tsx. RPC clear_sleeper_account. Saving the same account again should not count as a change, but that was not confirmed in SQL. DO NOT TEST.

### app/actions/trade-finder.ts

Caller: components/trade-finder.tsx.

- declineSuggestion 649. getUser 664; a guest call does nothing. Id and key patterns. Upserts trade_suggestion_declines. No individual undo confirmed.
- saveSuggestion 690. getUser 704. Strict schema in lib/trade-finder-saves.ts. Upserts trade_suggestion_saves. Undo: remove it.
- removeSavedSuggestion 720. getUser 735, ownership by RLS. Deletes the saved row. Undo: save it again if the suggestion is still offered.

### Sign-in and password

- recordPasswordSignInAction, app/login/actions.ts:74. Caller: app/login/login-form.tsx. Account from the session 76, 10 per 10 minutes (78). Writes account_signup_records and account_login_events: hashed address, country, user agent. Not undoable.
- recordPasswordSignUpAction, app/login/actions.ts:105. Same caller and tables; see Findings. 5 per 10 minutes (118). Not undoable.
- resetPassword, app/reset-password/actions.ts:60. Caller: reset-password-form.tsx. Needs the emailed token cookie (91) or a recovery session. Password rules 65, 10 per 10 minutes (68). Changes the password, cookies and other sessions. DO NOT TEST.

### app/my-beacon/account/actions.ts

No app rate limit. Revalidates /my-beacon/account.

- revokeOtherSessions 16. Caller: sessions-list.tsx. getUser 20. Signs out other devices. Not undoable.
- changePassword 74. Caller: password-form.tsx. getUser 81, current password verified 126. DO NOT TEST.
- unlinkProviderIdentity 159. Caller: identity-manager.tsx. getUser 165, own identities only 171. Undo: link again through the provider. DO NOT TEST.

### app/my-beacon/draft-tracker/actions.ts

Check: requireSession 74-83, ownedTracker 90-99 filtered by user_id. No rate limit; a trigger caps trackers per user. Tables: user_draft_trackers, user_draft_tracker_picks.

- createTracker 114. Caller: new/draft-wizard.tsx. Undo: deleteTracker.
- recordPick 187, undoPick 226, reassignPick 250, setTrackerOrder 281, renameTracker 307, setTrackerStatus 348, clearPicks 377. Caller: [trackerId]/draft-room.tsx. clearPicks is permanent.
- deleteTracker 399. Caller: delete-tracker-button.tsx. Permanent.
- A test tracker, deleted afterward, exercises all nine and leaves no tracker behind.

### app/my-beacon/rankings/actions.ts

Check: getUser in each, verifyBoardOwner 38-56. Uuid and size checks. No rate limit. Tables: user_ranking_boards, user_ranking_board_players.

- createBoard 63. Caller: create-board-form.tsx. Undo: delete the board.
- deleteBoard 107. Caller: delete-board-button.tsx. Permanent.
- saveBoardPlayers 142. Caller: [boardId]/board-editor.tsx.
- saveBoardMeta 216. Callers: board-editor.tsx, community-panel.tsx. Writes name, tiers, labels, community_opt_out, format.
- replaceBoardFromImport 313. Caller: board-editor.tsx. Overwrites the whole board; the old order is not kept.
- PUBLIC SIDE EFFECT: a board with a format can be counted in the public community rankings by the next cron unless community_opt_out is set. Opt a test board out at once and delete it.

### app/tools/custom-rankings/actions.ts

Guests allowed through an httpOnly guest cookie. loadRunFor 368-399 works out the owner again on each call. Tables: ranking_builder_runs, user_ranking_boards, user_ranking_board_players, ranking_guest_boards. The community rankings warning above applies.

- startRunAction 109. Caller: wizard.tsx. Board owner check 150, limit 207.
- answerAction 446 (limit 469), undoAction 508 (limit 517), stopAction 555, finishAction 573, discardRunAction 597. Caller: runner.tsx. The last three have no limit.
- claimGuestBoardAction 623. Caller: ranker-app.tsx, by itself on ?claim=1. getUser 629. Copies the guest board to the account, then deletes the guest row and cookie. No limit.
- Undo: discard the run and delete the board.

### Tool league pickers

- connectSleeperLeagues, app/tools/faab/actions.ts:489. Caller: app/tools/faab/league-panel.tsx. Guests allowed, limit 552. Only write: can fill in the caller's missing Sleeper id. Nothing to undo.
- connectBreakdownLeagues, app/tools/who-should-i-start/actions.ts:227. Caller: its league-panel.tsx. Guests allowed, limits 146 and 201. Listed here as the same kind of picker; its only expected write is the same id fill.

## Shared or public (10)

- saveProfile, app/my-beacon/profile/actions.ts:23. Caller: profile-form.tsx. getUser 32, text trimmed and capped, no limit. Writes auth user_metadata.display_name and user_preferences first_name, last_name, bio. The display name, or first name and last initial, is what game leaderboards show (lib/user-identity.ts:82). No public use of bio was seen. Undo: put the old values back. For a test, change bio only.
- findPortfolioTrade, app/actions/trade-finder.ts:507. Caller: components/trade-finder.tsx. getUser 519, suspended 521, limit 543. Syncs up to 4 stale leagues.
- searchFreeAgent, app/my-beacon/sleeper-leagues/free-agent-actions.ts:56. Caller: components/free-agent-finder-panel.tsx. getUser 64, suspended 66, id patterns, NO LIMIT. Syncs up to 12.
- syncConnectedLeague, app/tools/faab/actions.ts:678. Caller: app/tools/faab/league-panel.tsx. Guests allowed. Sync slot with a 5 second cooldown.
- runAllLeagueBids, app/tools/faab/actions.ts:815. Same caller. Guests allowed, 4 a minute (852). Syncs stale leagues (864).
- syncCalculatorLeague, app/tools/trade-calculator/league-picker-actions.ts:134. Caller: components/trade-builder/calculator-league-picker.tsx. Guests allowed, same sync slot.
- syncBreakdownLeague, app/tools/who-should-i-start/actions.ts:312. Caller: its league-panel.tsx. Guests allowed, same sync slot.
- listLeagueTrades, app/tools/trade-calculator/import-actions.ts:392. Caller: sleeper-import-panel.tsx. Signed in, limit 409, league membership check 412. Syncs (416).
- importAndAnalyze, import-actions.ts:514. Same caller and checks (limit 542, membership 545). Syncs (549), may insert signal_check_analyses (746). A public share uses real team names. No delete control seen. DO NOT TEST with saving.
- runSignalCheck, app/tools/trade-calculator/actions.ts:29. Callers: signal-check-builder.tsx, components/trade-builder/open-trade-builder.tsx. Guests allowed, limits 42 and 56. Read only unless saving, which inserts signal_check_analyses (lib/signal-check/run-manual.ts:122); makePublic opens /tools/trade-calculator/v/[shareId]. No delete control seen. DO NOT TEST with saving.

A sync cannot be undone, but it only replaces stored rows with current Sleeper data, as opening the league would.

## Sends to other people (2)

- requestPasswordResetAction, app/login/password-reset-actions.ts:31. Caller: login-form.tsx. No sign-in, by design. Email pattern, 3 per 15 minutes (46). Emails a reset link to the typed address if it has an account.
- updateEmail, app/my-beacon/account/actions.ts:37. Caller: email-form.tsx. getUser 41, no app limit. Sends confirmation to the old and new addresses. DO NOT TEST.

## Money (15)

DO NOT TEST any of these on production. Not fully undoable: order rows, events and sent emails remain.

### app/actions/commerce.ts

ownedOrder 377-390 checks uuid, getUser 383, suspended 385 and the order's user_id 388. Prices are worked out again on the server.

- createOrderAction 103. Caller: components/commerce/checkout-parts.tsx. Zod 104, getUser 116, suspended 125, limits 175 and 216. Writes the order, events, coupon use and saved Game Plan view; opens a Stripe Checkout session. Manual payment emails the customer and the owner. A free coupon marks the order paid.
- previewCouponAction 323. Caller: coupon-field.tsx. getUser 336, limit 345. Read only.
- startStripeCheckoutAction 565. Caller: pay-panel.tsx. ownedOrder, limit 585. Updates the order, opens a Stripe session.
- switchPaymentMethodAction 646. Caller: pay-panel.tsx. ownedOrder. Updates the order (690-711), closes the Stripe session, emails the customer.
- cancelOwnOrderAction 741. Caller: cancel-order-button.tsx. ownedOrder. Cancels the order; may expire the Stripe session.
- reportManualPaymentAction 799. Caller: pay-panel.tsx. ownedOrder, limit 816. Writes customer_reported_paid_at and external_payment_reference; notifies the owner.
- updateIntakeAction 851. Caller: intake-update-form.tsx. Zod 852, ownedOrder, no limit. Writes orders.intake; notifies the owner. Only queued complimentary orders.

### app/actions/membership.ts

Caller: components/membership/checkout-form.tsx.

- createMembershipOrderAction 105. Zod 108, getUser 115, suspended 117, sales switch or admin 134, limits 136 and 158. Writes order and events, opens Stripe Checkout, sends emails. The free path grants membership.
- previewMembershipQuoteAction 353. Zod, getUser 369, limits 385 and 397. Read only.

### app/actions/membership-manage.ts

Check: signedIn 132, ownSubscription by user_id 147-156, claimSlot 124. Changes call Stripe, update membership_subscriptions, insert membership_events and email the member.

- cancelMembershipRenewalAction 293. Caller: member-confirm-button.tsx. Usually reversed by resuming; the emails stay sent.
- resumeMembershipRenewalAction 387. Caller: member-resume-button.tsx.
- changeMembershipPlanAction 427 and keepMembershipPlanAction 478. Caller: member-confirm-button.tsx. The second reverses the first.
- updateMembershipCardAction 552. Caller: member-card-button.tsx. Opens a Stripe portal session.
- applyMembershipCardAction 577. Caller: member-card-return.tsx, by itself on ?card=updated. Moves the subscription to the new card.

## Read only (16)

- listBookmarks, app/actions/bookmarks.ts:96. Signed in.
- findLeagueTrade 283 (signed in 319, limit 336) and listSavedSuggestions 748 (signed in), app/actions/trade-finder.ts.
- evaluateProposedTrade, app/actions/trade-impact.ts:84. Caller: components/trade-ideas/suggestion-evaluation.tsx. Zod 86, signed in 94, limits 115 and 145.
- loadWaiverFreeAgents 175, priceWaiverBid 204, findAlsoFreeLeagues 265, app/actions/waivers.ts. Caller: components/faab/waivers-panel.tsx. admitReader 71-90: signed in, not suspended, 30 a minute; own roster worked out on the server.
- fetchPlayerOutlook 129 and fetchMarketCell 194 (caller manual-result.tsx), fetchLeagueFreeAgents 294 and runLeagueBid 720 (callers league-panel.tsx, app/actions/waivers.ts), app/tools/faab/actions.ts. Guests allowed, limits 146, 230, 322, 755.
- analyzeDraftTrade, app/tools/on-the-clock/actions.ts:140. Caller: trade-analyzer.tsx. Signed in 158, limit 167.
- listImportLeagues, app/tools/trade-calculator/import-actions.ts:246. Signed in; see Findings.
- runLeagueSignalCheck, app/tools/trade-calculator/league-actions.ts:168. Caller: components/trade-builder/league-check-builder.tsx. Guests allowed, zod 171, limits 180, 181, 196.
- findCalculatorLeagues, app/tools/trade-calculator/league-picker-actions.ts:53. Guests allowed, limit 69.
- requestUpgradeWhatIf, app/leagues/[league_id]/positional-war/actions.ts:66. Caller: components/league-war/upgrade-panel.tsx. Zod 68, signed in 77, own roster 120-133, limits 93 and 148.

## Admin only (154)

Every action reaches requireAdmin, directly or through a wrapper. Format is function line/check line. Callers are the matching app/admin/<area>/ or components/admin/ managers. DO NOT TEST LIVE: most change public data, settings or customer records, and there is no staging copy. No app rate limit was looked for here.

- app/admin/beacon-brief/actions.ts (22). News sources, categories, articles, moderation: createSource 36/41, updateSource 55/60, toggleSource 81/85, deleteSource 96/97, createCategory 107/113, updateCategory 129/136, toggleCategory 155/159, deleteCategory 170/171, updateArticleContent 181/191, updateArticleAssignments 214/221, deleteArticle 281/285 (may delete the Discord message), approveModeration 462/463, rejectModeration 474/475, resolveMatch 487/491, dismissMatch 503/506, retryModerationTask 518/521, skipModerationTask 533/536, forcePushFiltered 556/559 (queues a real publish, with AI and Discord), deleteFilteredPost 578/581. Reads: searchPlayers 365/366, getArticleDetail 390/393, getBeaconBriefLogPayload 444/447.
- app/admin/beacon/actions.ts (10). Values and sources: updateBeaconSetting 28/29, updateSignalWeight 56/60, toggleSource 83/84, setDefaultSource 113/114, moveSource 133/134, updateFormatDisplayName 171/175, upsertValueBand 193/199, createManualSignal 241/255, setManualSignalActive 323/324, recomputeBeacon 336/337 (rebuilds public values and rankings).
- app/admin/beacon/calibration/actions.ts (2): rebuildReferenceNow 28/29, rollbackReference 56/57.
- app/admin/beacon-ranker/actions.ts (1): saveBeaconRankerSettingsAction 22/23.
- app/admin/beam/actions.ts (6): saveBeamSettings 27/28, setLearningRequestStatus 60/65, deleteLearningRequest 95/96, addPlayerAlias 116/122, setPlayerAliasActive 182/186, deletePlayerAlias 203/204.
- app/admin/brief-desk/actions.ts (12). Public editions and relays, which can queue Discord edits: approveBriefEdition 93/97 (publishes, pings IndexNow), rejectBriefEdition 125/129, archiveBriefEdition 141/142, saveEditionText 152/156, applyBriefBackfill 174/175, saveEditionReviewTicks 194/198, hideRelay 223/224, unhideRelay 238/239, publishRelayAnyway 255/256, retractRelay 267/268, editRelay 291/292, updateBriefDeskSetting 313/314.
- app/admin/draft-value/actions.ts (1): saveDraftValueSettingsAction 25/26.
- app/admin/faab/actions.ts (3): saveFaabSettings 29/30, rebuildFaabPriors 86/87, runFaabReplay 140/141.
- app/admin/league-blueprint/actions.ts (1): saveLeagueBlueprintSettingsAction 26/27.
- app/admin/league-relay/actions.ts (8): saveRelaySettingsAction 32/33, searchLeaguesAction 71/72 (read), addCommunityLeagueAction 143/147, setCommunityLeagueActiveAction 186/190, removeCommunityLeagueAction 217/218, rewindWatermarkAction 238/242 (may repost), previewRelayAction 271/275, runRelayNowAction 295/298 (posts to Discord).
- app/admin/long-shot/actions.ts (6): saveLongShotSettingsAction 22/23, regenerateTomorrow 77/78, regenerateDate 84/85, hideUserFromBoards 93/94, unhideUser 115/116, settleNow 129/130.
- app/admin/manager-pulse/actions.ts (1): saveManagerPulseSettingsAction 22/23. cache/actions.ts (2): invalidateHandleCacheAction 28/29, invalidateModelVersionCacheAction 85/86.
- app/admin/market-signals/actions.ts (2): saveMarketSignalSettingsAction 22/23, runPartitionNowAction 40/41.
- app/admin/membership/actions.ts (7): findMemberAction 112/113 (read), grantMembershipAction 126/127, extendMembershipAction 149/150, removeMembershipAction 160/161, setMembershipRenewalAction 170/171 (Stripe), setMembershipCardBlockAction 181/182, changeMembershipPlanAction 191/192 (Stripe). settings/actions.ts (1): saveMembershipSettingsAction 30/34.
- app/admin/on-the-clock/actions.ts (2): saveOnTheClockSettings 32/33, resetOnTheClockSettings 68/71.
- app/admin/orders/actions.ts (27). Orders, events, files, products, coupons; many email the customer: setFulfillmentStatusAction 111/117, confirmManualPaymentAction 247/252, markPaymentNotFoundAction 387/392, cancelOrderAction 441/446, recordRefundAction 514/521, resolveDuplicatePaymentAction 589/590, resendReceiptAction 620/621, addInternalNoteAction 634/638, saveDeliverableSectionAction 665/666, moveDeliverableAction 678/683, deleteDeliverableAction 714/715, requestAttachmentUploadAction 735/739, retryAttachmentUploadAction 748/749, finalizeAttachmentAction 756/757, publishDeliveryAction 782/786, resendDeliveryEmailAction 870/871, resendEventEmailAction 891/892, sendOrderEmailAction 920/925, sendLatePaymentEmailAction 970/971, saveProductAction 1073/1074, createProductAction 1083/1084, saveCouponAction 1177/1150, createCouponAction 1181/1150, searchCustomersAction 1191/1192 (read), loadLeagueTeamsAction 1229/1233 (read), createComplimentaryOrderAction 1289/1292, saveCommerceSettingsAction 1385/1386.
- app/admin/orders/search-action.ts (1): findOrdersAction 16/17 (read).
- app/admin/power-pulse/actions.ts (1): savePowerPulseSettingsAction 23/24.
- app/admin/signal-check/actions.ts (6): updateSignalCheckSetting 23/24, createDraftRuleset 75/76, saveRule 117/118, deleteRule 164/165, publishRuleset 233/195, rollbackRuleset 237/195. regression-actions.ts (3): upsertRegressionCase 31/32, deleteRegressionCase 79/80, runRegression 114/115.
- app/admin/signal-guide/actions.ts (9). Public guide text: createEntry 103/107, updateEntry 137/142, setEntryPublished 196/201, moveEntry 218/223, deleteEntry 273/274, denySubmission 295/296, deleteSubmission 309/310, createEntryFromSubmission 324/329, updatePageMeta 389/393.
- app/admin/signal-scout/actions.ts (6): hideSignalScoutPlayer 37/38, unhideSignalScoutPlayer 70/71, hideSignalScoutUser 115/116, unhideSignalScoutUser 151/152, saveSignalScoutSettings 191/192, resetSignalScoutSettings 226/229.
- app/admin/site-layout/actions.ts (1): saveSiteLayoutAction 33/37 (revalidates the whole site).
- app/admin/system/actions.ts (4). Discord webhooks: createWebhook 19/23, updateWebhook 45/50, toggleWebhook 75/79, deleteWebhook 90/91.
- app/admin/system/accounts/actions.ts (2): setLeagueAccessSuspensionAction 31/32, backfillAccountRecordsAction 97/98. sleeper-actions.ts (2): findSleeperAccountsAction 22/23 (read), resetSleeperAccountAction 45/46.
- app/admin/system/league-view-alerts/actions.ts (1): saveLeagueViewAlertSettingsAction 19/20.
- app/admin/would-you-rather/actions.ts (4): saveWouldYouRatherSettingsAction 35/36, growPoolAction 63/64, retireTradeAction 89/90, postDiscordPollNowAction 126/127 (posts to Discord).

## Writes caused by viewing a page

Method: a script followed imports from every page.tsx and layout.tsx to functions that write, then the results were checked by reading the main ones. It can miss indirect calls. Pages not listed showed only session cookie refresh and in-memory caches.

### Every page

- The middleware may refresh the session cookies. Safe.
- Google Analytics and Vercel Speed Insights in production. Analytics only.
- A browser error posts to /api/client-errors, which inserts client_error_reports and can email the owner (held to one per error and page per 6 hours, ten a day). Errors met while testing will create real rows and emails.
- Signed-in readers who have not dismissed the Discord invite trigger a membership read. No database write seen.

### League pages, /leagues/[league_id] and its sub pages: more than logs

- Rate limit counters for each view (lib/league-view-gate.ts:159): 150 per member per 5 minutes; signed-out readers share site-wide limits (20 per address, 30 per league, 50 for the site). Fast signed-out crawling can lock out real guests.
- A per-account league view count on account_signup_records (lib/account-tracking/league-activity.ts), and refusal counts that can lead to an owner alert email.
- A league older than 60 minutes is synced from Sleeper, and per-league models are calculated and cached. Shared data, normal behavior.
- DELETION: if Sleeper definitely says a league does not exist, the first view marks it. A sync at least an hour later that gets the same answer, with no good sync in between, deletes the league and everything attached to it (lib/league-pulse.ts:578, lib/league-removal.ts:106-139). By design. Avoid old or dead leagues in tests.
- Opening your own league sets it as your current league in user_preferences.
- Game Plan also writes league_blueprint_cache, league_roster_age_history and game_plan_personal_results.
- Game Plan and Trade Ideas, for a Plus member with choices from last season, can copy them into a new game_plan_choices row (lib/league-blueprint/choices-store.ts:366).

### Tools

- /tools/trade-calculator with a league: may sync that league if stale (lib/trade-builder/resolve-calculator-league.ts:132) and set it as current league.
- /tools/who-should-i-start with a league: rate limit counters and current league.
- /tools/manager-pulse/[handle], signed in: a manager with no fresh report starts a capture. Writes manager_pulse_runs, manager_pulse_run_leagues and league_sync_jobs, queues league syncs and uses a lookup allowance. MORE THAN A CACHE. Use a handle that already has a report, or the owner's own.
- /tools/on-the-clock: opening a draft in the tool syncs shared draft caches (on_the_clock_draft_cache and its picks, pulse and projection caches, draft snapshots). The plain page only makes the id fill below.
- /tools/league-pulse and /tools/free-agent-finder with a username: rate limit counters.
- /tools/custom-rankings?claim=1: claims a guest board to the account.
- Home, /my-beacon/sleeper-leagues, league pages and most league tools: fill in a missing Sleeper id once on user_preferences. No effect if it is already stored.

### Games

- /games/would-you-rather: every view that builds a round updates would_you_rather_trades.served_count and last_served_at, may store the trade's grade, and tops up the shared pool when it is low. Shared bookkeeping, no vote.
- /games/long-shot, signed in: records stats for a completed day that failed to save earlier (long_shot_user_stats). CAUTION: with an unfinished attempt, loading the page moves to the next prompt by itself (long-shot-client.tsx:192), which can start its timer. A real daily attempt could be lost.
- /games/signal-scout: no write found on load. A round starts through its own API route.

### Money pages

- /my-beacon/orders/[order_id] and /my-beacon/membership: for a recent unpaid card order, asks Stripe and can mark it paid, record a mismatch or expire it, with emails and membership grants (lib/commerce/reconcile.ts:120). MORE THAN A CACHE, but no effect without such an order.
- /my-beacon/membership?card=updated: also moves the subscription to a new card. Do not open that address by hand.
- /donate/thanks?session_id=: rate limit counter and a Stripe read.

### Nothing found

- No writer was found for the article view_count column in app/, components/, lib/ or scripts/. It appears unused by this code.
- Admin pages showed no writes on view beyond in-memory caches.

## Best private actions to test live on the owner's own account

Record the starting value first and put it back.

- Bookmarks: add, rename, move, remove, and toggle the bar.
- Draft tracker: create, pick, undo, reassign, rename, delete.
- Ranking board: create, opt out of community rankings at once, edit, delete.
- Value source and format: switch, then switch back.
- Saved trade suggestion: save, then remove.
- Game Plan choice: add one, then remove it. Never reset. Needs Beacon Plus and an own team; an empty row may remain.
- Profile bio: edit, then restore. Leave the names alone.

## Not verified

- RLS policies, triggers and SQL function bodies.
- Whether clearing and saving the same Sleeper account avoids the 30-day limit.
- API route handlers beyond the ones a page load calls; those belong to the route inventory.
