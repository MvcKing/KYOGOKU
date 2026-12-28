-- KG LIVE Scheduler: schema + access control
-- Run this entire file in Supabase Dashboard > SQL Editor.
-- This project is designed as one private company workspace.

create extension if not exists pgcrypto;

-- 1) Profiles: every Supabase Auth user gets a disabled viewer profile.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  role text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, email, role, is_active)
  values (new.id, coalesce(new.email, ''), 'viewer', false)
  on conflict (user_id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_kg_live on auth.users;
create trigger on_auth_user_created_kg_live
after insert on auth.users
for each row execute procedure public.handle_new_auth_user();

-- Backfill profiles if Auth users already existed before this schema was applied.
insert into public.profiles (user_id, email, role, is_active)
select id, coalesce(email, ''), 'viewer', false from auth.users
on conflict (user_id) do nothing;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and is_active = true
  );
$$;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles
  where user_id = auth.uid() and is_active = true
  limit 1;
$$;

grant execute on function public.is_active_user() to authenticated;
grant execute on function public.current_app_role() to authenticated;

-- 2) Team members.
create table if not exists public.staff_members (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0),
  staff_type text not null check (staff_type in ('host', 'assistant', 'both')),
  color text not null default '#6d7df5',
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) Calendar sessions. One assigned assistant per session in v1.
create table if not exists public.livestream_sessions (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  start_time time not null,
  end_time time not null,
  host_id uuid not null references public.staff_members(id) on delete restrict,
  assistant_id uuid references public.staff_members(id) on delete restrict,
  title text not null default '直播場次',
  status text not null default 'planned' check (status in ('planned', 'live', 'completed', 'cancelled')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  check (assistant_id is null or host_id <> assistant_id)
);

-- 4) One report per scheduled session. Re-upload updates this row, never double-counts hours.
create table if not exists public.livestream_reports (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.livestream_sessions(id) on delete cascade,
  storage_path text,
  file_name text,
  report_date date,
  actual_start_at timestamptz,
  actual_duration_seconds integer not null default 0 check (actual_duration_seconds >= 0),
  sales_amount numeric(14,2) not null default 0 check (sales_amount >= 0),
  viewers integer check (viewers is null or viewers >= 0),
  watch_count integer check (watch_count is null or watch_count >= 0),
  avg_watch_seconds integer check (avg_watch_seconds is null or avg_watch_seconds >= 0),
  orders_count integer check (orders_count is null or orders_count >= 0),
  buyers_count integer check (buyers_count is null or buyers_count >= 0),
  items_sold integer check (items_sold is null or items_sold >= 0),
  comments_count integer check (comments_count is null or comments_count >= 0),
  cart_add_count integer check (cart_add_count is null or cart_add_count >= 0),
  shares_count integer check (shares_count is null or shares_count >= 0),
  likes_count integer check (likes_count is null or likes_count >= 0),
  peak_concurrent_viewers integer check (peak_concurrent_viewers is null or peak_concurrent_viewers >= 0),
  unique_viewers integer check (unique_viewers is null or unique_viewers >= 0),
  order_conversion_rate numeric(8,3),
  product_click_rate numeric(8,3),
  sales_per_thousand_views numeric(14,2),
  avg_order_value numeric(14,2),
  raw_text text,
  parsed_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_live_sessions_date on public.livestream_sessions(session_date, start_time);
create index if not exists idx_live_sessions_host on public.livestream_sessions(host_id, session_date);
create index if not exists idx_live_sessions_assistant on public.livestream_sessions(assistant_id, session_date);
create index if not exists idx_live_reports_session on public.livestream_reports(session_id);


-- Prevent one team member from being booked in overlapping sessions, including
-- simultaneous edits by different editors. Cross-midnight sessions are not supported in v1.
create or replace function public.prevent_livestream_overlap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  person_id uuid;
begin
  if new.status = 'cancelled' then
    return new;
  end if;

  for person_id in
    select distinct x.person_id
    from unnest(array[new.host_id, new.assistant_id]) as x(person_id)
    where x.person_id is not null
    order by x.person_id
  loop
    perform pg_advisory_xact_lock(hashtext(new.session_date::text || ':' || person_id::text)::bigint);
  end loop;

  if exists (
    select 1
    from public.livestream_sessions s
    where s.id is distinct from new.id
      and s.session_date = new.session_date
      and s.status <> 'cancelled'
      and new.start_time < s.end_time
      and s.start_time < new.end_time
      and (
        s.host_id = new.host_id or s.assistant_id = new.host_id
        or (new.assistant_id is not null and (s.host_id = new.assistant_id or s.assistant_id = new.assistant_id))
      )
  ) then
    raise exception '排班衝突：同一人員在相同時間已有直播場次。' using errcode = '23P01';
  end if;
  return new;
end;
$$;

drop trigger if exists livestream_sessions_no_overlap on public.livestream_sessions;
create trigger livestream_sessions_no_overlap
before insert or update on public.livestream_sessions
for each row execute procedure public.prevent_livestream_overlap();

-- updated_at triggers.
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles for each row execute procedure public.set_updated_at();
drop trigger if exists staff_members_updated_at on public.staff_members;
create trigger staff_members_updated_at before update on public.staff_members for each row execute procedure public.set_updated_at();
drop trigger if exists livestream_sessions_updated_at on public.livestream_sessions;
create trigger livestream_sessions_updated_at before update on public.livestream_sessions for each row execute procedure public.set_updated_at();
drop trigger if exists livestream_reports_updated_at on public.livestream_reports;
create trigger livestream_reports_updated_at before update on public.livestream_reports for each row execute procedure public.set_updated_at();

-- 5) Row Level Security. The data is shared within this one private company project.
alter table public.profiles enable row level security;
alter table public.staff_members enable row level security;
alter table public.livestream_sessions enable row level security;
alter table public.livestream_reports enable row level security;

