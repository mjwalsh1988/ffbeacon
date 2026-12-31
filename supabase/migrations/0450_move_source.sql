-- 0450: reorder value sources in one transaction (audit 1351).
--
-- Moving a source was two separate updates from the app. A failed second one
-- left two sources on the same position. This swaps a source with its neighbor
-- and renumbers the whole list 1, 2, 3 in one call. A move past either end only
-- renumbers. The update has a WHERE clause because the API connection refuses
-- one without (see 0159).
--
-- ACCESS MATRIX
--   move_source(text, boolean)   EXECUTE service_role only; revoked from
--                                public, anon, authenticated. SECURITY DEFINER,
--                                search_path pinned to public.
--   No table or policy changes.

create or replace function public.move_source(target_slug text, move_up boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order text[];
  v_from int;
  v_to int;
begin
  -- Two moves at once take turns.
  perform 1 from public.source_registry order by slug for update;

  select array_agg(slug::text order by priority, slug)
    into v_order
    from public.source_registry;

  v_from := array_position(v_order, target_slug);
  if v_from is null then
    raise exception 'Unknown source.';
  end if;

  v_to := v_from + case when move_up then -1 else 1 end;
  if v_to between 1 and array_length(v_order, 1) then
    v_order[v_from] := v_order[v_to];
    v_order[v_to] := target_slug;
  end if;

  update public.source_registry as s
  set priority = o.position
  from unnest(v_order) with ordinality as o(slug, position)
  where s.slug = o.slug;
end;
$$;

revoke all on function public.move_source(text, boolean) from public;
revoke all on function public.move_source(text, boolean) from anon;
revoke all on function public.move_source(text, boolean) from authenticated;
grant execute on function public.move_source(text, boolean) to service_role;
