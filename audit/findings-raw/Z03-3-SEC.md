Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-SEC-01
- Category: Security
- Severity: Low
- Title: A member can open a leaguemate's paid Game Plan by saving that person's Sleeper username
- What is wrong: The Game Plan is meant to open only for a member's own team, and the code calls the saved Sleeper account "proof of ownership". Nothing ever proves it: the save step only checks that the Sleeper account exists and that no other FF Beacon account has saved it. A member can save a leaguemate's username, open and share that team's Game Plan, and is then told the team is theirs. The damage is small, because the plan is built from public Sleeper data, a Sleeper account can be saved on only one FF Beacon account, and after the free first save an account gets one change every 30 days.
- Location: lib/membership/own-team.ts:6-9, lib/membership/own-team.ts:73-88, lib/membership/game-plan-reader.ts:41-53. Save path for reference: app/actions/sleeper-handle.ts:176-223, supabase/migrations/0405_membership_review_fixes.sql:284-308.
- Evidence: own-team.ts:6 says "This is proof of ownership, for anything a member may do only with their own". The answer comes only from the saved sleeper_user_id (line 74 onward), and save_sleeper_account refuses only on "taken", "locked" or "confirm". No step asks the person to show they control the Sleeper account.
- How checked: code trace only
- Proposed fix: Either accept this and correct the comment to say "claimed, not proven, limited by one account per Sleeper user and one change per 30 days", or add a light proof step for members only, such as asking them to put a short code in their Sleeper display name or team name and reading it back once. The first is reasonable at the current stakes. Do not reuse loadOwnTeam for anything private until a proof step exists.
- What the fix could break: The comment change breaks nothing. A proof step adds work for every paying member and could lock out real owners who do not finish it, so existing members would need to be let through or given time.
- Needs database change: no for the comment, yes for a proof step (a place to store that the account was proven)
- Effort: small for the comment, medium for a proof step
- Confidence: high on the behavior, since the save action, the database function and the reader were all traced; medium on severity, because the owner may already accept it

### Z03-3-SEC-02
- Category: Security
- Severity: Suggestion
- Title: Refunding an upgrade can turn back on a review code an admin switched off by hand
- What is wrong: When a member's upgrade is refunded, the site gives back the earlier membership and switches its unused review codes on again. It switches on every unused code that is off for that order, without checking why it was off. If an admin had switched one off on purpose, for example over abuse, it would quietly work again. The code is still locked to the same buyer, so nobody else can use it.
- Location: lib/membership/perk-codes.ts:195-228, called from lib/membership/grants.ts:779. An admin can switch a code off through lib/commerce/coupons.ts:196.
- Evidence: switchUnusedPerkCodes selects by source_order_id and .eq("is_active", !active) only, then writes is_active: true. The upgrade already records which codes it replaced in the "codes_replaced" membership event (perk-codes.ts:184-190), but the restore does not read that list.
- How checked: code trace only
- Proposed fix: On restore, switch on only the codes named in the codes_replaced event of the upgrade order being undone.
- What the fix could break: If that event was never written, for example because the write failed after the codes were switched off, a member would not get a deserved code back. Report that case to the admin in place of failing silently.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code path is clear but it needs an admin switch-off followed by an upgrade refund, which may be rare or never have happened

Outside my piece
- app/actions/sleeper-handle.ts:243-248: because saving a Sleeper account is unproven and exclusive, a person can save someone else's account first and the real owner is refused with "already saved on another FF Beacon account" until they contact the owner.
