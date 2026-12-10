create table public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.staff_members enable row level security;
revoke all on public.staff_members from anon, authenticated;
grant select on public.staff_members to authenticated;
create policy "Staff may see their own membership" on public.staff_members
  for select to authenticated using (user_id = (select auth.uid()));

create table public.guest_requests (
  id uuid primary key default gen_random_uuid(),
  receipt uuid not null unique,
  property_slug text not null default 'demo-hotel' check (property_slug = 'demo-hotel'),
  room text not null default '101' check (room = '101'),
  status text not null default 'Submitted' check (status in ('Submitted', 'In progress', 'Completed')),
  created_at timestamptz not null default now()
);
alter table public.guest_requests enable row level security;
revoke all on public.guest_requests from anon, authenticated;
grant select (id, property_slug, room, status, created_at) on public.guest_requests to authenticated;
create policy "Demo staff can read requests" on public.guest_requests
  for select to authenticated using (
    exists (select 1 from public.staff_members where user_id = (select auth.uid()))
  );

create function public.submit_towel_request(p_receipt uuid)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.guest_requests (receipt) values (p_receipt)
  on conflict (receipt) do nothing;
$$;

create function public.towel_request_status(p_receipt uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select status from public.guest_requests where receipt = p_receipt;
$$;

create function public.advance_towel_request(p_id uuid, p_current text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.staff_members where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;

  update public.guest_requests
  set status = case p_current when 'Submitted' then 'In progress' else 'Completed' end
  where id = p_id and status = p_current and status in ('Submitted', 'In progress');

  return found;
end;
$$;

revoke all on function public.submit_towel_request(uuid) from public;
revoke all on function public.towel_request_status(uuid) from public;
revoke all on function public.advance_towel_request(uuid,text) from public;
grant execute on function public.submit_towel_request(uuid) to anon, authenticated;
grant execute on function public.towel_request_status(uuid) to anon, authenticated;
grant execute on function public.advance_towel_request(uuid,text) to authenticated;
