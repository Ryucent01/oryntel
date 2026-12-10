begin;

alter table public.hotels add column guest_information text not null default ''
  check (length(guest_information) <= 3000);

create or replace function public.guest_stay_status(p_token uuid, p_property text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'room', s.room,
    'hotel_name', h.name,
    'hotel_info', h.guest_information,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'category_code', r.category_code, 'promised_at', r.promised_at)
        order by r.created_at desc)
      from public.guest_requests r where r.stay_id = s.id
    ), '[]'::jsonb)
  )
  from public.hotel_stays s join public.hotels h on h.slug = s.property_slug
  where s.guest_token = p_token and s.property_slug = p_property and s.checked_out_at is null;
$$;

create function public.manager_guest_information(p_property text)
returns text language sql stable security definer set search_path = ''
as $$
  select h.guest_information
  from public.hotels h
  join public.property_managers m on m.property_slug = h.slug
  where h.slug = p_property and m.user_id = auth.uid();
$$;

create function public.manager_set_guest_information(p_property text, p_information text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_information is null or length(p_information) > 3000 then
    raise invalid_parameter_value;
  end if;
  perform 1 from public.property_managers
  where property_slug = p_property and user_id = auth.uid() for key share;
  if not found then return false; end if;

  update public.hotels set guest_information = btrim(p_information) where slug = p_property;
  return found;
end;
$$;

revoke all on function public.manager_guest_information(text), public.manager_set_guest_information(text,text)
  from public, anon, authenticated;
grant execute on function public.manager_guest_information(text), public.manager_set_guest_information(text,text)
  to authenticated;

commit;
