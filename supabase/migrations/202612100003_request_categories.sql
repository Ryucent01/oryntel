begin;

create table public.request_categories (
  code text primary key,
  label text not null,
  department text not null,
  display_order integer not null unique
);

insert into public.request_categories (code, label, department, display_order) values
  ('towels', 'Extra towels', 'Housekeeping', 1),
  ('room-cleaning', 'Room cleaning', 'Housekeeping', 2),
  ('maintenance', 'Maintenance help', 'Maintenance', 3),
  ('front-desk', 'Front desk help', 'Front desk', 4);

alter table public.request_categories enable row level security;
revoke all on public.request_categories from public, anon, authenticated;
grant select on public.request_categories to anon, authenticated;
create policy "Anyone may read the request menu"
  on public.request_categories for select to anon, authenticated using (true);

alter table public.guest_requests
  add column category_code text not null default 'towels'
    references public.request_categories(code);

grant select (category_code) on public.guest_requests to authenticated;

create or replace function public.guest_stay_status(p_token uuid, p_property text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'room', s.room,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'category_code', r.category_code)
        order by r.created_at desc)
      from public.guest_requests r where r.stay_id = s.id
    ), '[]'::jsonb)
  )
  from public.hotel_stays s
  where s.guest_token = p_token and s.property_slug = p_property and s.checked_out_at is null;
$$;

create function public.submit_stay_request(p_token uuid, p_property text, p_receipt uuid, p_category text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_stay public.hotel_stays%rowtype;
begin
  select * into v_stay from public.hotel_stays
  where guest_token = p_token and property_slug = p_property and checked_out_at is null
  for update;

  if not found or not exists (select 1 from public.request_categories where code = p_category) then
    return false;
  end if;

  insert into public.guest_requests (receipt, property_slug, room, stay_id, category_code)
  values (p_receipt, v_stay.property_slug, v_stay.room, v_stay.id, p_category)
  on conflict (receipt) do nothing;
  return exists (
    select 1 from public.guest_requests
    where receipt = p_receipt and stay_id = v_stay.id and category_code = p_category
  );
end;
$$;

revoke all on function public.submit_stay_request(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.submit_stay_request(uuid, text, uuid, text) to anon, authenticated;

create or replace function public.submit_stay_towel_request(p_token uuid, p_property text, p_receipt uuid)
returns boolean language sql security invoker set search_path = ''
as $$
  select public.submit_stay_request(p_token, p_property, p_receipt, 'towels');
$$;

commit;
