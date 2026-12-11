begin;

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

commit;
