import type { LiveReport, LiveSession, StaffMember } from './types'

export const money = (value: number | null | undefined) =>
  new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 }).format(value || 0)

export const number = (value: number | null | undefined) =>
  new Intl.NumberFormat('zh-TW').format(value || 0)

export function formatDuration(seconds: number | null | undefined) {
  const total = Math.max(0, Math.round(seconds || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function durationBetween(start: string, end: string) {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  let diff = eh * 60 + em - (sh * 60 + sm)
  if (diff < 0) diff += 24 * 60
  return diff * 60
}

export function formatDate(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function toLocalDateTimeInput(value?: string | null) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

export function localInputToIso(value: string) {
  return value ? new Date(value).toISOString() : null
}

export function getStaffName(id: string | null | undefined, staff: StaffMember[]) {
  return staff.find((person) => person.id === id)?.full_name || '未指派'
}

export function getReport(sessionId: string, reports: LiveReport[]) {
  return reports.find((report) => report.session_id === sessionId)
}

export function getSessionDateTime(session: LiveSession) {
  return `${session.session_date}T${session.start_time}`
}

export function monthName(year: number, month: number) {
  return `${year} 年 ${month + 1} 月`
}

export function sessionOverlaps(a: LiveSession, b: LiveSession, staffId: string) {
  const aUses = a.host_id === staffId || a.assistant_id === staffId
  const bUses = b.host_id === staffId || b.assistant_id === staffId
  if (!aUses || !bUses || a.session_date !== b.session_date || a.id === b.id) return false
  const aStart = a.start_time.slice(0, 5)
  const aEnd = a.end_time.slice(0, 5)
  const bStart = b.start_time.slice(0, 5)
  const bEnd = b.end_time.slice(0, 5)
  return aStart < bEnd && bStart < aEnd
}
