begin;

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

commit;
