-- Oryntel MVP through 202612100015, feature/booking-enquiries.
-- Paste this entire file into Supabase SQL Editor and run it once.
-- Supports a fresh project or an unmodified, sequential Oryntel migration history.
-- This checks schema markers. It does not write Supabase CLI migration history.
begin;

select pg_advisory_xact_lock(20261210, 13);

do $oryntel_batch$
declare
  applied boolean[];
  first_pending integer;
begin
  applied := array[
    (to_regclass('public.guest_requests') is not null and to_regclass('public.staff_members') is not null),
    (to_regclass('public.hotel_stays') is not null and to_regclass('public.property_staff') is not null),
    (to_regclass('public.request_categories') is not null and exists (select 1 from information_schema.columns where table_schema='public' and table_name='guest_requests' and column_name='category_code')),
    (exists (select 1 from information_schema.columns where table_schema='public' and table_name='guest_requests' and column_name='assigned_to') and to_regprocedure('public.dispatch_guest_request(uuid,text)') is not null),
    (to_regclass('public.property_managers') is not null and to_regprocedure('public.manager_operations(text)') is not null),
    (to_regclass('public.hotels') is not null and to_regclass('public.platform_admins') is not null),
    (exists (select 1 from information_schema.columns where table_schema='public' and table_name='property_staff' and column_name='display_name') and to_regprocedure('public.manager_team(text)') is not null),
    (exists (select 1 from information_schema.columns where table_schema='public' and table_name='guest_requests' and column_name='promised_at') and to_regprocedure('public.set_request_promise(uuid,integer)') is not null),
    (position('promised_completed_24h' in coalesce(pg_get_functiondef(to_regprocedure('public.manager_operations(text)')), '')) > 0),
    (exists (select 1 from information_schema.columns where table_schema='public' and table_name='hotels' and column_name='guest_information') and to_regprocedure('public.manager_set_guest_information(text,text)') is not null),
    (to_regclass('public.request_activity') is not null and to_regprocedure('public.record_request_activity()') is not null),
    (to_regprocedure('public.manager_department_report(text,integer)') is not null),
    (to_regprocedure('public.platform_hotel_directory()') is not null and to_regprocedure('public.platform_assign_missing_manager(text,uuid)') is not null),
    (to_regclass('public.directory_listings') is not null and to_regprocedure('public.guest_directory(text,uuid)') is not null),
    (to_regclass('public.booking_enquiries') is not null and to_regprocedure('public.guest_booking_enquiries(text,uuid)') is not null)
  ];
  first_pending := array_position(applied, false);
  if first_pending is not null and true = any(applied[first_pending:15]) then
    raise exception 'Oryntel migration markers are out of order. No changes were applied.';
  end if;

  -- 202612100001_guest_requests.sql
  if not applied[1] then
    execute $oryntel_001$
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
$oryntel_001$;
    raise notice 'Applied 202612100001_guest_requests';
  end if;

  -- 202612100002_stay_access.sql
  if not applied[2] then
    execute $oryntel_002$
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
$oryntel_002$;
    raise notice 'Applied 202612100002_stay_access';
  end if;

  -- 202612100003_request_categories.sql
  if not applied[3] then
    execute $oryntel_003$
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
$oryntel_003$;
    raise notice 'Applied 202612100003_request_categories';
  end if;

  -- 202612100004_staff_dispatch.sql
  if not applied[4] then
    execute $oryntel_004$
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
$oryntel_004$;
    raise notice 'Applied 202612100004_staff_dispatch';
  end if;

  -- 202612100005_hotel_operations.sql
  if not applied[5] then
    execute $oryntel_005$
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
$oryntel_005$;
    raise notice 'Applied 202612100005_hotel_operations';
  end if;

  -- 202612100006_platform_onboarding.sql
  if not applied[6] then
    execute $oryntel_006$
