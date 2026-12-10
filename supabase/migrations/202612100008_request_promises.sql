begin;

alter table public.guest_requests add column promised_at timestamptz;
grant select (promised_at) on public.guest_requests to authenticated;

create index guest_requests_open_promise
  on public.guest_requests (property_slug, promised_at) where status <> 'Completed' and promised_at is not null;

create or replace function public.guest_stay_status(p_token uuid, p_property text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'room', s.room,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'category_code', r.category_code, 'promised_at', r.promised_at)
        order by r.created_at desc)
      from public.guest_requests r where r.stay_id = s.id
    ), '[]'::jsonb)
  )
  from public.hotel_stays s
  where s.guest_token = p_token and s.property_slug = p_property and s.checked_out_at is null;
$$;

create function public.set_request_promise(p_id uuid, p_minutes integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_staff uuid := auth.uid();
begin
  if v_staff is null or p_minutes is null or p_minutes not between 5 and 120 then
    return false;
  end if;

  perform 1 from public.property_staff s
  join public.guest_requests r on r.property_slug = s.property_slug
  where r.id = p_id and s.user_id = v_staff for key share of s;
  if not found then return false; end if;

  update public.guest_requests
  set promised_at = now() + make_interval(mins => p_minutes)
  where id = p_id and status = 'In progress' and assigned_to = v_staff;
  return found;
end;
$$;

revoke all on function public.set_request_promise(uuid,integer) from public, anon, authenticated;
grant execute on function public.set_request_promise(uuid,integer) to authenticated;

commit;