drop policy if exists "users can read own profile" on public.profiles;
create policy "users can read own profile" on public.profiles
for select to authenticated using (user_id = auth.uid());

-- Team members can read shared staff and calendar/report data after activation.
drop policy if exists "active team reads staff" on public.staff_members;
create policy "active team reads staff" on public.staff_members
for select to authenticated using (public.is_active_user());
drop policy if exists "admins insert staff" on public.staff_members;
create policy "admins insert staff" on public.staff_members
for insert to authenticated with check (public.current_app_role() = 'admin');
drop policy if exists "admins update staff" on public.staff_members;
create policy "admins update staff" on public.staff_members
for update to authenticated using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
drop policy if exists "admins delete staff" on public.staff_members;
create policy "admins delete staff" on public.staff_members
for delete to authenticated using (public.current_app_role() = 'admin');

drop policy if exists "active team reads sessions" on public.livestream_sessions;
create policy "active team reads sessions" on public.livestream_sessions
for select to authenticated using (public.is_active_user());
drop policy if exists "editors insert sessions" on public.livestream_sessions;
create policy "editors insert sessions" on public.livestream_sessions
for insert to authenticated with check (public.current_app_role() in ('admin', 'editor'));
drop policy if exists "editors update sessions" on public.livestream_sessions;
create policy "editors update sessions" on public.livestream_sessions
for update to authenticated using (public.current_app_role() in ('admin', 'editor')) with check (public.current_app_role() in ('admin', 'editor'));
drop policy if exists "admins delete sessions" on public.livestream_sessions;
create policy "admins delete sessions" on public.livestream_sessions
for delete to authenticated using (public.current_app_role() = 'admin');

drop policy if exists "active team reads reports" on public.livestream_reports;
create policy "active team reads reports" on public.livestream_reports
for select to authenticated using (public.is_active_user());
drop policy if exists "editors insert reports" on public.livestream_reports;
create policy "editors insert reports" on public.livestream_reports
for insert to authenticated with check (public.current_app_role() in ('admin', 'editor'));
drop policy if exists "editors update reports" on public.livestream_reports;
create policy "editors update reports" on public.livestream_reports
for update to authenticated using (public.current_app_role() in ('admin', 'editor')) with check (public.current_app_role() in ('admin', 'editor'));
drop policy if exists "admins delete reports" on public.livestream_reports;
create policy "admins delete reports" on public.livestream_reports
for delete to authenticated using (public.current_app_role() = 'admin');

-- 6) Private PDF bucket and object policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('livestream-reports', 'livestream-reports', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/pdf'];

drop policy if exists "active team reads report pdfs" on storage.objects;
create policy "active team reads report pdfs" on storage.objects
for select to authenticated using (bucket_id = 'livestream-reports' and public.is_active_user());
drop policy if exists "editors upload report pdfs" on storage.objects;
create policy "editors upload report pdfs" on storage.objects
for insert to authenticated with check (bucket_id = 'livestream-reports' and public.current_app_role() in ('admin', 'editor'));
drop policy if exists "editors replace report pdfs" on storage.objects;
create policy "editors replace report pdfs" on storage.objects
for update to authenticated using (bucket_id = 'livestream-reports' and public.current_app_role() in ('admin', 'editor'))
with check (bucket_id = 'livestream-reports' and public.current_app_role() in ('admin', 'editor'));
drop policy if exists "admins remove report pdfs" on storage.objects;
create policy "admins remove report pdfs" on storage.objects
for delete to authenticated using (bucket_id = 'livestream-reports' and public.current_app_role() = 'admin');

-- 7) After creating your first Auth user, promote and activate it:
-- update public.profiles
-- set role = 'admin', is_active = true
-- where email = 'YOUR_ADMIN_EMAIL@example.com';
-- Add other users from Authentication > Users, then activate them as editor/viewer:
-- update public.profiles set role = 'editor', is_active = true where email = 'STAFF_EMAIL@example.com';

-- Explicit SQL privileges; RLS above still decides which rows/actions are allowed.
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.staff_members to authenticated;
grant select, insert, update, delete on public.livestream_sessions to authenticated;
grant select, insert, update, delete on public.livestream_reports to authenticated;

-- Optional live updates for all signed-in company users.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.staff_members, public.livestream_sessions, public.livestream_reports';
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;
