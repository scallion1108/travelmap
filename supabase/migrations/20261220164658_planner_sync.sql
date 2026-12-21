-- One current snapshot per account. The client compares the last seen
-- revision in the UPDATE filter and checks that a row was returned.
create table public.planner_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  payload text not null check (octet_length(payload) between 1 and 4194304)
);

alter table public.planner_workspaces enable row level security;
revoke all on public.planner_workspaces from public, anon, authenticated;
grant select, insert (user_id, payload), update (payload)
  on public.planner_workspaces to authenticated;

create policy read_own_workspace on public.planner_workspaces
  for select to authenticated using (user_id = (select auth.uid()));
create policy create_own_workspace on public.planner_workspaces
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy edit_own_workspace on public.planner_workspaces
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.touch_planner_workspace() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := gen_random_uuid();
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke execute on function public.touch_planner_workspace() from public, anon, authenticated;
create trigger refresh_planner_revision before update on public.planner_workspaces
  for each row execute function public.touch_planner_workspace();
