-- Optional diagnostic only: list likely duration mistakes where a long duration
-- has the same hour component as the report's start clock. Review before editing;
-- this query does not modify any data.
select
  s.session_date,
  sm.full_name as host_name,
  s.title as session_title,
  r.file_name,
  r.actual_start_at at time zone 'Asia/Taipei' as taiwan_start_time,
  r.actual_duration_seconds,
  round(r.actual_duration_seconds / 3600.0, 2) as duration_hours
from public.livestream_reports r
join public.livestream_sessions s on s.id = r.session_id
join public.staff_members sm on sm.id = s.host_id
where r.actual_duration_seconds >= 8 * 3600
  and floor(r.actual_duration_seconds / 3600.0) = extract(hour from (r.actual_start_at at time zone 'Asia/Taipei'))
order by s.session_date desc;
