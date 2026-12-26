-- Two columns on guide_question_submissions. Apply before the new code is
-- deployed: the contact and question forms write "kind", and without it a
-- message cannot be saved.
--
-- answer_email_claimed_at (audit 344): the published answer to a guide question
-- is emailed once, and the accept action claims this column before it sends.
--
-- kind (audit 343 and 345): which form sent the row. The About, contact and
-- author pages carry both forms, so page_key cannot say. Publishing, the answer
-- email and the 12 month deletion are decided from it. Null means not recorded:
-- the row is not published and is never deleted automatically. Rows from every
-- other page came from the question form; the three shared pages stay null.
-- The update is safe to run again, and should be once after the deploy to label
-- rows the old code saved in between.
--
-- Access matrix (guide_question_submissions, unchanged, from 0079):
--   anon            none
--   authenticated   none
--   service_role    all

alter table public.guide_question_submissions
  add column if not exists answer_email_claimed_at timestamptz;

alter table public.guide_question_submissions
  add column if not exists kind text check (kind in ('question', 'message'));

comment on column public.guide_question_submissions.answer_email_claimed_at is
  'Set when the one answer email was claimed for sending; null if none was.';
comment on column public.guide_question_submissions.kind is
  'Which form sent the row: question or message. Null if not recorded.';

update public.guide_question_submissions
   set kind = 'question'
 where kind is null
   and page_key not in ('contact', 'about', 'author');
