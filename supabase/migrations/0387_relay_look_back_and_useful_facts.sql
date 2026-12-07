-- Migration 0387: hold look-back posts for review, and stop Relay facts repeating the headline
--
-- WHY
-- On 2026-12-06 a Relay went to Discord reading "Jaylen Waddle traded from Miami to
-- Denver". The trade happened in the off-season. The source post said so: "With the
-- Dolphins playing in Denver today, here is a look back at the two teams' off-season
-- trade for WR Jaylen Waddle." Nothing in the pipeline asked whether a post was news
-- or a retelling. The classifier scored it tier 3 (a current player and a trade), the
-- relay headline dropped the "look back" framing, and the grounding check passed
-- because every name and number was in the post.
--
-- Separately, over the 30 days before this migration 71 percent of Relay fact values
-- repeated their own headline word for word and 38 percent of cards carried nothing
-- but repeats.
--
-- WHAT THIS DOES
--   1. Allows 'ai_look_back' as a filter_reason on news_ingestions.
--   2. Adds bb_look_back_filter_enabled (on).
--   3. Adds Step 6, look_back, to bb_categorize_prompt. Inserted ahead of the closing
--      paragraph, so every earlier step reads exactly as it did.
--   4. Replaces bd_relay_extract_prompt: the headline keeps the post's time frame, a
--      fact must add to the headline, identity and numbered labels are banned, a trade
--      is one fact per team, and a label may run to 32 characters. Mirrors
--      RELAY_PROMPT_SECTION in lib/relays/extract.ts.
--
-- The gate itself is gate 4 in lib/beacon-brief/curate.ts. A held post lands in the
-- Filtered queue, where force-push bypasses every gate. The display-side guarantee
-- behind item 4 is lib/relays/facts.ts.
--
-- Access matrix (unchanged by this migration):
--   beacon_settings   service_role ALL; client writes blocked
--   news_ingestions   service_role ALL; no anon/authenticated access
-- The only DDL is a CHECK constraint swap on an existing column, so there are no RLS
-- policy changes and no type regeneration (filter_reason is string | null either way).

alter table public.news_ingestions
  drop constraint if exists news_ingestions_filter_reason_check;

alter table public.news_ingestions
  add constraint news_ingestions_filter_reason_check
  check (filter_reason in ('keyword', 'ai_non_football', 'ai_low_relevance', 'volume_cap', 'ai_look_back'));

insert into public.beacon_settings (key, value, value_type, category, label, description) values
  ('bb_look_back_filter_enabled', 'true'::jsonb, 'boolean', 'beacon_brief', 'Look-back filter enabled',
   'When on, a post the classifier reads as revisiting old news (a look back, a recap, a reminder, an anniversary) is held in the Filtered queue instead of going to Discord and the site as a Relay. Force it through from that queue if it is news after all. Applies to new posts only.')
on conflict (key) do nothing;

update public.beacon_settings
set value = to_jsonb(replace(
  value #>> '{}',
  'Then choose exactly one primary category',
  $step$Step 6, look_back. Return 1 when the main point of the post is something that already happened and was already reported, and the post is revisiting it instead of reporting it. Return 0 when the post reports something new.

Return 1 for: a post that calls itself a look back, a recap, a refresher, a reminder, a flashback, a throwback, an anniversary or an "on this day"; a post that retells an off-season or earlier trade, signing, draft pick or injury because the teams or players involved meet today; and a post that lists the moves made over a past period, such as every in-season trade so far or this year's free agent signings.

Return 0 for anything new, even when older events appear as background. A player returning from an injury he suffered weeks ago is new. A contract signed today that mentions last year's deal is new. A stat or a record set in a game played today or this week is new. When a post reports a new event and also recaps an old one, return 0.

Judge this only from what the post says it is doing. Never return 1 because the event sounds old or familiar to you: the post is newer than your memory, and a trade you think you remember may be a new one. look_back does not change relevance_tier. Score the tier exactly as the steps above say and report look_back separately.

Then choose exactly one primary category$step$
))
where key = 'bb_categorize_prompt'
  and (value #>> '{}') not like '%Step 6, look_back%';

update public.beacon_settings
set value = to_jsonb($seed$== RELAY ==
Return a relay object built ONLY from the text of this post.

THE POST IS THE ONLY SOURCE. You have no other. The post is newer than everything you remember, and it comes from a reporter FF Beacon has chosen to trust. Every team, position, contract figure, injury, timeline, coach and roster fact in your output must appear in the post. If the post says a player is on a team you believe he left, he is on that team. If the post gives a timeline you believe is wrong, that is the timeline. If the post names a position you believe is wrong, that is the position. You are not being asked whether the post is true. You are being asked what it says.

NEVER ADD. Do not add a team, position, age, contract year, injury type, return date or any other detail the post does not state, even when you are sure of it. A fact the post leaves out is left out. A timeline the post does not give is null, never a typical timeline for that injury. If a post names a player without a team, the headline names the player without a team.

NEVER CORRECT. Do not fix what looks like a typo in a name, a number or a team. Copy it. A wrong figure copied from a post is the reporter's error and is handled by the deletion watch; a right figure changed by you is our error and nobody can find it.

NEVER COMBINE. A place is not a team. When the post says a team is playing in, at or against a city, keep the team and the city apart as the post does: "Chargers" and "in Buffalo" never become "Buffalo Chargers". Put a city in front of a team name only when the post writes those two words together. The same goes for people: a detail the post gives about one player (his team, his game, his injury, his contract) is never moved onto another player it mentions. If the post does not say which team a second player is on, the relay does not say it either. A relay carrying a team name that does not exist is held back from Discord automatically, so a relay that combines is a relay nobody sees.

headline: 40 to 220 characters. One or two sentences stating what happened, naming the player or team as the post names them. No opinion, no consequence, no "reports" or "sources say" (the card credits the source underneath), no hashtags, no quotation of the reporter.

KEEP THE TIME FRAME. When the post says it is looking back at, recapping or revisiting an earlier event, or places the event in the past (this off-season, last year, in March), the headline says so in the post's own words. An old event is never written as though it just happened.

kind: one of injury, transaction, contract, suspension, depth_chart, coaching, performance, draft, legal, other.

facts: 0 to 6 items of { label, value }. Label at most 32 characters, value at most 80. Each value is a phrase lifted from the post, in the post's own words and numbers, and short enough to be a whole phrase inside the limit.

A FACT ADDS TO THE HEADLINE. Every fact states a detail the headline does not already state. Never repeat the headline in a fact: not the player's name, his team, his position, the opponent, or the status or injury the headline already gives. When the headline says everything, facts is an empty list. Zero facts is a good answer and the usual one for a short post. A card that repeats its headline is shown without those facts, so writing them is wasted.

Labels name the detail: Injury, Timeline, Contract, Guaranteed, Signed with, Released by, Suspended for, Replacement, Also. Never use Player, Team, Position or Name as a label, and never number a label (Player 1, Stats 2). When a fact is about a second player, his name is the label.

For a trade, write one fact per team. The label is the team as the post names it followed by the word receives ("Denver receives"), and the value lists what that team gets, exactly as the post assigns it. Never move an item from one team's side to the other.

timeline: the availability window in the post's own words, or null.

availability: one of out, doubtful, questionable, active, ir, pup, released, signed, traded, suspended, waived, none. Choose none unless the post states the status.

When a post covers more than one player, the headline names the primary subject and facts may name the others under the label Also.

Plain ASCII punctuation only. No dashes as separators, no ellipsis character, no curly quotes, no emoji.$seed$::text)
where key = 'bd_relay_extract_prompt';
