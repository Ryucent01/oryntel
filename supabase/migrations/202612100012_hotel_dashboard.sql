begin;

create index guest_requests_completed_reporting
  on public.guest_requests (property_slug, completed_at)
  where status = 'Completed' and completed_at is not null;

create function public.manager_department_report(p_property text, p_hours integer)
returns table (department text, completed bigint, promised bigint, on_time bigint, avg_minutes integer)
language sql stable security invoker set search_path = ''
as $$
  with permitted as (
    select property_slug from public.property_managers
    where user_id = (select auth.uid()) and property_slug = p_property
      and p_hours in (24, 168, 720)
  ),
  completed_requests as (
    select c.department, r.created_at, r.completed_at, r.promised_at
    from permitted p
    join public.guest_requests r on r.property_slug = p.property_slug
    join public.request_categories c on c.code = r.category_code
    where r.status = 'Completed'
      and r.completed_at >= now() - make_interval(hours => p_hours)
      and r.completed_at <= now()
  )
  select r.department, count(*), count(r.promised_at),
    count(*) filter (where r.completed_at <= r.promised_at),
    round(avg(extract(epoch from (r.completed_at - r.created_at)) / 60))::integer
  from completed_requests r
  group by r.department
  order by r.department;
$$;

revoke all on function public.manager_department_report(text,integer) from public, anon, authenticated;
grant execute on function public.manager_department_report(text,integer) to authenticated;

commit;
