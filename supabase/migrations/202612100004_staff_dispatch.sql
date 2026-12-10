begin;

alter table public.guest_requests
  add column assigned_to uuid references auth.users(id) on delete set null,
  add column completed_at timestamptz;

grant select (assigned_to, completed_at) on public.guest_requests to authenticated;
create index guest_requests_dispatch_order
  on public.guest_requests (property_slug, created_at, id) where status <> 'Completed';

create function public.dispatch_guest_request(p_id uuid, p_action text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_staff uuid := auth.uid();
begin
  if v_staff is null or p_action is null or p_action not in ('claim', 'release', 'complete') then
    return false;
  end if;

  update public.guest_requests r
  set assigned_to = case when p_action = 'release' then null else v_staff end,
      status = case when p_action = 'complete' then 'Completed' else 'In progress' end,
      completed_at = case when p_action = 'complete' then now() else null end
  where r.id = p_id
    and exists (
      select 1 from public.property_staff s
      where s.user_id = v_staff and s.property_slug = r.property_slug
    )
    and (
      (p_action = 'claim' and r.status in ('Submitted', 'In progress') and r.assigned_to is null)
      or (p_action in ('release', 'complete') and r.status = 'In progress' and r.assigned_to = v_staff)
    );
  return found;
end;
$$;

revoke all on function public.dispatch_guest_request(uuid,text) from public, anon, authenticated;
grant execute on function public.dispatch_guest_request(uuid,text) to authenticated;

-- Older clients still follow the same ownership rules.
create or replace function public.advance_towel_request(p_id uuid, p_current text)
returns boolean language sql security invoker set search_path = ''
as $$
  select case p_current
    when 'Submitted' then public.dispatch_guest_request(p_id, 'claim')
    when 'In progress' then public.dispatch_guest_request(p_id, 'complete')
    else false
  end;
$$;

commit;
