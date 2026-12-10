begin;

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

commit;
