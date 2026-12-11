begin;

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

commit;
