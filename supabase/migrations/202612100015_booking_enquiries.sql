begin;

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

commit;
