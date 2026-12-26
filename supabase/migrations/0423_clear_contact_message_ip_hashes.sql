-- The contact and question form's limit moved to rate_limit_hits (audit 245),
-- so a message row no longer stores a network hash. This clears the ones saved
-- before that. Apply it after the new code is deployed: until then the old code
-- counts these rows to limit the form.
--
-- Access matrix (guide_question_submissions, unchanged, from 0079):
--   anon            none
--   authenticated   none
--   service_role    all

update public.guide_question_submissions
   set ip_hash = null
 where ip_hash is not null;
