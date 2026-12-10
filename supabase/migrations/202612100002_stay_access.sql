begin;

create table public.hotel_rooms (
  property_slug text not null,
  room text not null,
  primary key (property_slug, room)
);

create table public.property_staff (
  user_id uuid not null references auth.users(id) on delete cascade,
  property_slug text not null,
  primary key (user_id, property_slug)
);

create table public.hotel_stays (
  id uuid primary key default gen_random_uuid(),
  property_slug text not null,
  room text not null,
  guest_token uuid not null unique default gen_random_uuid(),
  checked_out_at timestamptz,
  foreign key (property_slug, room) references public.hotel_rooms(property_slug, room),
  unique (id, property_slug, room)
);

create unique index one_active_stay_per_room
  on public.hotel_stays (property_slug, room) where checked_out_at is null;

insert into public.hotel_rooms values ('demo-hotel', '101'), ('demo-hotel', '102');

insert into public.property_staff (user_id, property_slug)
select user_id, 'demo-hotel' from public.staff_members;

alter table public.hotel_rooms enable row level security;
alter table public.hotel_stays enable row level security;
alter table public.property_staff enable row level security;

revoke all on public.hotel_rooms, public.hotel_stays, public.property_staff from public, anon, authenticated;
grant select on public.hotel_rooms, public.hotel_stays, public.property_staff to authenticated;

create policy "Staff can read own property assignments"
  on public.property_staff for select to authenticated using (user_id = (select auth.uid()));

create policy "Staff can read assigned rooms"
  on public.hotel_rooms for select to authenticated using (
    exists (select 1 from public.property_staff where property_slug = hotel_rooms.property_slug)
  );

create policy "Staff can read assigned stays"
  on public.hotel_stays for select to authenticated using (
    exists (select 1 from public.property_staff where property_slug = hotel_stays.property_slug)
  );

alter table public.guest_requests
  drop constraint guest_requests_property_slug_check,
  drop constraint guest_requests_room_check,
  alter column property_slug drop default,
  alter column room drop default,
  add column stay_id uuid,
  add foreign key (stay_id, property_slug, room)
    references public.hotel_stays (id, property_slug, room);

create index guest_requests_stay_id on public.guest_requests (stay_id);

drop policy "Demo staff can read requests" on public.guest_requests;
create policy "Staff can read assigned requests"
  on public.guest_requests for select to authenticated using (
    exists (select 1 from public.property_staff where property_slug = guest_requests.property_slug)
  );

drop function public.submit_towel_request(uuid);
drop function public.towel_request_status(uuid);
drop function public.advance_towel_request(uuid, text);

create function public.start_hotel_stay(p_property text, p_room text)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_token uuid;
begin
  insert into public.hotel_stays (property_slug, room)
  values (p_property, p_room) returning guest_token into v_token;
  return v_token;
end;
$$;

grant insert (property_slug, room) on public.hotel_stays to authenticated;


create policy "Staff can start assigned stays"
  on public.hotel_stays for insert to authenticated with check (
    exists (select 1 from public.property_staff where property_slug = hotel_stays.property_slug)
  );

create function public.end_hotel_stay(p_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.hotel_stays h
  set checked_out_at = now()
  where h.id = p_id and h.checked_out_at is null
    and exists (
      select 1 from public.property_staff s
      where s.user_id = auth.uid() and s.property_slug = h.property_slug
    );
  return found;
end;
$$;

create function public.guest_stay_status(p_token uuid, p_property text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'room', s.room,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status) order by r.created_at desc)
      from public.guest_requests r where r.stay_id = s.id
    ), '[]'::jsonb)
  )
  from public.hotel_stays s
  where s.guest_token = p_token and s.property_slug = p_property and s.checked_out_at is null;
$$;

create function public.submit_stay_towel_request(p_token uuid, p_property text, p_receipt uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_stay public.hotel_stays%rowtype;
begin
  select * into v_stay from public.hotel_stays
  where guest_token = p_token and property_slug = p_property and checked_out_at is null
  for update;

  if not found then
    return false;
  end if;

  insert into public.guest_requests (receipt, property_slug, room, stay_id)
  values (p_receipt, v_stay.property_slug, v_stay.room, v_stay.id)
  on conflict (receipt) do nothing;
  return exists (
    select 1 from public.guest_requests where receipt = p_receipt and stay_id = v_stay.id
  );
end;
$$;

create function public.advance_towel_request(p_id uuid, p_current text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.guest_requests r
  set status = case p_current when 'Submitted' then 'In progress' else 'Completed' end
  where r.id = p_id and r.status = p_current and r.status in ('Submitted', 'In progress')
    and exists (
      select 1 from public.property_staff s
      where s.user_id = auth.uid() and s.property_slug = r.property_slug
    );
  return found;
end;
$$;

revoke all on function public.start_hotel_stay(text, text),
  public.guest_stay_status(uuid, text), public.submit_stay_towel_request(uuid, text, uuid),
  public.advance_towel_request(uuid, text), public.end_hotel_stay(uuid) from public, anon, authenticated;

grant execute on function public.start_hotel_stay(text, text),
  public.advance_towel_request(uuid, text), public.end_hotel_stay(uuid) to authenticated;
grant execute on function public.guest_stay_status(uuid, text),
  public.submit_stay_towel_request(uuid, text, uuid) to anon, authenticated;

commit;
