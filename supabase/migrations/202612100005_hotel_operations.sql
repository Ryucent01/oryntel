begin;

create table public.property_managers (
  user_id uuid not null,
  property_slug text not null,
  primary key (user_id, property_slug),
  foreign key (user_id, property_slug)
    references public.property_staff (user_id, property_slug) on delete cascade
);

alter table public.property_managers enable row level security;
revoke all on public.property_managers from public, anon, authenticated;
grant select on public.property_managers to authenticated;
create policy "Managers can read their own assignments"
  on public.property_managers for select to authenticated using (user_id = (select auth.uid()));

create function public.manager_operations(p_property text)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with permitted as (
    select property_slug from public.property_managers
    where user_id = (select auth.uid()) and property_slug = p_property
  ),
  totals as (
    select count(*) filter (where r.status <> 'Completed') as open_count,
           count(*) filter (where r.status <> 'Completed' and r.assigned_to is null) as unassigned_count,
           count(*) filter (where r.completed_at >= now() - interval '24 hours') as completed_24h,
           min(r.created_at) filter (where r.status <> 'Completed') as oldest_open
    from public.guest_requests r join permitted p on p.property_slug = r.property_slug
  ),
  department_load as (
    select c.department, count(*) as open_count,
           count(*) filter (where r.assigned_to is null) as unassigned_count
    from public.guest_requests r
    join permitted p on p.property_slug = r.property_slug
    join public.request_categories c on c.code = r.category_code
    where r.status <> 'Completed'
    group by c.department
  )
  select jsonb_build_object(
    'rooms', (
      select coalesce(jsonb_agg(jsonb_build_object('room', r.room, 'occupied', s.id is not null) order by r.room), '[]'::jsonb)
      from public.hotel_rooms r
      left join public.hotel_stays s on s.property_slug = r.property_slug and s.room = r.room and s.checked_out_at is null
      where r.property_slug = p.property_slug
    ),
    'open_count', t.open_count,
    'unassigned_count', t.unassigned_count,
    'completed_24h', t.completed_24h,
    'oldest_open', t.oldest_open,
    'department_load', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.department), '[]'::jsonb)
      from department_load d
    )
  )
  from permitted p cross join totals t;
$$;

create function public.manager_add_room(p_property text, p_room text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_room text := upper(btrim(p_room));
begin
  if not exists (
    select 1 from public.property_managers
    where user_id = auth.uid() and property_slug = p_property
  ) then
    raise insufficient_privilege;
  end if;
  if v_room is null or v_room !~ '^[A-Z0-9][A-Z0-9-]{0,11}$' then
    raise invalid_parameter_value;
  end if;

  insert into public.hotel_rooms (property_slug, room)
  values (p_property, v_room)
  on conflict (property_slug, room) do nothing;
  return found;
end;
$$;

revoke all on function public.manager_operations(text), public.manager_add_room(text,text) from public, anon, authenticated;
grant execute on function public.manager_operations(text), public.manager_add_room(text,text) to authenticated;

commit;
