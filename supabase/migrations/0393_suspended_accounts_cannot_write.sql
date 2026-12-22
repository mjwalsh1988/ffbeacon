-- 0393: a suspended account cannot write straight through the API.
--
-- The app refuses a suspended account in its own server code
-- (lib/account-tracking/reader-access.ts). That cannot see a browser that calls
-- Supabase with its own session token, so these RESTRICTIVE policies are the
-- backstop. They are ANDed with the owner policies already on each table and
-- grant nothing by themselves. They take effect at once.
--
-- Access matrix for the 18 user-owned tables below and storage.objects:
--   role           select      insert, update, delete
--   anon           unchanged   unchanged (no new policy names anon)
--   authenticated  unchanged   unchanged while the account is active,
--                              refused while it is suspended
--   service_role   unchanged   unchanged (bypasses RLS)
-- An insert by a suspended account errors. An update or delete matches no rows.
-- Orders tables are not touched, and account_signup_records stays service role
-- only: a customer learns nothing but their own yes or no from the function.

create or replace function public.account_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select not exists (
    select 1
    from public.account_signup_records
    where user_id = (select auth.uid())
      and suspended_at is not null
  );
$function$;

-- Supabase keeps a named grant unless each role is revoked by name.
revoke execute on function public.account_is_active() from public, anon, authenticated;
grant execute on function public.account_is_active() to authenticated, service_role;

create policy beacon_custom_formats_active_insert on public.beacon_custom_formats
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy beacon_custom_formats_active_update on public.beacon_custom_formats
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy beacon_custom_formats_active_delete on public.beacon_custom_formats
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy ranking_builder_runs_active_insert on public.ranking_builder_runs
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy ranking_builder_runs_active_update on public.ranking_builder_runs
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy ranking_builder_runs_active_delete on public.ranking_builder_runs
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_comments_active_insert on public.signal_comments
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_comments_active_update on public.signal_comments
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_comments_active_delete on public.signal_comments
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_follows_active_insert on public.signal_follows
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_follows_active_update on public.signal_follows
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_follows_active_delete on public.signal_follows
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_post_images_active_insert on public.signal_post_images
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_post_images_active_update on public.signal_post_images
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_post_images_active_delete on public.signal_post_images
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_posts_active_insert on public.signal_posts
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_posts_active_update on public.signal_posts
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_posts_active_delete on public.signal_posts
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_reactions_active_insert on public.signal_reactions
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_reactions_active_update on public.signal_reactions
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_reactions_active_delete on public.signal_reactions
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signal_reports_active_insert on public.signal_reports
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signal_reports_active_update on public.signal_reports
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signal_reports_active_delete on public.signal_reports
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy signals_active_insert on public.signals
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy signals_active_update on public.signals
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy signals_active_delete on public.signals
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy trade_suggestion_declines_active_insert on public.trade_suggestion_declines
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy trade_suggestion_declines_active_update on public.trade_suggestion_declines
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy trade_suggestion_declines_active_delete on public.trade_suggestion_declines
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy trade_suggestion_saves_active_insert on public.trade_suggestion_saves
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy trade_suggestion_saves_active_update on public.trade_suggestion_saves
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy trade_suggestion_saves_active_delete on public.trade_suggestion_saves
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_bookmarks_active_insert on public.user_bookmarks
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_bookmarks_active_update on public.user_bookmarks
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_bookmarks_active_delete on public.user_bookmarks
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_draft_tracker_picks_active_insert on public.user_draft_tracker_picks
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_draft_tracker_picks_active_update on public.user_draft_tracker_picks
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_draft_tracker_picks_active_delete on public.user_draft_tracker_picks
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_draft_trackers_active_insert on public.user_draft_trackers
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_draft_trackers_active_update on public.user_draft_trackers
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_draft_trackers_active_delete on public.user_draft_trackers
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_preferences_active_insert on public.user_preferences
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_preferences_active_update on public.user_preferences
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_preferences_active_delete on public.user_preferences
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_ranking_board_players_active_insert on public.user_ranking_board_players
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_ranking_board_players_active_update on public.user_ranking_board_players
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_ranking_board_players_active_delete on public.user_ranking_board_players
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy user_ranking_boards_active_insert on public.user_ranking_boards
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy user_ranking_boards_active_update on public.user_ranking_boards
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy user_ranking_boards_active_delete on public.user_ranking_boards
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy votes_active_insert on public.votes
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy votes_active_update on public.votes
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy votes_active_delete on public.votes
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

create policy objects_active_insert on storage.objects
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy objects_active_update on storage.objects
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy objects_active_delete on storage.objects
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));