create table public.hotels (
  slug text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

insert into public.hotels (slug, name)
select slug, case when slug = 'demo-hotel' then 'Demo Hotel' else slug end
from (
  select 'demo-hotel' as slug
  union select property_slug from public.hotel_rooms
  union select property_slug from public.property_staff
) properties;

alter table public.hotel_rooms add foreign key (property_slug) references public.hotels(slug);
alter table public.property_staff add foreign key (property_slug) references public.hotels(slug);

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.platform_admins enable row level security;
alter table public.hotels enable row level security;
revoke all on public.platform_admins, public.hotels from public, anon, authenticated;
grant select on public.platform_admins, public.hotels to authenticated;

create policy "Platform admins can read their own membership"
  on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Platform admins can list hotels"
  on public.hotels for select to authenticated
  using (exists (select 1 from public.platform_admins where user_id = (select auth.uid())));

create function public.onboard_hotel(p_slug text, p_name text, p_manager uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_slug text := lower(btrim(p_slug));
  v_name text := btrim(p_name);
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  if v_slug is null or length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or v_name is null or length(v_name) not between 1 and 100 or p_manager is null then
    raise invalid_parameter_value;
  end if;

  insert into public.hotels (slug, name) values (v_slug, v_name)
    on conflict (slug) do nothing;
  if not found then
    return false;
  end if;

  insert into public.property_staff (user_id, property_slug) values (p_manager, v_slug);
  insert into public.property_managers (user_id, property_slug) values (p_manager, v_slug);
  return true;
end;
$$;

revoke all on function public.onboard_hotel(text,text,uuid) from public, anon, authenticated;
grant execute on function public.onboard_hotel(text,text,uuid) to authenticated;
$oryntel_006$;
    raise notice 'Applied 202612100006_platform_onboarding';
  end if;

  -- 202612100007_hotel_team.sql
  if not applied[7] then
    execute $oryntel_007$
alter table public.property_staff add column display_name text
  check (display_name is null or length(btrim(display_name)) between 1 and 80);

create function public.manager_team(p_property text)
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = ''
as $$
  select s.user_id, s.display_name,
    case when m.user_id is null then 'Staff' else 'Manager' end
  from public.property_staff s
  left join public.property_managers m using (user_id, property_slug)
  where s.property_slug = p_property and exists (
    select 1 from public.property_managers p
    where p.property_slug = p_property and p.user_id = auth.uid()
  )
  order by s.display_name nulls last, s.user_id;
$$;

create function public.manager_add_staff(p_property text, p_user uuid, p_name text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.property_managers
  where property_slug = p_property and user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;

  insert into public.property_staff (user_id, property_slug, display_name)
  values (p_user, p_property, nullif(btrim(p_name), ''))
  on conflict (user_id, property_slug) do nothing;
  return found;
end;
$$;

create function public.manager_remove_staff(p_property text, p_user uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.property_managers
  where property_slug = p_property and user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;

  delete from public.property_staff s
  where s.property_slug = p_property and s.user_id = p_user
    and not exists (
      select 1 from public.property_managers m
      where m.property_slug = s.property_slug and m.user_id = s.user_id
    );
  return found;
end;
$$;

create function public.release_departing_staff_requests()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.guest_requests
  set assigned_to = null
  where property_slug = old.property_slug and assigned_to = old.user_id and status <> 'Completed';
  return old;
end;
$$;

create trigger release_departing_staff_requests
after delete on public.property_staff
for each row execute function public.release_departing_staff_requests();

create or replace function public.dispatch_guest_request(p_id uuid, p_action text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_staff uuid := auth.uid();
begin
  if v_staff is null or p_action is null or p_action not in ('claim', 'release', 'complete') then
    return false;
  end if;

  -- Serialize dispatch with removal of the staff member's property access.
  perform 1 from public.property_staff s
  join public.guest_requests r on r.property_slug = s.property_slug
  where r.id = p_id and s.user_id = v_staff for key share of s;
  if not found then return false; end if;

  update public.guest_requests r
  set assigned_to = case when p_action = 'release' then null else v_staff end,
      status = case when p_action = 'complete' then 'Completed' else 'In progress' end,
      completed_at = case when p_action = 'complete' then now() else null end
  where r.id = p_id and (
    (p_action = 'claim' and r.status in ('Submitted', 'In progress') and r.assigned_to is null)
    or (p_action in ('release', 'complete') and r.status = 'In progress' and r.assigned_to = v_staff)
  );
  return found;
end;
$$;

revoke all on function public.manager_team(text), public.manager_add_staff(text,uuid,text),
  public.manager_remove_staff(text,uuid), public.release_departing_staff_requests() from public, anon, authenticated;
grant execute on function public.manager_team(text), public.manager_add_staff(text,uuid,text),
  public.manager_remove_staff(text,uuid) to authenticated;
$oryntel_007$;
    raise notice 'Applied 202612100007_hotel_team';
  end if;

  -- 202612100008_request_promises.sql
  if not applied[8] then
    execute $oryntel_008$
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
$oryntel_008$;
    raise notice 'Applied 202612100008_request_promises';
  end if;

  -- 202612100009_promise_performance.sql
  if not applied[9] then
    execute $oryntel_009$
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
$oryntel_009$;
    raise notice 'Applied 202612100009_promise_performance';
  end if;

  -- 202612100010_guest_portal.sql
  if not applied[10] then
    execute $oryntel_010$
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
$oryntel_010$;
    raise notice 'Applied 202612100010_guest_portal';
  end if;

  -- 202612100011_staff_workspace.sql
  if not applied[11] then
    execute $oryntel_011$
create table public.request_activity (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.guest_requests(id) on delete cascade,
  event text not null check (event in ('Submitted', 'Claimed', 'Released', 'ETA shared', 'Completed')),
  occurred_at timestamptz not null,
  promised_at timestamptz
);

create index request_activity_request_order
  on public.request_activity (request_id, occurred_at, id);

insert into public.request_activity (request_id, event, occurred_at)
select id, 'Submitted', created_at from public.guest_requests;

insert into public.request_activity (request_id, event, occurred_at)
select id, 'Completed', completed_at from public.guest_requests where completed_at is not null;

alter table public.request_activity enable row level security;
revoke all on public.request_activity from public, anon, authenticated;
grant select on public.request_activity to authenticated;
create policy "Staff can read activity for visible requests"
  on public.request_activity for select to authenticated using (
    exists (select 1 from public.guest_requests r where r.id = request_activity.request_id)
  );

create function public.record_request_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_event text;
begin
  if tg_op = 'INSERT' then
    v_event := 'Submitted';
  elsif new.status = 'Completed' and old.status <> 'Completed' then
    v_event := 'Completed';
  elsif new.status <> 'Completed' and new.assigned_to is distinct from old.assigned_to then
    v_event := case when new.assigned_to is null then 'Released' else 'Claimed' end;
  elsif new.promised_at is distinct from old.promised_at and new.promised_at is not null then
    v_event := 'ETA shared';
  end if;

  if v_event is not null then
    insert into public.request_activity (request_id, event, occurred_at, promised_at)
    values (
      new.id, v_event,
      case v_event when 'Submitted' then new.created_at when 'Completed' then coalesce(new.completed_at, now()) else now() end,
      case when v_event = 'ETA shared' then new.promised_at end
    );
  end if;
  return new;
end;
$$;

revoke all on function public.record_request_activity() from public, anon, authenticated;

create trigger record_request_activity
after insert or update of status, assigned_to, promised_at on public.guest_requests
for each row execute function public.record_request_activity();
$oryntel_011$;
    raise notice 'Applied 202612100011_staff_workspace';
  end if;

  -- 202612100012_hotel_dashboard.sql
  if not applied[12] then
    execute $oryntel_012$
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
$oryntel_012$;
    raise notice 'Applied 202612100012_hotel_dashboard';
  end if;

  -- 202612100013_platform_admin.sql
  if not applied[13] then
    execute $oryntel_013$
create function public.platform_hotel_directory()
returns table (slug text, name text, manager_ready boolean, rooms_ready boolean)
language sql stable security definer set search_path = ''
as $$
  select h.slug, h.name,
    exists (select 1 from public.property_managers m where m.property_slug = h.slug),
    exists (select 1 from public.hotel_rooms r where r.property_slug = h.slug)
  from public.hotels h
  where exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
  order by h.name, h.slug;
$$;

create function public.platform_assign_missing_manager(p_slug text, p_manager uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.platform_admins where user_id = auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  if p_manager is null then raise invalid_parameter_value; end if;

  perform 1 from public.hotels where slug = p_slug for update;
  if not found or exists (select 1 from public.property_managers where property_slug = p_slug) then
    return false;
  end if;

  insert into public.property_staff (user_id, property_slug)
  values (p_manager, p_slug) on conflict (user_id, property_slug) do nothing;
  insert into public.property_managers (user_id, property_slug) values (p_manager, p_slug);
  return true;
end;
$$;

revoke all on function public.platform_hotel_directory(), public.platform_assign_missing_manager(text,uuid)
  from public, anon, authenticated;
grant execute on function public.platform_hotel_directory(), public.platform_assign_missing_manager(text,uuid)
  to authenticated;
$oryntel_013$;
    raise notice 'Applied 202612100013_platform_admin';
  end if;

  if not applied[14] then
    execute $oryntel_014$
alter table public.hotels add column directory_timezone text;

create function public.valid_directory_hours(p_hours jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  item jsonb;
begin
  if jsonb_typeof(p_hours) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_hours) > 35 then return false; end if;
  for item in select value from jsonb_array_elements(p_hours) loop
    if coalesce(item->>'day','') !~ '^[1-7]$'
      or coalesce(item->>'opens','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(item->>'closes','') !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
      or item->>'opens' = item->>'closes' then return false;
    end if;
  end loop;
  return true;
end;
$$;

create table public.directory_listings (
  id uuid primary key default gen_random_uuid(),
  property_slug text not null references public.hotels(slug) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  category text not null check (category in ('Dining','Facilities','Services')),
  description text not null default '' check (length(description) <= 2000),
  location text not null default '' check (length(location) <= 160),
  menu_url text not null default '' check (length(menu_url) <= 2000 and (menu_url = '' or menu_url ~ '^https://[^[:space:]]+$')),
  hours jsonb not null default '[]' check (public.valid_directory_hours(hours)),
  published boolean not null default false,
  request_category text references public.request_categories(code),
  override_open boolean,
  override_until timestamptz,
  override_note text not null default '' check (length(override_note) <= 240)
);

create index directory_listings_property on public.directory_listings(property_slug);
alter table public.directory_listings enable row level security;
revoke all on public.directory_listings from public, anon, authenticated;
grant select on public.directory_listings to authenticated;
grant insert (property_slug,name,category,description,location,menu_url,hours,published,request_category),
  update (name,category,description,location,menu_url,hours,published,request_category)
  on public.directory_listings to authenticated;

create policy "Staff read property directory" on public.directory_listings for select to authenticated
using (exists (select 1 from public.property_staff s where s.property_slug = directory_listings.property_slug and s.user_id = (select auth.uid())));
create policy "Managers create directory listings" on public.directory_listings for insert to authenticated
with check (exists (select 1 from public.property_managers m where m.property_slug = directory_listings.property_slug and m.user_id = (select auth.uid())));
create policy "Managers edit directory listings" on public.directory_listings for update to authenticated
using (exists (select 1 from public.property_managers m where m.property_slug = directory_listings.property_slug and m.user_id = (select auth.uid())));

create function public.directory_timezone(p_property text, p_timezone text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare result text;
begin
  perform 1 from public.property_managers where property_slug=p_property and user_id=auth.uid() for key share;
  if not found then raise insufficient_privilege; end if;
  if p_timezone is not null then
    if not exists (select 1 from pg_timezone_names where name=p_timezone) then raise invalid_parameter_value; end if;
    update public.hotels set directory_timezone=p_timezone where slug=p_property;
  end if;
  select directory_timezone into result from public.hotels where slug=p_property;
  return result;
end;
$$;

create function public.directory_override(p_id uuid, p_open boolean, p_minutes integer, p_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_open is not null and (p_minutes is null or p_minutes not between 5 and 720) then raise invalid_parameter_value; end if;
  perform 1 from public.property_staff s join public.directory_listings l on l.property_slug=s.property_slug
  where s.user_id=auth.uid() and l.id=p_id for key share of s;
  if not found then return false; end if;
  update public.directory_listings set override_open=p_open,
    override_until=case when p_open is not null then now()+make_interval(mins=>p_minutes) end,
    override_note=case when p_open is not null then coalesce(btrim(p_note),'') else '' end
  where id=p_id and published;
  return found;
end;
$$;

create function public.guest_directory(p_property text, p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('timezone', h.directory_timezone, 'listings', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id, 'name', l.name, 'category', l.category, 'description', l.description,
      'location', l.location, 'menu_url', l.menu_url, 'hours', l.hours, 'request_category', l.request_category,
      'is_open', case
        when l.override_until > now() then l.override_open
        when h.directory_timezone is null or l.hours = '[]' then null
        else exists (
          select 1 from jsonb_array_elements(l.hours) as slot
          cross join lateral (select now() at time zone h.directory_timezone as local_now) as t
          where (slot->>'day')::int = extract(isodow from t.local_now)
            and t.local_now::time >= (slot->>'opens')::time
            and (t.local_now::time < (slot->>'closes')::time or (slot->>'opens')::time > (slot->>'closes')::time)
          or (slot->>'day')::int = extract(isodow from t.local_now - interval '1 day')
            and (slot->>'opens')::time > (slot->>'closes')::time and t.local_now::time < (slot->>'closes')::time
        ) end,
      'override_note', case when l.override_until > now() then l.override_note end,
      'override_until', case when l.override_until > now() then l.override_until end
    ) order by l.category,l.name,l.id)
    from public.directory_listings l where l.property_slug=h.slug and l.published
  ), '[]'::jsonb))
  from public.hotels h where h.slug=p_property and exists (
    select 1 from public.hotel_stays s where s.property_slug=h.slug and s.guest_token=p_token and s.checked_out_at is null
  );
$$;

revoke all on function public.directory_timezone(text,text), public.directory_override(uuid,boolean,integer,text),
  public.guest_directory(text,uuid) from public, anon, authenticated;
grant execute on function public.directory_timezone(text,text), public.directory_override(uuid,boolean,integer,text) to authenticated;
grant execute on function public.guest_directory(text,uuid) to anon,authenticated;
$oryntel_014$;
    raise notice 'Applied 202612100014_guest_directory';
  end if;

  if not applied[15] then
    execute $oryntel_015$
alter table public.directory_listings add column booking_department text
  check (booking_department in ('Housekeeping','Maintenance','Front desk'));
grant insert (booking_department), update (booking_department) on public.directory_listings to authenticated;

create table public.booking_enquiries (
  id uuid primary key default gen_random_uuid(),
  receipt uuid not null unique,
  stay_id uuid not null references public.hotel_stays(id),
  property_slug text not null references public.hotels(slug),
  room text not null,
  listing_name text not null,
  department text not null,
  timezone text not null,
  preferred_at timestamp not null,
  party_size integer not null check (party_size between 1 and 50),
  guest_note text not null check (length(guest_note) <= 500),
  staff_note text not null default '' check (length(staff_note) <= 500),
  status text not null default 'Pending' check (status in ('Pending','Proposed','Confirmed','Declined')),
  proposed_at timestamp,
  created_at timestamptz not null default now()
);

create index booking_enquiries_property_queue on public.booking_enquiries(property_slug, created_at desc);
create index booking_enquiries_stay on public.booking_enquiries(stay_id);
alter table public.booking_enquiries enable row level security;
revoke all on public.booking_enquiries from public,anon,authenticated;
grant select (id, room, listing_name, department, timezone, preferred_at, party_size, guest_note, staff_note, status, proposed_at, created_at)
  on public.booking_enquiries to authenticated;
grant select (property_slug) on public.booking_enquiries to authenticated;
create policy "Staff read property booking enquiries" on public.booking_enquiries for select to authenticated
using (exists (select 1 from public.property_staff s where s.property_slug=booking_enquiries.property_slug and s.user_id=(select auth.uid())));

create function public.submit_booking_enquiry(p_property text,p_token uuid,p_listing uuid,p_receipt uuid,
  p_preferred timestamp,p_party integer,p_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  stay public.hotel_stays%rowtype;
  listing public.directory_listings%rowtype;
  zone text;
begin
  select * into stay from public.hotel_stays
  where property_slug=p_property and guest_token=p_token and checked_out_at is null for update;
  if not found then return false; end if;
  if exists (select 1 from public.booking_enquiries where receipt=p_receipt and stay_id=stay.id) then return true; end if;

  select * into listing from public.directory_listings
  where id=p_listing and property_slug=p_property and published and booking_department is not null;
  if not found then return false; end if;
  select directory_timezone into zone from public.hotels where slug=p_property;
  if zone is null then return false; end if;
  if p_preferred is null or p_preferred <= now() at time zone zone or
     p_preferred > (now() at time zone zone) + interval '1 year' or p_party is null or p_party not between 1 and 50 then
    raise invalid_parameter_value;
  end if;

  insert into public.booking_enquiries
    (receipt,stay_id,property_slug,room,listing_name,department,timezone,preferred_at,party_size,guest_note)
  values (p_receipt,stay.id,p_property,stay.room,listing.name,listing.booking_department,zone,p_preferred,p_party,coalesce(btrim(p_note),''))
  on conflict (receipt) do nothing;
  return found;
end;
$$;

create function public.guest_booking_enquiries(p_property text,p_token uuid)
returns table (id uuid, listing_name text, timezone text, preferred_at timestamp, party_size integer,
  status text, proposed_at timestamp, staff_note text)
language sql stable security definer set search_path = ''
as $$
  select e.id,e.listing_name,e.timezone,e.preferred_at,e.party_size,e.status,e.proposed_at,e.staff_note
  from public.booking_enquiries e join public.hotel_stays s on s.id=e.stay_id
  where s.property_slug=p_property and s.guest_token=p_token and s.checked_out_at is null
  order by e.created_at desc,e.id;
$$;

create function public.staff_respond_booking(p_id uuid,p_action text,p_proposed timestamp,p_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare enquiry public.booking_enquiries%rowtype;
begin
  if p_action is null or p_action not in ('confirm','decline','propose') then return false; end if;
  perform 1 from public.property_staff s join public.booking_enquiries e on e.property_slug=s.property_slug
  where e.id=p_id and s.user_id=auth.uid() for key share of s;
  if not found then return false; end if;
  select * into enquiry from public.booking_enquiries where id=p_id and status='Pending' for update;
  if not found then return false; end if;
  if p_action='propose' and (p_proposed is null or p_proposed <= now() at time zone enquiry.timezone
     or p_proposed > (now() at time zone enquiry.timezone) + interval '1 year') then raise invalid_parameter_value; end if;
  if p_action='confirm' and enquiry.preferred_at <= now() at time zone enquiry.timezone then return false; end if;
  update public.booking_enquiries set status=case p_action when 'confirm' then 'Confirmed' when 'decline' then 'Declined' else 'Proposed' end,
    proposed_at=case when p_action='propose' then p_proposed end, staff_note=coalesce(btrim(p_note),'')
  where id=p_id;
  return found;
end;
$$;

create function public.guest_respond_booking(p_property text,p_token uuid,p_id uuid,p_accept boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_stay uuid;
begin
  if p_accept is null then return false; end if;
  select id into v_stay from public.hotel_stays
  where property_slug=p_property and guest_token=p_token and checked_out_at is null for update;
  if not found then return false; end if;
  update public.booking_enquiries set status=case when p_accept then 'Confirmed' else 'Declined' end
  where id=p_id and stay_id=v_stay and status='Proposed'
    and (not p_accept or proposed_at > now() at time zone timezone);
  return found;
end;
$$;

revoke all on function public.submit_booking_enquiry(text,uuid,uuid,uuid,timestamp,integer,text),
  public.guest_booking_enquiries(text,uuid),public.staff_respond_booking(uuid,text,timestamp,text),
  public.guest_respond_booking(text,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.submit_booking_enquiry(text,uuid,uuid,uuid,timestamp,integer,text),
  public.guest_booking_enquiries(text,uuid),public.guest_respond_booking(text,uuid,uuid,boolean) to anon,authenticated;
grant execute on function public.staff_respond_booking(uuid,text,timestamp,text) to authenticated;

create or replace function public.guest_directory(p_property text, p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('timezone', h.directory_timezone, 'listings', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id, 'name', l.name, 'category', l.category, 'description', l.description,
      'location', l.location, 'menu_url', l.menu_url, 'hours', l.hours, 'request_category', l.request_category,
      'accepts_bookings', l.booking_department is not null and h.directory_timezone is not null,
      'is_open', case
        when l.override_until > now() then l.override_open
        when h.directory_timezone is null or l.hours = '[]' then null
        else exists (
          select 1 from jsonb_array_elements(l.hours) as slot
          cross join lateral (select now() at time zone h.directory_timezone as local_now) as t
          where (slot->>'day')::int = extract(isodow from t.local_now)
            and t.local_now::time >= (slot->>'opens')::time
            and (t.local_now::time < (slot->>'closes')::time or (slot->>'opens')::time > (slot->>'closes')::time)
          or (slot->>'day')::int = extract(isodow from t.local_now - interval '1 day')
            and (slot->>'opens')::time > (slot->>'closes')::time and t.local_now::time < (slot->>'closes')::time
        ) end,
      'override_note', case when l.override_until > now() then l.override_note end,
      'override_until', case when l.override_until > now() then l.override_until end
    ) order by l.category,l.name,l.id)
    from public.directory_listings l where l.property_slug=h.slug and l.published
  ), '[]'::jsonb))
  from public.hotels h where h.slug=p_property and exists (
    select 1 from public.hotel_stays s where s.property_slug=h.slug and s.guest_token=p_token and s.checked_out_at is null
  );
$$;
$oryntel_015$;
    raise notice 'Applied 202612100015_booking_enquiries';
  end if;

end;
$oryntel_batch$;

commit;
select 'Oryntel schema ready through migration 202612100015' as result;
