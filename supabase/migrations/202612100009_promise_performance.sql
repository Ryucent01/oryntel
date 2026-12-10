begin;

create or replace function public.manager_operations(p_property text)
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
           count(*) filter (where r.status <> 'Completed' and r.promised_at < now()) as overdue_count,
           count(*) filter (where r.completed_at >= now() - interval '24 hours' and r.promised_at is not null) as promised_completed_24h,
           count(*) filter (where r.completed_at >= now() - interval '24 hours' and r.completed_at <= r.promised_at) as on_time_24h,
           min(r.created_at) filter (where r.status <> 'Completed') as oldest_open
    from public.guest_requests r join permitted p on p.property_slug = r.property_slug
  ),
  department_load as (
    select c.department, count(*) as open_count,
           count(*) filter (where r.assigned_to is null) as unassigned_count,
           count(*) filter (where r.promised_at < now()) as overdue_count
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
    'overdue_count', t.overdue_count,
    'promised_completed_24h', t.promised_completed_24h,
    'on_time_24h', t.on_time_24h,
    'oldest_open', t.oldest_open,
    'department_load', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.department), '[]'::jsonb)
      from department_load d
    )
  )
  from permitted p cross join totals t;
$$;

commit;
