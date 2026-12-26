-- Migration 0426: limits on profile pictures that do not depend on the browser
-- (audit 232 and 1047).
--
-- The upload form redraws a picture to at most 256 by 256 as WebP or PNG, but a
-- member can write to their own folder without the form. This caps what such a
-- write can put there, and stops a profile from pointing at another member's
-- picture (avatar_path is a column the member can update).
--
-- Release order: AFTER the deploy, then AFTER
-- scripts/backfill-avatar-strip.ts --apply. The form running before the deploy
-- uploads JPEG and GIF originals, which these limits refuse. Bucket limits are
-- checked on upload only, so stored files are not touched or rejected; running
-- after the script means every stored picture then meets them too.
--
-- The largest picture the redraw can produce is an uncompressed 256 by 256 PNG,
-- about 263,000 bytes, so 524288 (512 KB) leaves it room.
--
-- The check constraint fails to apply if any row breaks it. Count first:
--   select count(*) from public.user_preferences
--    where avatar_path is not null
--      and not (starts_with(avatar_path, user_id::text || '/')
--        and position('/' in substr(avatar_path, length(user_id::text) + 2)) = 0);
--
-- Access matrix (unchanged by this migration, from 0057):
--   storage.objects, bucket 'user-avatars' (private)
--     anon          : NONE
--     authenticated : SELECT/INSERT/UPDATE/DELETE only within own folder
--     service role  : all
--   public.user_preferences
--     anon          : NONE
--     authenticated : own row only
--     service role  : all

update storage.buckets
   set file_size_limit = 524288,
       allowed_mime_types = array['image/webp', 'image/png']
 where id = 'user-avatars';

alter table public.user_preferences
  drop constraint if exists user_preferences_avatar_path_own_folder;

alter table public.user_preferences
  add constraint user_preferences_avatar_path_own_folder check (
    avatar_path is null
    or (
      starts_with(avatar_path, user_id::text || '/')
      and position('/' in substr(avatar_path, length(user_id::text) + 2)) = 0
    )
  );
