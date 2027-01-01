-- Database guards for the roles table of migration 0454 (mock draft plan
-- section 11). Every writer uses the service role, so row level security cannot
-- protect the shipped roles; these triggers and this constraint do.
--
--   A system role cannot be deleted, and its slug cannot change.
--   is_system cannot be changed on any role.
--   A custom role has sort_order 1 or higher, so none outranks Admin (0).
--   updated_at is kept current with public.set_updated_at() (migration 0345).
--
-- Name, description, badge, sort_order (system roles) and permissions stay
-- editable. No table, policy or grant changes.

create or replace function public.roles_protect_system()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'A system role cannot be deleted';
    end if;
    return old;
  end if;
  if new.is_system is distinct from old.is_system then
    raise exception 'The system flag on a role cannot be changed';
  end if;
  if old.is_system and new.slug is distinct from old.slug then
    raise exception 'The slug of a system role cannot be changed';
  end if;
  return new;
end;
$$;

revoke execute on function public.roles_protect_system() from public, anon, authenticated;

create trigger roles_protect_system
  before update or delete on public.roles
  for each row execute function public.roles_protect_system();

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

alter table public.roles
  add constraint roles_custom_sort_order_check
  check (is_system or sort_order >= 1);
