-- Mock draft chat: messages, reports and mutes (mock draft plan section 13.1).
--
-- Access matrix
--   mock_draft_messages          anon: none   authenticated: none   service_role: all
--   mock_draft_message_reports   anon: none   authenticated: none   service_role: all
--   mock_draft_mutes             anon: none   authenticated: none   service_role: all
--
-- Messages are deleted 30 days after the room finishes or closes, and their
-- reports go with them. A removed message keeps its text until then, so an admin
-- can still judge a report: a reader must be given removed_at and never the text.
--
-- When an account is deleted, a trigger clears the name and badge on its messages.

create table if not exists public.mock_draft_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  is_system boolean not null default false,
  sender_id uuid references auth.users(id) on delete set null,
  sender_key uuid,
  sender_seat smallint check (sender_seat between 1 and 16),
  sender_name text
    check (char_length(sender_name) <= 80 and char_length(btrim(sender_name)) >= 1),
  badge_style text check (
    badge_style in (
      'mark_full',
      'mark_outline',
      'tag_violet',
      'tag_lamp',
      'tag_flare',
      'tag_outline'
    )
  ),
  badge_label text check (char_length(btrim(badge_label)) between 1 and 20),
  badge_role_name text check (char_length(btrim(badge_role_name)) between 1 and 40),
  body text not null
    check (char_length(body) <= 280 and char_length(btrim(body)) >= 1),
  -- The time of the insert, not of the transaction, so lines keep commit order
  -- when the room row is locked first.
  created_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  removed_by uuid references auth.users(id) on delete set null,

  constraint mock_draft_messages_badge_check
    check (num_nonnulls(badge_style, badge_label, badge_role_name) in (0, 3)),
  constraint mock_draft_messages_sender_check
    check (
      (sender_id is null) = (sender_name is null)
      and (sender_id is null) = (sender_key is null)
      and (badge_style is null or sender_id is not null)
      and not (is_system and num_nonnulls(sender_id, sender_seat) > 0)
    ),
  constraint mock_draft_messages_removed_check
    check (removed_by is null or removed_at is not null)
);

create index if not exists mock_draft_messages_room_idx
  on public.mock_draft_messages (room_id, created_at desc, id desc);
create index if not exists mock_draft_messages_sender_idx
  on public.mock_draft_messages (sender_id)
  where sender_id is not null;
create index if not exists mock_draft_messages_removed_by_idx
  on public.mock_draft_messages (removed_by)
  where removed_by is not null;

create table if not exists public.mock_draft_message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.mock_draft_messages(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  resolution text check (resolution in ('removed', 'muted', 'no_action')),

  constraint mock_draft_message_reports_once unique (message_id, reporter_id),
  constraint mock_draft_message_reports_resolved_check
    check (
      (resolved_at is null) = (resolution is null)
      and (resolved_by is null or resolved_at is not null)
    )
);

create index if not exists mock_draft_message_reports_waiting_idx
  on public.mock_draft_message_reports (created_at, id)
  where resolved_at is null;
create index if not exists mock_draft_message_reports_reporter_idx
  on public.mock_draft_message_reports (reporter_id);
create index if not exists mock_draft_message_reports_resolved_by_idx
  on public.mock_draft_message_reports (resolved_by)
  where resolved_by is not null;

create table if not exists public.mock_draft_mutes (
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  muted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (room_id, member_id)
);

create index if not exists mock_draft_mutes_member_idx
  on public.mock_draft_mutes (member_id);
create index if not exists mock_draft_mutes_muted_by_idx
  on public.mock_draft_mutes (muted_by);

alter table public.mock_draft_messages enable row level security;
create policy mock_draft_messages_service_role_all on public.mock_draft_messages
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_messages from anon, authenticated;
grant all on table public.mock_draft_messages to service_role;

alter table public.mock_draft_message_reports enable row level security;
create policy mock_draft_message_reports_service_role_all on public.mock_draft_message_reports
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_message_reports from anon, authenticated;
grant all on table public.mock_draft_message_reports to service_role;

alter table public.mock_draft_mutes enable row level security;
create policy mock_draft_mutes_service_role_all on public.mock_draft_mutes
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_mutes from anon, authenticated;
grant all on table public.mock_draft_mutes to service_role;

create or replace function public.mock_draft_messages_forget_sender()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.sender_id is not null and new.sender_id is null then
    new.sender_key := null;
    new.sender_name := null;
    new.badge_style := null;
    new.badge_label := null;
    new.badge_role_name := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.mock_draft_messages_forget_sender() from public, anon, authenticated;

create trigger mock_draft_messages_forget_sender
  before update of sender_id on public.mock_draft_messages
  for each row execute function public.mock_draft_messages_forget_sender();

comment on table public.mock_draft_messages is
  'Service role only. Mock draft chat lines and system lines. Deleted 30 days after the room finishes.';
comment on table public.mock_draft_message_reports is
  'Service role only. Members'' reports of chat messages, for the admin queue.';
comment on table public.mock_draft_mutes is
  'Service role only. Members who may not chat in a room. They can still draft.';
