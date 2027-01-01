-- 0486: where a member keeps the available players tray on the mock draft
-- board, saved per account so it follows them across devices.
--
-- Access matrix: unchanged. user_preferences is user-owned data (select,
-- insert, update and delete own rows only, no anon access), and these two
-- columns hold nothing meant for the admin alone. No new table, no new policy.
--
-- Additive only: two columns with defaults, so every existing row reads as
-- the tray on the side at its normal width.

alter table public.user_preferences
  add column if not exists mock_draft_tray_dock text not null default 'side',
  add column if not exists mock_draft_tray_wide boolean not null default false;

alter table public.user_preferences
  drop constraint if exists user_preferences_mock_draft_tray_dock_check;

alter table public.user_preferences
  add constraint user_preferences_mock_draft_tray_dock_check
  check (mock_draft_tray_dock in ('side', 'bottom'));

comment on column public.user_preferences.mock_draft_tray_dock is
  'Where the available players tray sits on the mock draft board: side or bottom.';
comment on column public.user_preferences.mock_draft_tray_wide is
  'True when the member keeps the side tray at its wide width.';
