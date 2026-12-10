begin;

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

commit;
