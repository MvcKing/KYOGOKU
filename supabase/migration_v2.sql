-- KG LIVE v2 migration: manual host performance, live ad costs, database health
-- Run once in Supabase Dashboard > SQL Editor.

alter table public.livestream_reports
  add column if not exists reported_sales_amount numeric(14,2) check (reported_sales_amount is null or reported_sales_amount >= 0),
  add column if not exists live_coins_cost numeric(14,2) not null default 0 check (live_coins_cost >= 0),
  add column if not exists lucky_wheel_cost numeric(14,2) not null default 0 check (lucky_wheel_cost >= 0),
  add column if not exists sales_adjustment_note text;

-- Preserve the currently stored sales amount as the original imported value for existing records.
update public.livestream_reports
set reported_sales_amount = sales_amount
where reported_sales_amount is null;

create or replace function public.kg_live_system_status()
returns jsonb
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  result jsonb;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception '只有系統管理員可以檢視資料庫用量。' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'database_size_bytes', pg_database_size(current_database()),
    'storage_size_bytes', coalesce((
      select sum((coalesce(nullif(o.metadata->>'size', ''), '0'))::numeric)
      from storage.objects o
      where o.bucket_id = 'livestream-reports'
    ), 0),
    'storage_file_count', (select count(*) from storage.objects o where o.bucket_id = 'livestream-reports'),
    'staff_count', (select count(*) from public.staff_members),
    'session_count', (select count(*) from public.livestream_sessions),
    'report_count', (select count(*) from public.livestream_reports),
    'profile_count', (select count(*) from public.profiles),
    'checked_at', now()
  ) into result;

  return result;
end;
$$;

revoke all on function public.kg_live_system_status() from public;
grant execute on function public.kg_live_system_status() to authenticated;

-- Helpful indexes for monthly per-host performance queries.
create index if not exists idx_live_sessions_host_month on public.livestream_sessions(host_id, session_date);
create index if not exists idx_live_reports_sales_amount on public.livestream_reports(sales_amount);
