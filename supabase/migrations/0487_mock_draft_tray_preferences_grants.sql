-- 0487: lets a signed-in member save the two tray columns that 0486 added.
--
-- Access matrix: unchanged. user_preferences is user-owned data and its row
-- policies (own rows only, no anon access) are untouched. Since 0133 the
-- authenticated role writes this table column by column, so a new column is
-- read-only for members until it is granted. 0486 added the columns without
-- the grant, so every save of the tray choice was refused.
--
-- Additive only: insert and update on these two columns for authenticated.
-- Nothing for anon or public.

grant insert (mock_draft_tray_dock, mock_draft_tray_wide),
      update (mock_draft_tray_dock, mock_draft_tray_wide)
  on public.user_preferences to authenticated;
