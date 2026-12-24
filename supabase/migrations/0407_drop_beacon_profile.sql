-- Beacon Profile cleanup (BP-05). IRREVERSIBLE.
--
-- The feature left the code in BP-03 and that code is live. This removes what
-- it stored: the eleven signal tables and their rows (handles, posts,
-- reactions, reports, reserved handles), their functions, the profile columns
-- on ranking boards, three keys in the saved Sleeper settings, and the policies
-- on the signal-media bucket. The buckets signal-media and
-- signal-reaction-emojis are emptied and removed through the Storage API,
-- because storage rows may not be deleted with SQL. The guide entries are data
-- and are changed on their own.
--
-- Not touched: signal_check_* and signal_scout_* (other features),
-- user_preferences.bio and avatar_path, buckets user-avatars and order-files.
--
-- Access matrix after this migration. The public read of a published
-- profile's boards is gone, so anon reads nothing:
--   table                       anon    authenticated               service_role
--   user_ranking_boards         none    own rows (writes: active)   ALL
--   user_ranking_board_players  none    own boards (writes: active) ALL

-- 1. Policies that read public.signals from tables that stay.
drop policy if exists user_ranking_boards_select_profile_public
  on public.user_ranking_boards;
drop policy if exists user_ranking_board_players_select_profile_public
  on public.user_ranking_board_players;

-- 2. Tables, children first. No cascade: anything unexpected that depends on
-- one of these stops the migration.
drop table if exists public.signal_reports;
drop table if exists public.signal_reactions;
drop table if exists public.signal_reaction_counts;
drop table if exists public.signal_reaction_types;
drop table if exists public.signal_comments;
drop table if exists public.signal_post_images;
drop table if exists public.signal_posts;
drop table if exists public.signal_follows;
drop table if exists public.signal_handle_history;
drop table if exists public.signals;
drop table if exists public.signal_reserved_handles;

-- 3. Functions. Their triggers, checks and policies went with the tables.
drop function if exists public.signal_comments_enforce_limits();
drop function if exists public.signal_follows_sync_count();
drop function if exists public.signal_post_images_block_when_gif();
drop function if exists public.signal_posts_block_gif_when_images();
drop function if exists public.signal_posts_enforce_limits();
drop function if exists public.signal_reactions_sync_count();
drop function if exists public.signal_reports_dismiss_on_comment_delete();
drop function if exists public.signal_reports_dismiss_on_post_delete();
drop function if exists public.signal_reports_enforce_insert();
drop function if exists public.signals_guard_handle();
drop function if exists public.signals_record_handle_change();
drop function if exists public.signal_target_publicly_viewable(text, uuid);
drop function if exists public.signal_gif_valid(jsonb);
drop function if exists public.signal_links_valid(jsonb);

-- 4. Ranking board profile controls.
alter table public.user_ranking_boards
  drop constraint if exists chk_ranking_board_primary_visible,
  drop constraint if exists user_ranking_boards_profile_top_n_check;
drop index if exists public.idx_user_ranking_boards_profile;
drop index if exists public.uniq_user_ranking_boards_primary;
alter table public.user_ranking_boards
  drop column if exists profile_visible,
  drop column if exists profile_is_primary,
  drop column if exists profile_sort,
  drop column if exists profile_top_n;

-- 5. The featured and shown league choices.
update public.user_preferences
   set sleeper_league_settings = sleeper_league_settings
       - array['featured_league_id', 'shown_league_ids', 'signal_league_ids']
 where sleeper_league_settings
       ?| array['featured_league_id', 'shown_league_ids', 'signal_league_ids'];

comment on column public.user_preferences.sleeper_league_settings is
  'Sleeper-related preferences, one jsonb so per-feature columns stop accumulating. Keys: username (text, the saved Sleeper handle, normalized to lowercase by saveSleeperHandle; Sleeper resolves handles case-insensitively), sleeper_user_id (text, resolved from Sleeper at save time), sleeper_display_name (text, from Sleeper at save time), sleeper_avatar (text or null, Sleeper avatar id at save time), handle_verified_at (ISO timestamp of the last successful resolution).';

-- 6. Storage policies for the signal-media bucket.
drop policy if exists signal_media_select_own on storage.objects;
drop policy if exists signal_media_insert_own on storage.objects;
drop policy if exists signal_media_update_own on storage.objects;
drop policy if exists signal_media_delete_own on storage.objects;
