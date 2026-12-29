import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, CalendarDays,
  Check, CheckCircle2, ChevronDown, Clock3, CloudUpload, FileText, Filter,
  LayoutDashboard, LogOut, Menu, Pencil, Plus, RefreshCw, Search, Settings2,
  ShieldCheck, Sparkles, Trash2, Users, Wallet, Database, Coins, CircleDollarSign, Save, TrendingUp, HardDrive,
  X, AlertTriangle, CalendarClock, CircleHelp,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { parseShopeePdf } from './lib/pdfParser'
import type {
  AppData, AppRole, LiveReport, LiveSession, ParsedReport, Profile,
  SessionStatus, StaffMember, StaffType,
} from './lib/types'
import {
  durationBetween, formatDate, formatDuration, getReport, getStaffName,
  money, monthName, number, sessionOverlaps, toLocalDateTimeInput,
} from './lib/utils'

const COLORS = ['#6d7df5', '#16a68a', '#e39c38', '#d86d91', '#6c9be8', '#9a72d5']
const EMPTY_DATA: AppData = { staff: [], sessions: [], reports: [] }
const DEMO_KEY = 'kg-live-demo-data-v1'

// PostgreSQL 的 text/json 欄位不接受 NUL 字元；寫入前遞迴清理所有字串。
function sanitizeDatabaseValue<T>(value: T): T {
  if (typeof value === 'string') return value.replace(/\u0000/g, '') as T
  if (Array.isArray(value)) return value.map((item) => sanitizeDatabaseValue(item)) as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, sanitizeDatabaseValue(item)]),
    ) as T
  }
  return value
}

function demoData(): AppData {
  const base: AppData = {
    staff: [
      { id: 'demo-host-1', full_name: '小雅', staff_type: 'host', color: '#6d7df5', is_active: true, notes: '示範直播主' },
      { id: 'demo-host-2', full_name: 'Mina', staff_type: 'host', color: '#d86d91', is_active: true, notes: '示範直播主' },
      { id: 'demo-assistant-1', full_name: '阿哲', staff_type: 'assistant', color: '#16a68a', is_active: true, notes: '示範小幫手' },
      { id: 'demo-assistant-2', full_name: '小安', staff_type: 'assistant', color: '#e39c38', is_active: true, notes: '示範小幫手' },
    ],
    sessions: [
      { id: 'demo-session-1', session_date: '2026-12-28', start_time: '12:00:00', end_time: '16:00:00', host_id: 'demo-host-1', assistant_id: 'demo-assistant-1', title: '蝦皮午間直播', status: 'completed', notes: '示範資料：對應本次提供的蝦皮報表' },
      { id: 'demo-session-2', session_date: '2026-12-29', start_time: '14:30:00', end_time: '16:30:00', host_id: 'demo-host-2', assistant_id: 'demo-assistant-2', title: '新品介紹場', status: 'planned', notes: '' },
      { id: 'demo-session-3', session_date: '2026-12-30', start_time: '19:00:00', end_time: '21:00:00', host_id: 'demo-host-1', assistant_id: 'demo-assistant-2', title: '晚間促銷場', status: 'planned', notes: '' },
    ],
    reports: [
      {
        id: 'demo-report-1', session_id: 'demo-session-1', file_name: 'KG直營-蝦皮創作者中心-20261228-姿慧.pdf',
        report_date: '2026-12-28', actual_start_at: '2026-12-28T12:00:07+08:00', actual_duration_seconds: 14406,
        sales_amount: 1770, viewers: 2387, watch_count: 24867, avg_watch_seconds: 117,
        orders_count: 2, buyers_count: 2, items_sold: 2, comments_count: 46, cart_add_count: 36,
        shares_count: 4, likes_count: 1274, peak_concurrent_viewers: 238, unique_viewers: 15937,
        order_conversion_rate: 1.4, product_click_rate: 0.6, sales_per_thousand_views: 71.18, avg_order_value: 885,
        raw_text: '示範資料：依使用者提供之蝦皮直播分析 PDF 第 1 頁人工核對。', parsed_json: { source: 'uploaded-pdf-preview' },
      },
    ],
  }
  try {
    const cached = localStorage.getItem(DEMO_KEY)
    if (cached) return JSON.parse(cached) as AppData
  } catch { /* Ignore invalid local demo cache. */ }
  return base
}

function IconButton({ children, onClick, title, className = '' }: { children: ReactNode; onClick: () => void; title: string; className?: string }) {
  return <button type="button" className={`icon-button ${className}`} title={title} aria-label={title} onClick={onClick}>{children}</button>
}

function Modal({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <IconButton title="關閉" onClick={onClose}><X size={19} /></IconButton>
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  )
}

function MetricCard({ label, value, note, icon, accent = 'indigo' }: { label: string; value: string; note?: string; icon: ReactNode; accent?: string }) {
  return <article className={`metric-card accent-${accent}`}><div className="metric-top"><span>{label}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong>{note && <small>{note}</small>}</article>
}

function LoginScreen({ onLogin, busy, error }: { onLogin: (email: string, password: string) => void; busy: boolean; error: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const submit = (event: FormEvent) => { event.preventDefault(); onLogin(email, password) }
  return (
    <div className="login-page">
      <div className="login-art"><div className="brand-mark">KG<span>LIVE</span></div><div className="login-art-copy"><span className="eyebrow">LIVE COMMERCE CONTROL CENTER</span><h1>讓每一場直播，<br />都有清楚的安排。</h1><p>排班、報表、直播成效與小幫手工時，集中管理。</p></div><div className="login-orbit orbit-one" /><div className="login-orbit orbit-two" /></div>
      <div className="login-form-wrap"><form className="login-card" onSubmit={submit}><div className="login-symbol"><CalendarClock size={24} /></div><h2>登入管理系統</h2><p>請使用已由管理員建立的公司帳號。</p><label>電子郵件<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></label><label>密碼<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="輸入登入密碼" /></label>{error && <div className="inline-error">{error}</div>}<button className="primary-button full" type="submit" disabled={busy}>{busy ? '登入中…' : '登入系統'} <ArrowRight size={17} /></button><small className="login-footnote">帳號由 Supabase 管理員建立；此頁不開放自行註冊。</small></form></div>
    </div>
  )
}

function StaffModal({ staff, onClose, onSave }: { staff?: StaffMember | null; onClose: () => void; onSave: (value: Omit<StaffMember, 'id'> & { id?: string }) => Promise<void> }) {
  const [name, setName] = useState(staff?.full_name || '')
  const [type, setType] = useState<StaffType>(staff?.staff_type || 'host')
  const [color, setColor] = useState(staff?.color || COLORS[0])
  const [active, setActive] = useState(staff?.is_active ?? true)
  const [notes, setNotes] = useState(staff?.notes || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await onSave({ id: staff?.id, full_name: name.trim(), staff_type: type, color, is_active: active, notes }) }
    catch (err) { setError(err instanceof Error ? err.message : '儲存失敗') }
    finally { setBusy(false) }
  }
  return <Modal title={staff ? '編輯人員' : '新增人員'} subtitle="人員可設定為直播主、小幫手，或同時具備兩種角色。" onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      <label>姓名／顯示名稱<input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：小雅" /></label>
      <label>人員角色<select value={type} onChange={(e) => setType(e.target.value as StaffType)}><option value="host">直播主</option><option value="assistant">小幫手</option><option value="both">直播主＋小幫手</option></select></label>
      <div><span className="field-label">班表標記顏色</span><div className="color-picks">{COLORS.map((c) => <button key={c} type="button" className={`color-pick ${color === c ? 'selected' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`選擇顏色 ${c}`} />)}</div></div>
      <label>備註<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="選填" /></label>
      <label className="toggle-row"><span><b>啟用此人員</b><small>停用後不會出現在新排班選單，歷史統計仍保留。</small></span><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></label>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={busy}>{busy ? '儲存中…' : '儲存人員'} <Check size={16} /></button></div>
    </form>
  </Modal>
}

function SessionModal({ session, date, staff, sessions, onClose, onSave, onDelete, canDelete }: {
  session?: LiveSession | null; date: string; staff: StaffMember[]; sessions: LiveSession[]; onClose: () => void;
  onSave: (value: Omit<LiveSession, 'id'> & { id?: string }) => Promise<void>; onDelete: (session: LiveSession) => Promise<void>; canDelete: boolean;
}) {
  const [sessionDate, setSessionDate] = useState(session?.session_date || date)
  const [start, setStart] = useState(session?.start_time?.slice(0, 5) || '12:00')
  const [end, setEnd] = useState(session?.end_time?.slice(0, 5) || '14:00')
  const [hostId, setHostId] = useState(session?.host_id || staff.find((s) => s.staff_type !== 'assistant')?.id || '')
  const [assistantId, setAssistantId] = useState(session?.assistant_id || staff.find((s) => s.staff_type !== 'host')?.id || '')
  const [title, setTitle] = useState(session?.title || '')
  const [status, setStatus] = useState<SessionStatus>(session?.status || 'planned')
  const [notes, setNotes] = useState(session?.notes || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const hosts = staff.filter((s) => (s.is_active || s.id === session?.host_id) && (s.staff_type === 'host' || s.staff_type === 'both'))
  const assistants = staff.filter((s) => (s.is_active || s.id === session?.assistant_id) && (s.staff_type === 'assistant' || s.staff_type === 'both'))
  const plannedSeconds = durationBetween(start, end)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!hostId) return setError('請先建立至少一位啟用中的直播主。')
    if (!assistantId) return setError('請指定此場次的小幫手。')
    if (hostId === assistantId) return setError('同一人不能在同一場次同時擔任直播主與小幫手。')
    if (end <= start) return setError('結束時間需晚於開始時間；目前每場直播需安排在同一天內。')
    const value = { id: session?.id, session_date: sessionDate, start_time: `${start}:00`, end_time: `${end}:00`, host_id: hostId, assistant_id: assistantId, title: title.trim() || '直播場次', status, notes }
    const candidate = { ...value, id: session?.id || 'new' } as LiveSession
    const conflict = status === 'cancelled' ? undefined : sessions.find((s) => s.status !== 'cancelled' && (sessionOverlaps(candidate, s, hostId) || sessionOverlaps(candidate, s, assistantId)))
    if (conflict) return setError(`排班衝突：${getStaffName(conflict.host_id, staff)}／${getStaffName(conflict.assistant_id, staff)} 已有 ${conflict.start_time.slice(0, 5)}–${conflict.end_time.slice(0, 5)} 的場次。`)
    setBusy(true)
    try { await onSave(value) } catch (err) { setError(err instanceof Error ? err.message : '儲存失敗') } finally { setBusy(false) }
  }
  const doDelete = async () => { if (!session) return; setBusy(true); try { await onDelete(session) } catch (err) { setError(err instanceof Error ? err.message : '刪除失敗') } finally { setBusy(false); setShowDelete(false) } }
  return <Modal title={session ? '編輯直播排班' : '新增直播排班'} subtitle="每個場次可獨立指定直播主、時間與小幫手。" onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      <div className="form-grid"><label>直播日期<input type="date" required value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} /></label><label>場次狀態<select value={status} onChange={(e) => setStatus(e.target.value as SessionStatus)}><option value="planned">已排定</option><option value="live">直播中</option><option value="completed">已完成</option><option value="cancelled">已取消</option></select></label></div>
      <label>場次名稱<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：新品介紹／午間直播" /></label>
      <div className="form-grid"><label>開始時間<input type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></label><label>結束時間<input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} /></label></div>
      <div className="planned-duration"><Clock3 size={15} /><span>預計排班時數</span><b>{formatDuration(plannedSeconds)}</b><small>實際工時以 PDF 報表解析值為準</small></div>
      <label>直播主<select required value={hostId} onChange={(e) => setHostId(e.target.value)}><option value="">選擇直播主</option>{hosts.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
      <label>小幫手<select required value={assistantId} onChange={(e) => setAssistantId(e.target.value)}><option value="">選擇小幫手</option>{assistants.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
      <label>內部備註<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="選填" /></label>
      {error && <div className="inline-error">{error}</div>}
      {showDelete && <div className="confirm-inline"><AlertTriangle size={16} /><span>確定刪除此場次？已上傳的報表關聯也會一併移除。</span><button type="button" onClick={doDelete}>確認刪除</button><button type="button" onClick={() => setShowDelete(false)}>取消</button></div>}
      <div className="modal-actions modal-actions-between">{session && canDelete ? <button type="button" className="danger-text-button" onClick={() => setShowDelete(true)}><Trash2 size={15} /> 刪除場次</button> : <span /> }<div><button type="button" className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={busy}>{busy ? '儲存中…' : '儲存排班'} <Check size={16} /></button></div></div>
    </form>
  </Modal>
}

const blankParsed = (): ParsedReport => ({
  report_date: null, actual_start_at: null, actual_duration_seconds: null, sales_amount: null,
  viewers: null, watch_count: null, avg_watch_seconds: null, orders_count: null, buyers_count: null,
  items_sold: null, comments_count: null, cart_add_count: null, shares_count: null, likes_count: null,
  peak_concurrent_viewers: null, unique_viewers: null, order_conversion_rate: null,
  product_click_rate: null, sales_per_thousand_views: null, avg_order_value: null,
  raw_text: '', parse_source: 'manual', warnings: [],
})

function parseDurationInput(value: string) {
  const match = value.trim().match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/)
  if (!match) return null
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function ReportImportModal({ date, sessions, staff, reports, initialSessionId, onClose, onSave }: {
  date: string; sessions: LiveSession[]; staff: StaffMember[]; reports: LiveReport[]; initialSessionId?: string;
  onClose: () => void; onSave: (session: LiveSession, file: File, parsed: ParsedReport) => Promise<void>;
}) {
  const daySessions = sessions.filter((s) => s.session_date === date && s.status !== 'cancelled')
  const [sessionId, setSessionId] = useState(initialSessionId || daySessions[0]?.id || '')
  const [file, setFile] = useState<File | null>(null)
  const [parsed, setParsed] = useState<ParsedReport>(blankParsed())
  const [durationText, setDurationText] = useState('')
  const [startText, setStartText] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState('')
  const selectedSession = daySessions.find((s) => s.id === sessionId)
  const existing = sessionId ? getReport(sessionId, reports) : undefined
  const update = (key: keyof ParsedReport, value: string) => {
    const numericFields: (keyof ParsedReport)[] = ['sales_amount', 'viewers', 'watch_count', 'avg_watch_seconds', 'orders_count', 'buyers_count', 'items_sold', 'comments_count', 'cart_add_count', 'shares_count', 'likes_count', 'peak_concurrent_viewers', 'unique_viewers', 'order_conversion_rate', 'product_click_rate', 'sales_per_thousand_views', 'avg_order_value']
    setParsed((old) => ({ ...old, [key]: numericFields.includes(key) ? (value === '' ? null : Number(value)) : value }))
  }
  const handleFile = async (nextFile?: File) => {
    if (!nextFile) return
    if (nextFile.size > 20 * 1024 * 1024) { setError('PDF 檔案不可超過 20 MB。'); return }
    setFile(nextFile); setError(''); setBusy(true); setProgress(0); setProgressText('準備解析 PDF…')
    try {
      const result = await parseShopeePdf(nextFile, (message, value) => { setProgressText(message); setProgress(value) })
      const startHourToken = result.actual_start_at?.match(/T(\d{2}):/)?.[1]
      const parsedHours = result.actual_duration_seconds === null ? null : Math.floor(result.actual_duration_seconds / 3600)
      const suspiciousClockMatch = startHourToken !== undefined && parsedHours !== null && parsedHours === Number(startHourToken) && parsedHours >= 8
      if (suspiciousClockMatch) {
        result.actual_duration_seconds = null
        result.warnings = [...result.warnings, '辨識到的時長小時數與開播時間相同，可能誤把開始時間當成直播時長；請核對右側「直播時長」欄位。']
      }
      setParsed(result)
      setDurationText(result.actual_duration_seconds === null ? '' : formatDuration(result.actual_duration_seconds))
      setStartText(toLocalDateTimeInput(result.actual_start_at))
    } catch (err) {
      setError(`PDF 解析失敗：${err instanceof Error ? err.message : '請確認檔案是否為有效 PDF。'}`)
      setParsed(blankParsed())
    } finally { setBusy(false) }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!selectedSession) return setError('請選擇對應的直播場次。')
    if (!file) return setError('請先上傳蝦皮直播 PDF 報表。')
    const seconds = parseDurationInput(durationText)
    if (!seconds || seconds <= 0) return setError('請輸入有效的實際直播時長，格式為 HH:MM:SS。')
    if (parsed.sales_amount === null || !Number.isFinite(parsed.sales_amount)) return setError('請確認銷售額欄位。')
    setBusy(true)
    try {
      const finalParsed = { ...parsed, actual_duration_seconds: seconds, actual_start_at: startText ? new Date(startText).toISOString() : null, report_date: startText ? startText.slice(0, 10) : date }
      await onSave(selectedSession, file, finalParsed)
    } catch (err) { setError(err instanceof Error ? err.message : '報表儲存失敗') } finally { setBusy(false) }
  }
  const mismatch = startText && startText.slice(0, 10) !== date
  if (!daySessions.length) return <Modal title="上傳直播報表" onClose={onClose}><div className="empty-state"><CalendarClock size={30} /><b>這一天尚無直播排班</b><p>請先建立直播場次，再將 PDF 報表關聯至指定場次。</p></div><div className="modal-actions"><button className="secondary-button" onClick={onClose}>關閉</button></div></Modal>
  return <Modal title="上傳蝦皮直播報表" subtitle="請先指定同一天的直播場次，解析後確認數據再儲存。" onClose={onClose} wide>
    <form onSubmit={submit} className="form-stack">
      <label>對應直播場次<select value={sessionId} onChange={(e) => setSessionId(e.target.value)} required><option value="">請選擇場次</option>{daySessions.map((s) => <option key={s.id} value={s.id}>{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}｜{getStaffName(s.host_id, staff)}｜小幫手：{getStaffName(s.assistant_id, staff)}</option>)}</select></label>
      {selectedSession && <div className="link-summary"><span className="link-check"><Check size={14} /></span><div><b>{getStaffName(selectedSession.assistant_id, staff)}</b><small>此場次指定小幫手；儲存後會以 PDF 實際直播時長累計其協助工時。</small></div><span className="link-duration">排班 {formatDuration(durationBetween(selectedSession.start_time, selectedSession.end_time))}</span></div>}
      <div className="upload-zone">
        <input id="report-pdf" type="file" accept="application/pdf,.pdf" onChange={(e) => handleFile(e.target.files?.[0])} />
        <label htmlFor="report-pdf"><CloudUpload size={26} /><b>{file ? file.name : '選擇蝦皮直播 PDF 報表'}</b><small>支援 PDF；文字抽取不足時會自動啟用繁體中文 OCR。</small><span className="secondary-button">{file ? '更換 PDF' : '選擇檔案'}</span></label>
      </div>
      {busy && <div className="progress-wrap"><div className="progress-meta"><span>{progressText}</span><b>{progress}%</b></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>}
      {existing && <div className="warning-banner"><AlertTriangle size={16} /><span>此場次已有報表（{existing.file_name || '已上傳檔案'}）。儲存新檔將更新該場次資料，不會重複累加工時。</span></div>}
      {file && !busy && <>
        <div className="section-heading"><div><h3>解析結果確認</h3><p>系統辨識結果需人工確認；你可直接修正下列欄位。</p></div><span className={`parse-pill ${parsed.parse_source}`}>{parsed.parse_source === 'ocr' ? 'OCR 辨識' : parsed.parse_source === 'text' ? '文字層抽取' : '手動輸入'}</span></div>
        {parsed.warnings.length > 0 && <div className="warning-banner"><AlertTriangle size={16} /><span>{parsed.warnings.join(' ')}</span></div>}
        {mismatch && <div className="warning-banner"><AlertTriangle size={16} /><span>報表辨識的直播日期與排班日期不同，請確認是否選對場次。</span></div>}
        <div className="report-edit-grid">
          <label className="important-field">銷售額（NT$）<input type="number" min="0" step="0.01" value={parsed.sales_amount ?? ''} onChange={(e) => update('sales_amount', e.target.value)} /></label>
          <label className="important-field">實際直播時長（HH:MM:SS）<input value={durationText} onChange={(e) => setDurationText(e.target.value)} placeholder="04:00:06" /></label>
          <label className="important-field">直播開始時間<input type="datetime-local" value={startText} onChange={(e) => setStartText(e.target.value)} /></label>
          <label>參與觀看人數<input type="number" min="0" value={parsed.viewers ?? ''} onChange={(e) => update('viewers', e.target.value)} /></label>
          <label>觀看次數<input type="number" min="0" value={parsed.watch_count ?? ''} onChange={(e) => update('watch_count', e.target.value)} /></label>
          <label>平均觀看時長（秒）<input type="number" min="0" value={parsed.avg_watch_seconds ?? ''} onChange={(e) => update('avg_watch_seconds', e.target.value)} /></label>
          <label>訂單總數<input type="number" min="0" value={parsed.orders_count ?? ''} onChange={(e) => update('orders_count', e.target.value)} /></label>
          <label>買家數<input type="number" min="0" value={parsed.buyers_count ?? ''} onChange={(e) => update('buyers_count', e.target.value)} /></label>
          <label>已售商品數<input type="number" min="0" value={parsed.items_sold ?? ''} onChange={(e) => update('items_sold', e.target.value)} /></label>
          <label>評論數<input type="number" min="0" value={parsed.comments_count ?? ''} onChange={(e) => update('comments_count', e.target.value)} /></label>
          <label>加入購物車<input type="number" min="0" value={parsed.cart_add_count ?? ''} onChange={(e) => update('cart_add_count', e.target.value)} /></label>
          <label>分享數<input type="number" min="0" value={parsed.shares_count ?? ''} onChange={(e) => update('shares_count', e.target.value)} /></label>
          <label>按讚數<input type="number" min="0" value={parsed.likes_count ?? ''} onChange={(e) => update('likes_count', e.target.value)} /></label>
        </div>
        <details className="extra-metrics"><summary>更多報表指標（選填）</summary><div className="report-edit-grid">
          <label>最高同時觀看人數<input type="number" min="0" value={parsed.peak_concurrent_viewers ?? ''} onChange={(e) => update('peak_concurrent_viewers', e.target.value)} /></label>
          <label>觀眾總數<input type="number" min="0" value={parsed.unique_viewers ?? ''} onChange={(e) => update('unique_viewers', e.target.value)} /></label>
          <label>已下單轉換率（%）<input type="number" min="0" step="0.01" value={parsed.order_conversion_rate ?? ''} onChange={(e) => update('order_conversion_rate', e.target.value)} /></label>
          <label>商品點擊率（%）<input type="number" min="0" step="0.01" value={parsed.product_click_rate ?? ''} onChange={(e) => update('product_click_rate', e.target.value)} /></label>
          <label>千次觀看交易額（NT$）<input type="number" min="0" step="0.01" value={parsed.sales_per_thousand_views ?? ''} onChange={(e) => update('sales_per_thousand_views', e.target.value)} /></label>
          <label>平均客單價（NT$）<input type="number" min="0" step="0.01" value={parsed.avg_order_value ?? ''} onChange={(e) => update('avg_order_value', e.target.value)} /></label>
        </div></details>
        <details className="raw-text-details"><summary><FileText size={14} /> 查看 PDF 擷取文字（除錯用）</summary><pre>{parsed.raw_text || '目前沒有擷取文字'}</pre></details>
      </>}
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={busy || !file}>{busy ? '處理中…' : '確認數據並儲存'} <Check size={16} /></button></div>
    </form>
  </Modal>
}

function ReportDetailModal({ report, session, staff, onClose, onUpdate, canUpdate }: {
  report: LiveReport; session: LiveSession; staff: StaffMember[]; onClose: () => void; onUpdate: () => void; canUpdate: boolean;
}) {
  const startLabel = report.actual_start_at ? new Date(report.actual_start_at).toLocaleString('zh-TW', { hour12: false }) : '未提供'
  const detailItems = [
    ['參與觀看人數', number(report.viewers)], ['觀看次數', number(report.watch_count)],
    ['平均觀看時長', formatDuration(report.avg_watch_seconds)], ['訂單總數', number(report.orders_count)],
    ['買家數', number(report.buyers_count)], ['已售商品', number(report.items_sold)],
    ['評論數', number(report.comments_count)], ['加入購物車', number(report.cart_add_count)],
    ['按讚數', number(report.likes_count)], ['分享數', number(report.shares_count)],
    ['最高同時觀看', number(report.peak_concurrent_viewers)], ['觀眾總數', number(report.unique_viewers)],
    ['已下單轉換率', report.order_conversion_rate == null ? '—' : `${report.order_conversion_rate}%`],
    ['商品點擊率', report.product_click_rate == null ? '—' : `${report.product_click_rate}%`],
    ['千次觀看交易額', report.sales_per_thousand_views == null ? '—' : money(report.sales_per_thousand_views)],
    ['平均客單價', report.avg_order_value == null ? '—' : money(report.avg_order_value)],
    ['直播蝦幣成本', money(report.live_coins_cost || 0)], ['幸運輪盤成本', money(report.lucky_wheel_cost || 0)],
  ] as const
  return <Modal title="直播報表明細" subtitle="已儲存的蝦皮直播數據與小幫手工時依據。" onClose={onClose} wide>
    <div className="report-detail-head"><div><span className="eyebrow">SHOPEE LIVE REPORT</span><h3>{session.title || '直播場次'}</h3><p>{session.session_date} ・ {session.start_time.slice(0, 5)}–{session.end_time.slice(0, 5)}</p></div><span className="report-saved-pill"><CheckCircle2 size={13} />已匯入</span></div>
    <div className="report-highlight-grid"><div><span>銷售額</span><b>{money(report.sales_amount)}</b></div><div><span>實際直播時長</span><b>{formatDuration(report.actual_duration_seconds)}</b></div><div><span>直播開始時間</span><b>{startLabel}</b></div><div><span>負責小幫手</span><b>{getStaffName(session.assistant_id, staff)}</b></div></div>
    <div className="content-card-heading report-details-title"><div><h3>報表指標</h3><p>未提供或未辨識的欄位會顯示為 0 或 —。</p></div><span className="file-label"><FileText size={13} />{report.file_name || '蝦皮 PDF 報表'}</span></div>
    <div className="report-detail-grid">{detailItems.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>
    <div className="modal-actions"><button className="secondary-button" onClick={onClose}>關閉</button><button className="primary-button" onClick={onUpdate} disabled={!canUpdate}><RefreshCw size={14} />更新此場報表</button></div>
  </Modal>
}

function PerformanceEditModal({ session, report, onClose, onSave }: { session: LiveSession; report?: LiveReport; onClose: () => void; onSave: (session: LiveSession, values: { sales_amount: number; actual_duration_seconds: number; live_coins_cost: number; lucky_wheel_cost: number; sales_adjustment_note: string }) => Promise<void> }) {
  const [sales, setSales] = useState(String(report?.sales_amount ?? report?.reported_sales_amount ?? ''))
  const [duration, setDuration] = useState(formatDuration(report?.actual_duration_seconds ?? 0))
  const [coins, setCoins] = useState(String(report?.live_coins_cost ?? 0))
  const [wheel, setWheel] = useState(String(report?.lucky_wheel_cost ?? 0))
  const [note, setNote] = useState(report?.sales_adjustment_note || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const parseTime = (v: string) => { const m=v.trim().match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/); return m ? Number(m[1])*3600+Number(m[2])*60+Number(m[3]) : null }
  const submit = async (e: FormEvent) => { e.preventDefault(); const seconds=parseTime(duration); const nums=[sales,coins,wheel].map(v=>Number(v)); if(seconds===null||seconds<=0) return setError('直播時數格式請使用 HH:MM:SS，例如 04:00:06。'); if(nums.some(v=>!Number.isFinite(v)||v<0)) return setError('業績及成本必須為大於或等於 0 的數字。'); setBusy(true); setError(''); try { await onSave(session,{sales_amount:nums[0],actual_duration_seconds:seconds,live_coins_cost:nums[1],lucky_wheel_cost:nums[2],sales_adjustment_note:note.trim()}) } catch(err) { setError(err instanceof Error?err.message:'儲存失敗') } finally { setBusy(false) } }
  return <Modal title={report?'編輯直播場次業績':'手動補登場次業績'} subtitle={`${session.session_date}｜${session.title}。PDF 原始銷售額會保留，手動修改只更新實際認列業績。`} onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      {report?.reported_sales_amount !== null && report?.reported_sales_amount !== undefined && <div className="link-summary"><div><b>PDF 原始銷售額</b><small>{money(report.reported_sales_amount)}（保留供核對）</small></div></div>}
      <label>實際認列業績（NT$）<input type="number" min="0" step="0.01" required value={sales} onChange={e=>setSales(e.target.value)} /></label>
      <label>實際直播時數（HH:MM:SS）<input required value={duration} onChange={e=>setDuration(e.target.value)} placeholder="04:00:06" /></label>
      <div className="form-grid"><label>直播蝦幣成本（NT$）<input type="number" min="0" step="0.01" value={coins} onChange={e=>setCoins(e.target.value)} /></label><label>幸運輪盤成本（NT$）<input type="number" min="0" step="0.01" value={wheel} onChange={e=>setWheel(e.target.value)} /></label></div>
      <label>業績修正備註（選填）<textarea rows={3} value={note} onChange={e=>setNote(e.target.value)} placeholder="例如：扣除取消訂單 NT$1,200" /></label>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={busy}><Save size={15}/>{busy?'儲存中…':'儲存修正'}</button></div>
    </form>
  </Modal>
}

function formatBytes(bytes: number) {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / Math.pow(1024, index)).toFixed(index >= 2 ? 2 : 1)} ${units[index]}`
}

function App() {
  const [data, setData] = useState<AppData>(() => isSupabaseConfigured ? EMPTY_DATA : demoData())
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authChecked, setAuthChecked] = useState(!isSupabaseConfigured)
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [page, setPage] = useState<'dashboard' | 'calendar' | 'hours' | 'staff' | 'host-performance' | 'database'>('calendar')
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [selectedDate, setSelectedDate] = useState(() => formatDate(new Date()))
  const [sessionModal, setSessionModal] = useState<{ open: boolean; session?: LiveSession | null; date: string }>({ open: false, date: formatDate(new Date()) })
  const [staffModal, setStaffModal] = useState<{ open: boolean; staff?: StaffMember | null }>({ open: false })
  const [reportModal, setReportModal] = useState<{ open: boolean; date: string; sessionId?: string }>({ open: false, date: formatDate(new Date()) })
  const [detailModal, setDetailModal] = useState<{ report: LiveReport; session: LiveSession } | null>(null)
  const [staffFilter, setStaffFilter] = useState<'all' | StaffType>('all')
  const [staffSearch, setStaffSearch] = useState('')
  const [hoursYear, setHoursYear] = useState(new Date().getFullYear())
  const [performanceMonth, setPerformanceMonth] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const [selectedHostId, setSelectedHostId] = useState('')
  const [performanceEdit, setPerformanceEdit] = useState<{ session: LiveSession; report?: LiveReport } | null>(null)
  const [dbStatus, setDbStatus] = useState<Record<string, unknown> | null>(null)
  const [dbStatusBusy, setDbStatusBusy] = useState(false)
  const [dbStatusError, setDbStatusError] = useState('')
  const [toast, setToast] = useState('')
  const [mobileNav, setMobileNav] = useState(false)
  const [dataLoading, setDataLoading] = useState(false)
  const demoMode = !isSupabaseConfigured
  const role: AppRole = profile?.role || 'viewer'
  const canEdit = demoMode || role === 'admin' || role === 'editor'
  const canManageStaff = demoMode || role === 'admin'

  const notify = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 3200)
  }, [])

  const loadRemoteData = useCallback(async () => {
    const client = supabase
    if (!client) return
    setDataLoading(true)
    try {
      const [staffRes, sessionsRes, reportsRes] = await Promise.all([
        client.from('staff_members').select('*').order('full_name'),
        client.from('livestream_sessions').select('*').order('session_date', { ascending: true }).order('start_time', { ascending: true }),
        client.from('livestream_reports').select('*'),
      ])
      if (staffRes.error) throw staffRes.error
      if (sessionsRes.error) throw sessionsRes.error
      if (reportsRes.error) throw reportsRes.error
      setData({ staff: staffRes.data || [], sessions: sessionsRes.data || [], reports: reportsRes.data || [] })
    } catch (err) {
      notify(`讀取資料失敗：${err instanceof Error ? err.message : '請確認 Supabase 設定與 RLS 權限。'}`)
    } finally { setDataLoading(false) }
  }, [notify])

  useEffect(() => {
    const client = supabase
    if (!client) return
    let alive = true
    const resolveUser = async (user: { id: string; email?: string } | null) => {
      if (!alive) return
      if (!user) { setProfile(null); setData(EMPTY_DATA); setAuthChecked(true); return }
      const { data: p, error } = await client.from('profiles').select('*').eq('user_id', user.id).maybeSingle()
      if (!alive) return
      if (error || !p || !p.is_active) {
        setProfile(p ? { ...p, is_active: false } : { user_id: user.id, email: user.email || '', role: 'viewer', is_active: false })
        setAuthChecked(true)
        return
      }
      setProfile(p as Profile)
      setAuthChecked(true)
      await loadRemoteData()
    }
    client.auth.getSession().then(({ data: sessionData }) => resolveUser(sessionData.session?.user ? { id: sessionData.session.user.id, email: sessionData.session.user.email } : null))
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      // Defer Supabase queries until the auth callback has returned.
      window.setTimeout(() => resolveUser(session?.user ? { id: session.user.id, email: session.user.email } : null), 0)
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [loadRemoteData])

  useEffect(() => {
    const client = supabase
    if (!client || !profile?.is_active) return
    const channel = client.channel('kg-live-schedule-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_members' }, () => { void loadRemoteData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'livestream_sessions' }, () => { void loadRemoteData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'livestream_reports' }, () => { void loadRemoteData() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [profile?.is_active, loadRemoteData])

  useEffect(() => {
    if (demoMode) {
      try { localStorage.setItem(DEMO_KEY, JSON.stringify(data)) } catch { /* Local demo persistence is optional. */ }
    }
  }, [data, demoMode])

  useEffect(() => {
    if (!selectedHostId) {
      const firstHost = data.staff.find((person) => person.staff_type === 'host' || person.staff_type === 'both')
      if (firstHost) setSelectedHostId(firstHost.id)
    }
  }, [data.staff, selectedHostId])

  const login = async (email: string, password: string) => {
    if (!supabase) return
    setLoginBusy(true); setLoginError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setLoginError(error.message)
    setLoginBusy(false)
  }

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut()
    setProfile(null); setData(EMPTY_DATA)
  }

  const saveSession = async (value: Omit<LiveSession, 'id'> & { id?: string }) => {
    if (demoMode) {
      const id = value.id || `demo-session-${Date.now()}`
      setData((old) => ({ ...old, sessions: [...old.sessions.filter((s) => s.id !== id), { ...value, id }] }))
    } else {
      const { error } = await supabase!.from('livestream_sessions').upsert(value).select().single()
      if (error) throw error
      await loadRemoteData()
    }
    setSessionModal({ open: false, date: value.session_date })
    setSelectedDate(value.session_date)
    notify('直播排班已儲存')
  }

  const deleteSession = async (session: LiveSession) => {
    const report = getReport(session.id, data.reports)
    if (demoMode) {
      setData((old) => ({ ...old, sessions: old.sessions.filter((s) => s.id !== session.id), reports: old.reports.filter((r) => r.session_id !== session.id) }))
    } else {
      if (report?.storage_path) await supabase!.storage.from('livestream-reports').remove([report.storage_path])
      const { error } = await supabase!.from('livestream_sessions').delete().eq('id', session.id)
      if (error) throw error
      await loadRemoteData()
    }
    setSessionModal({ open: false, date: session.session_date })
    notify('直播場次已刪除')
  }

  const saveStaff = async (value: Omit<StaffMember, 'id'> & { id?: string }) => {
    if (demoMode) {
      const id = value.id || `demo-staff-${Date.now()}`
      setData((old) => ({ ...old, staff: [...old.staff.filter((s) => s.id !== id), { ...value, id }] }))
    } else {
      const { error } = await supabase!.from('staff_members').upsert(value).select().single()
      if (error) throw error
      await loadRemoteData()
    }
    setStaffModal({ open: false })
    notify(value.id ? '人員資料已更新' : '人員已新增')
  }

  const saveReport = async (session: LiveSession, file: File, parsed: ParsedReport) => {
    const existingReport = getReport(session.id, data.reports)
    const id = existingReport?.id || `report-${session.id}`
    const parsedSales = parsed.sales_amount || 0
    const hasManualSalesOverride = Boolean(existingReport && existingReport.reported_sales_amount !== null && existingReport.reported_sales_amount !== undefined && Number(existingReport.sales_amount) !== Number(existingReport.reported_sales_amount))
    const report: LiveReport = {
      id, session_id: session.id, file_name: sanitizeDatabaseValue(file.name), report_date: parsed.report_date || session.session_date,
      actual_start_at: parsed.actual_start_at, actual_duration_seconds: parsed.actual_duration_seconds || 0,
      sales_amount: hasManualSalesOverride ? existingReport!.sales_amount : parsedSales,
      reported_sales_amount: parsedSales,
      live_coins_cost: existingReport?.live_coins_cost || 0,
      lucky_wheel_cost: existingReport?.lucky_wheel_cost || 0,
      sales_adjustment_note: existingReport?.sales_adjustment_note || '', viewers: parsed.viewers, watch_count: parsed.watch_count,
      avg_watch_seconds: parsed.avg_watch_seconds, orders_count: parsed.orders_count, buyers_count: parsed.buyers_count,
      items_sold: parsed.items_sold, comments_count: parsed.comments_count, cart_add_count: parsed.cart_add_count,
      shares_count: parsed.shares_count, likes_count: parsed.likes_count, peak_concurrent_viewers: parsed.peak_concurrent_viewers,
      unique_viewers: parsed.unique_viewers, order_conversion_rate: parsed.order_conversion_rate,
      product_click_rate: parsed.product_click_rate, sales_per_thousand_views: parsed.sales_per_thousand_views,
      avg_order_value: parsed.avg_order_value, raw_text: sanitizeDatabaseValue(parsed.raw_text || ''),
      parsed_json: sanitizeDatabaseValue({ ...parsed, raw_text: undefined }),
    }
    if (demoMode) {
      setData((old) => ({
        ...old,
        reports: [...old.reports.filter((r) => r.session_id !== session.id), report],
        sessions: old.sessions.map((s) => s.id === session.id ? { ...s, status: 'completed' } : s),
      }))
    } else {
      const storagePath = `${session.id}/report.pdf`
      const { error: uploadError } = await supabase!.storage.from('livestream-reports').upload(storagePath, file, { upsert: true, contentType: 'application/pdf' })
      if (uploadError) throw new Error(`PDF 儲存失敗：${uploadError.message}。請確認已建立 livestream-reports 私有 Storage bucket。`)
      const payload = sanitizeDatabaseValue({ ...report, id: undefined, storage_path: storagePath })
      const { error } = await supabase!.from('livestream_reports').upsert(payload, { onConflict: 'session_id' })
      if (error) throw error
      await supabase!.from('livestream_sessions').update({ status: 'completed' }).eq('id', session.id)
      await loadRemoteData()
    }
    setReportModal({ open: false, date: session.session_date })
    notify('報表已儲存；小幫手實際協助時數已更新')
  }

  const savePerformance = async (session: LiveSession, values: { sales_amount: number; actual_duration_seconds: number; live_coins_cost: number; lucky_wheel_cost: number; sales_adjustment_note: string }) => {
    const existing = getReport(session.id, data.reports)
    const payload = {
      session_id: session.id,
      file_name: existing?.file_name || '手動業績紀錄',
      report_date: existing?.report_date || session.session_date,
      actual_start_at: existing?.actual_start_at || null,
      actual_duration_seconds: values.actual_duration_seconds,
      sales_amount: values.sales_amount,
      reported_sales_amount: existing ? (existing.reported_sales_amount ?? existing.sales_amount) : null,
      live_coins_cost: values.live_coins_cost,
      lucky_wheel_cost: values.lucky_wheel_cost,
      sales_adjustment_note: values.sales_adjustment_note,
      viewers: existing?.viewers ?? null, watch_count: existing?.watch_count ?? null,
      avg_watch_seconds: existing?.avg_watch_seconds ?? null, orders_count: existing?.orders_count ?? null,
      buyers_count: existing?.buyers_count ?? null, items_sold: existing?.items_sold ?? null,
      comments_count: existing?.comments_count ?? null, cart_add_count: existing?.cart_add_count ?? null,
      shares_count: existing?.shares_count ?? null, likes_count: existing?.likes_count ?? null,
      peak_concurrent_viewers: existing?.peak_concurrent_viewers ?? null, unique_viewers: existing?.unique_viewers ?? null,
      order_conversion_rate: existing?.order_conversion_rate ?? null, product_click_rate: existing?.product_click_rate ?? null,
      sales_per_thousand_views: existing?.sales_per_thousand_views ?? null, avg_order_value: existing?.avg_order_value ?? null,
      raw_text: existing?.raw_text ?? '此筆資料由直播主業績總覽手動建立／修正。',
      parsed_json: existing?.parsed_json ?? { source: 'manual-performance-entry' },
    }
    if (demoMode) {
      const next: LiveReport = { ...payload, id: existing?.id || `manual-report-${session.id}` }
      setData((old) => ({ ...old, reports: [...old.reports.filter((r) => r.session_id !== session.id), next] }))
    } else {
      const client = supabase
      if (!client) throw new Error('Supabase 尚未連線。')
      const { error } = await client.from('livestream_reports').upsert(sanitizeDatabaseValue(payload), { onConflict: 'session_id' })
      if (error) throw error
      await loadRemoteData()
    }
    setPerformanceEdit(null)
    notify('直播主場次業績與成本已更新')
  }

  const loadDatabaseStatus = async () => {
    setDbStatusBusy(true); setDbStatusError('')
    try {
      if (demoMode) {
        setDbStatus({ database_size_bytes: null, storage_size_bytes: null, storage_file_count: 0, staff_count: data.staff.length, session_count: data.sessions.length, report_count: data.reports.length, profile_count: 0, checked_at: new Date().toISOString(), demo_mode: true })
      } else {
        const client = supabase
        if (!client) throw new Error('Supabase 尚未連線。')
        const { data: result, error } = await client.rpc('kg_live_system_status')
        if (error) throw error
        setDbStatus(result as Record<string, unknown>)
      }
    } catch (err) { setDbStatusError(err instanceof Error ? err.message : '無法取得資料庫狀態，請先執行資料庫升級 SQL。') }
    finally { setDbStatusBusy(false) }
  }

  const sessionsForDay = useCallback((date: string) => data.sessions.filter((s) => s.session_date === date && s.status !== 'cancelled').sort((a, b) => a.start_time.localeCompare(b.start_time)), [data.sessions])
  const currentMonthSessions = useMemo(() => data.sessions.filter((s) => s.session_date.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`) && s.status !== 'cancelled'), [data.sessions, month])
  const currentMonthReports = useMemo(() => data.reports.filter((r) => currentMonthSessions.some((s) => s.id === r.session_id)), [data.reports, currentMonthSessions])
  const monthSales = currentMonthReports.reduce((sum, report) => sum + (report.sales_amount || 0), 0)
  const monthActualSeconds = currentMonthReports.reduce((sum, report) => sum + (report.actual_duration_seconds || 0), 0)
  const monthPlannedSeconds = currentMonthSessions.reduce((sum, s) => sum + durationBetween(s.start_time, s.end_time), 0)

  const helperStats = useMemo(() => {
    const rows = data.staff.filter((s) => s.staff_type === 'assistant' || s.staff_type === 'both' || data.sessions.some((session) => session.assistant_id === s.id)).map((person) => {
      const assignments = data.sessions.filter((s) => s.assistant_id === person.id && s.session_date.startsWith(String(hoursYear)) && s.status !== 'cancelled')
      const reportRows = assignments.map((s) => getReport(s.id, data.reports)).filter(Boolean) as LiveReport[]
      const actualSeconds = reportRows.reduce((sum, r) => sum + (r.actual_duration_seconds || 0), 0)
      const plannedSeconds = assignments.reduce((sum, s) => sum + durationBetween(s.start_time, s.end_time), 0)
      const sales = reportRows.reduce((sum, r) => sum + (r.sales_amount || 0), 0)
      return { person, assignments, actualSeconds, plannedSeconds, sales, completedCount: reportRows.length, reportCount: reportRows.length }
    }).sort((a, b) => b.actualSeconds - a.actualSeconds)
    return rows
  }, [data.staff, data.sessions, data.reports, hoursYear])
  const totalHelperSeconds = helperStats.reduce((sum, item) => sum + item.actualSeconds, 0)
  const totalReportCount = helperStats.reduce((sum, item) => sum + item.reportCount, 0)

  useEffect(() => { if (page === 'database') void loadDatabaseStatus() }, [page])

  const calendarCells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    const offset = (first.getDay() + 6) % 7
    const count = Math.ceil((offset + days) / 7) * 7
    return Array.from({ length: count }, (_, i) => {
      const day = i - offset + 1
      const date = new Date(month.getFullYear(), month.getMonth(), day)
      return { date, inMonth: day >= 1 && day <= days, key: formatDate(date) }
    })
  }, [month])

  const changeMonth = (delta: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1)
    setMonth(next)
    setSelectedDate(formatDate(next))
  }
  const goToday = () => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelectedDate(formatDate(d)) }

  const exportHours = () => {
    const rows = [['小幫手', '年度', '排班場次', '已上傳報表場次', '排班時數', '實際協助時數', '對應直播銷售額']]
    helperStats.forEach((item) => rows.push([item.person.full_name, String(hoursYear), String(item.assignments.length), String(item.reportCount), (item.plannedSeconds / 3600).toFixed(2), (item.actualSeconds / 3600).toFixed(2), String(item.sales)]))
    const csv = '\uFEFF' + rows.map((row) => row.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a'); a.href = url; a.download = `小幫手工時統計_${hoursYear}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  const navItems = [
    { id: 'calendar', label: '直播排班月曆', icon: CalendarDays },
    { id: 'dashboard', label: '營運總覽', icon: LayoutDashboard },
    { id: 'hours', label: '小幫手工時', icon: Clock3 },
    { id: 'staff', label: '人員管理', icon: Users },
    { id: 'host-performance', label: '直播主業績總覽', icon: TrendingUp },
    { id: 'database', label: '資料庫狀態', icon: Database },
  ] as const

  if (!authChecked && !demoMode) return <div className="loading-screen"><div className="loading-mark">KG</div><span>正在連線資料庫…</span></div>
  if (!demoMode && !profile) return <LoginScreen onLogin={login} busy={loginBusy} error={loginError} />
  if (!demoMode && profile && !profile.is_active) return <div className="login-page"><div className="account-disabled"><ShieldCheck size={34} /><h2>帳號尚未啟用</h2><p>此帳號已登入，但尚未取得系統權限。請管理員在 Supabase profiles 資料表啟用此帳號。</p><button className="secondary-button" onClick={signOut}>登出</button></div></div>

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand"><div className="brand-icon">KG</div><div><b>KG LIVE</b><small>管理控制中心</small></div><button className="mobile-close" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
        <div className="workspace-chip"><span className="workspace-dot" />卡雅仕 KG <ChevronDown size={14} /></div>
        <div className="nav-caption">工作區</div>
        <nav className="main-nav">{navItems.filter((item) => item.id !== 'database' || role === 'admin').map((item) => { const I = item.icon; return <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setMobileNav(false) }}><I size={18} /><span>{item.label}</span>{item.id === 'calendar' && <span className="nav-count">{currentMonthSessions.length}</span>}</button> })}</nav>
        <div className="sidebar-bottom"><div className="sidebar-tip"><Sparkles size={16} /><b>排班小提醒</b><p>上傳每一場直播報表後，實際時數才會納入小幫手工時統計。</p></div><div className="profile-mini"><div className="profile-avatar">{demoMode ? 'D' : (profile?.email?.[0] || 'U').toUpperCase()}</div><div className="profile-mini-copy"><b>{demoMode ? '示範預覽模式' : profile?.email}</b><small>{demoMode ? '本機資料' : role === 'admin' ? '系統管理員' : role === 'editor' ? '排班編輯者' : '唯讀人員'}</small></div>{!demoMode && <IconButton title="登出" onClick={signOut}><LogOut size={16} /></IconButton>}</div></div>
      </aside>
      {mobileNav && <div className="mobile-shade" onClick={() => setMobileNav(false)} />}
      <main className="main-area">
        <header className="topbar"><div className="topbar-left"><button className="mobile-menu" onClick={() => setMobileNav(true)}><Menu size={21} /></button><div className="breadcrumb">工作區 <span>/</span> <b>{navItems.find((i) => i.id === page)?.label}</b></div></div><div className="topbar-right">{demoMode ? <span className="demo-chip"><span />示範模式</span> : <span className="connected-chip"><span />資料庫已連線</span>}<button className="avatar-button" title="使用者帳戶">{demoMode ? 'D' : (profile?.email?.[0] || 'U').toUpperCase()}</button></div></header>
        <div className="page-content">
          {demoMode && <div className="demo-banner"><Sparkles size={15} /><span>目前為示範模式：變更會儲存在此瀏覽器。完成 Supabase 設定後，資料才會同步至公司資料庫。</span><button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>了解設定</button></div>}
          {page === 'calendar' && <>
            <div className="page-heading"><div><span className="eyebrow">SCHEDULE PLANNER</span><h1>直播排班月曆</h1><p>用月曆掌握每日直播安排、人員配置與報表進度。</p></div><div className="heading-actions"><button className="secondary-button" onClick={() => setReportModal({ open: true, date: selectedDate })} disabled={!canEdit}><CloudUpload size={16} />上傳當日報表</button><button className="primary-button" onClick={() => setSessionModal({ open: true, date: selectedDate })} disabled={!canEdit}><Plus size={17} />新增直播場次</button></div></div>
            <div className="calendar-toolbar"><div className="month-switch"><button className="calendar-arrow" onClick={() => changeMonth(-1)}><ArrowLeft size={17} /></button><label className="calendar-year-wrap"><select className="calendar-year-select" aria-label="選擇年份" value={month.getFullYear()} onChange={(e) => { const next = new Date(Number(e.target.value), month.getMonth(), 1); setMonth(next); setSelectedDate(formatDate(next)) }}>{Array.from({ length: 101 }, (_, i) => 2000 + i).map((year) => <option key={year} value={year}>{year}</option>)}</select><span>年</span></label><select className="calendar-month-select" aria-label="選擇月份" value={month.getMonth()} onChange={(e) => { const next = new Date(month.getFullYear(), Number(e.target.value), 1); setMonth(next); setSelectedDate(formatDate(next)) }}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i + 1} 月</option>)}</select><button className="calendar-arrow" onClick={() => changeMonth(1)}><ArrowRight size={17} /></button><button className="today-button" onClick={goToday}>今天</button></div><div className="calendar-legend"><span><i className="legend-dot host-dot" />直播主</span><span><i className="legend-dot helper-dot" />小幫手</span><span><i className="legend-dot report-dot" />已上傳報表</span></div></div>
            <div className="calendar-layout"><section className="calendar-card"><div className="calendar-weekdays">{['週一', '週二', '週三', '週四', '週五', '週六', '週日'].map((d) => <div key={d}>{d}</div>)}</div><div className="calendar-grid">{calendarCells.map((cell) => {
              const daySessions = sessionsForDay(cell.key)
              const selected = selectedDate === cell.key
              const today = formatDate(new Date()) === cell.key
              return <button key={cell.key} className={`calendar-day ${cell.inMonth ? '' : 'outside'} ${selected ? 'selected' : ''} ${today ? 'is-today' : ''}`} onClick={() => setSelectedDate(cell.key)}>
                <span className="day-number">{cell.date.getDate()}{today && <i>今</i>}</span>
                <span className="day-events">{daySessions.slice(0, 3).map((s) => {
                  const report = getReport(s.id, data.reports)
                  const host = data.staff.find((p) => p.id === s.host_id)
                  return <span key={s.id} className={`calendar-event ${report ? 'has-report' : ''}`} onClick={(e) => { e.stopPropagation(); setSelectedDate(cell.key); if (canEdit) setSessionModal({ open: true, session: s, date: cell.key }) }}><i style={{ background: host?.color || '#8291ad' }} />{s.start_time.slice(0, 5)} {getStaffName(s.host_id, data.staff)}{report && <CheckCircle2 size={10} />}</span>
                })}{daySessions.length > 3 && <span className="more-events">+{daySessions.length - 3} 場</span>}</span>
                {daySessions.length > 0 && <span className="day-count">{daySessions.length}</span>}
              </button>
            })}</div><div className="calendar-foot"><span><b>{currentMonthSessions.length}</b> 場已排定直播</span><span><b>{currentMonthReports.length}</b> 場已完成報表</span></div></section>
            <aside className="day-panel"><div className="day-panel-header"><div><span className="eyebrow">DAILY AGENDA</span><h3>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' })}</h3><small>{selectedDate}</small></div><button className="round-add" title="新增此日場次" onClick={() => setSessionModal({ open: true, date: selectedDate })} disabled={!canEdit}><Plus size={17} /></button></div>
              <div className="day-panel-actions"><button className="secondary-button small" onClick={() => setReportModal({ open: true, date: selectedDate })} disabled={!canEdit}><CloudUpload size={14} />上傳 PDF</button><button className="primary-button small" onClick={() => setSessionModal({ open: true, date: selectedDate })} disabled={!canEdit}><Plus size={14} />新增場次</button></div>
              <div className="agenda-list">{sessionsForDay(selectedDate).length === 0 ? <div className="empty-agenda"><CalendarDays size={28} /><b>當日尚無直播安排</b><span>新增場次，開始建立每日班表。</span></div> : sessionsForDay(selectedDate).map((s) => {
                const report = getReport(s.id, data.reports)
                const host = data.staff.find((p) => p.id === s.host_id)
                return <article className="agenda-card" key={s.id}><div className="agenda-time"><b>{s.start_time.slice(0, 5)}</b><span>{s.end_time.slice(0, 5)}</span></div><div className="agenda-card-main"><div className="agenda-title-row"><b>{s.title || '直播場次'}</b><span className={`status-pill status-${s.status}`}>{s.status === 'completed' ? '已完成' : s.status === 'live' ? '直播中' : s.status === 'cancelled' ? '已取消' : '已排定'}</span></div><div className="person-line"><span className="person-dot" style={{ background: host?.color }} /><span>直播主：{getStaffName(s.host_id, data.staff)}</span></div><div className="person-line"><span className="person-dot helper" /><span>小幫手：{getStaffName(s.assistant_id, data.staff)}</span></div><div className="agenda-card-footer"><span>{formatDuration(durationBetween(s.start_time, s.end_time))} 排班</span>{report ? <span className="report-ok"><CheckCircle2 size={12} />報表已上傳</span> : <span className="report-pending">待上傳報表</span>}</div><div className="agenda-actions">{report && <button onClick={() => setDetailModal({ report, session: s })}><FileText size={13} />查看數據</button>}<button onClick={() => setSessionModal({ open: true, session: s, date: selectedDate })} disabled={!canEdit}><Pencil size={13} />編輯</button><button onClick={() => setReportModal({ open: true, date: selectedDate, sessionId: s.id })} disabled={!canEdit}><CloudUpload size={13} />{report ? '更新報表' : '上傳報表'}</button></div></div></article>
              })}</div>
              {sessionsForDay(selectedDate).length > 0 && <div className="day-summary"><div><span>當日排班</span><b>{sessionsForDay(selectedDate).length} 場</b></div><div><span>報表完成</span><b>{sessionsForDay(selectedDate).filter((s) => getReport(s.id, data.reports)).length} 場</b></div></div>}
            </aside></div>
          </>}

          {page === 'dashboard' && <>
            <div className="page-heading"><div><span className="eyebrow">BUSINESS OVERVIEW</span><h1>營運總覽</h1><p>快速掌握本月直播排程、銷售成果與實際開播時數。</p></div><button className="secondary-button" onClick={loadRemoteData} disabled={demoMode || dataLoading}><RefreshCw size={15} className={dataLoading ? 'spin' : ''} />重新整理</button></div>
            <div className="dashboard-month-select"><span>統計月份</span><button className="calendar-arrow" onClick={() => changeMonth(-1)}><ArrowLeft size={16} /></button><b>{monthName(month.getFullYear(), month.getMonth())}</b><button className="calendar-arrow" onClick={() => changeMonth(1)}><ArrowRight size={16} /></button></div>
            <div className="metrics-grid"><MetricCard label="本月直播銷售額" value={money(monthSales)} note={`${currentMonthReports.length} 場已匯入報表`} icon={<Wallet size={19} />} accent="violet" /><MetricCard label="本月排班場次" value={`${currentMonthSessions.length} 場`} note={`${currentMonthSessions.filter((s) => s.status === 'planned').length} 場尚未完成`} icon={<CalendarDays size={19} />} accent="blue" /><MetricCard label="實際直播時數" value={`${(monthActualSeconds / 3600).toFixed(1)} 小時`} note={`排班 ${ (monthPlannedSeconds / 3600).toFixed(1) } 小時`} icon={<Clock3 size={19} />} accent="green" /><MetricCard label="平均單場銷售額" value={money(currentMonthReports.length ? monthSales / currentMonthReports.length : 0)} note="以已上傳報表場次計算" icon={<BarChart3 size={19} />} accent="orange" /></div>
            <div className="dashboard-columns"><section className="content-card"><div className="content-card-heading"><div><h3>近期直播場次</h3><p>依日期與開播時間排序</p></div><button className="text-button" onClick={() => setPage('calendar')}>查看月曆 <ArrowRight size={14} /></button></div><div className="recent-list">{data.sessions.filter((s) => s.status !== 'cancelled').slice().sort((a, b) => (a.session_date + a.start_time).localeCompare(b.session_date + b.start_time)).slice(-6).reverse().map((s) => <div key={s.id} className="recent-row"><div className="recent-date"><b>{Number(s.session_date.slice(8, 10))}</b><span>{new Date(`${s.session_date}T12:00:00`).toLocaleDateString('zh-TW', { month: 'short' })}</span></div><div className="recent-detail"><b>{s.title || '直播場次'}</b><span>{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)} ・ {getStaffName(s.host_id, data.staff)}</span></div><div className="recent-helper">小幫手 <b>{getStaffName(s.assistant_id, data.staff)}</b></div><span className={`status-pill status-${s.status}`}>{s.status === 'completed' ? '已完成' : s.status === 'live' ? '直播中' : '已排定'}</span></div>)}{data.sessions.length === 0 && <div className="empty-state compact">尚未建立直播場次</div>}</div></section>
              <section className="content-card"><div className="content-card-heading"><div><h3>小幫手實際工時排行</h3><p>{hoursYear} 年度累計</p></div><button className="text-button" onClick={() => setPage('hours')}>完整統計 <ArrowRight size={14} /></button></div><div className="ranking-list">{helperStats.slice(0, 5).map((item, index) => <div className="ranking-row" key={item.person.id}><span className="ranking-index">{String(index + 1).padStart(2, '0')}</span><span className="ranking-avatar" style={{ background: item.person.color }}>{item.person.full_name.slice(0, 1)}</span><div className="ranking-name"><b>{item.person.full_name}</b><div className="ranking-bar"><i style={{ width: `${totalHelperSeconds ? item.actualSeconds / Math.max(...helperStats.map((x) => x.actualSeconds), 1) * 100 : 0}%`, background: item.person.color }} /></div></div><strong>{(item.actualSeconds / 3600).toFixed(1)}h</strong></div>)}{helperStats.length === 0 && <div className="empty-state compact">尚未建立小幫手資料</div>}</div></section></div>
            <section className="content-card data-source-card"><div className="source-icon"><FileText size={20} /></div><div><h3>直播數據匯入</h3><p>每場直播結束後，於月曆指定場次上傳蝦皮 PDF。系統會擷取銷售額、直播時長、觀看與互動數據；確認後更新當場數據與小幫手實際工時。</p></div><button className="secondary-button" onClick={() => { setPage('calendar'); setReportModal({ open: true, date: selectedDate }) }} disabled={!canEdit}>前往上傳 <ArrowRight size={15} /></button></section>
          </>}

          {page === 'hours' && <>
            <div className="page-heading"><div><span className="eyebrow">ASSISTANT PERFORMANCE</span><h1>小幫手工時統計</h1><p>工時依各場次已上傳 PDF 的實際直播時長計算；未上傳報表的場次不計入實際時數。</p></div><div className="heading-actions"><select className="year-select" value={hoursYear} onChange={(e) => setHoursYear(Number(e.target.value))}>{Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i).map((y) => <option key={y} value={y}>{y} 年</option>)}</select><button className="secondary-button" onClick={exportHours}><ArrowDownToLine size={16} />匯出 CSV</button></div></div>
            <div className="metrics-grid hours-metrics"><MetricCard label="年度實際協助時數" value={`${(totalHelperSeconds / 3600).toFixed(2)} 小時`} note="依 PDF 實際直播時長累計" icon={<Clock3 size={19} />} accent="green" /><MetricCard label="已完成報表場次" value={`${totalReportCount} 場`} note="已成功關聯至小幫手" icon={<CheckCircle2 size={19} />} accent="blue" /><MetricCard label="小幫手人數" value={`${helperStats.length} 位`} note="包含啟用與停用歷史人員" icon={<Users size={19} />} accent="violet" /></div>
            <section className="content-card hours-table-card"><div className="content-card-heading"><div><h3>人員年度工時明細</h3><p>排班工時與實際工時分開呈現，方便核對差異。</p></div><span className="table-year-chip">{hoursYear} 年度</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>小幫手</th><th>排班場次</th><th>已匯入報表</th><th>排班時數</th><th>實際協助時數</th><th>差異</th><th>對應直播銷售額</th></tr></thead><tbody>{helperStats.map((item) => <tr key={item.person.id}><td><div className="table-person"><span style={{ background: item.person.color }}>{item.person.full_name.slice(0, 1)}</span><b>{item.person.full_name}</b></div></td><td>{item.assignments.length}</td><td>{item.reportCount}</td><td>{(item.plannedSeconds / 3600).toFixed(2)} h</td><td><b className="actual-hours">{(item.actualSeconds / 3600).toFixed(2)} h</b></td><td><span className="difference-chip">{((item.actualSeconds - item.plannedSeconds) / 3600) > 0 ? '+' : ''}{((item.actualSeconds - item.plannedSeconds) / 3600).toFixed(2)} h</span></td><td>{money(item.sales)}</td></tr>)}</tbody></table>{helperStats.length === 0 && <div className="empty-state"><Users size={28} /><b>尚無小幫手資料</b><p>先到人員管理新增小幫手，再安排直播場次。</p></div>}</div></section>
            <section className="content-card calculation-note"><div className="note-icon"><CircleHelp size={19} /></div><div><b>工時計算方式</b><p>每場直播只會關聯一位小幫手。系統以報表中的「觀看時長／直播時長」作為該場實際協助時數，累計至該場次排定的小幫手名下。重新上傳同一場次的 PDF 會更新原紀錄，不會重複加總。若 PDF 未能辨識時長，請在上傳確認畫面手動補正。</p></div></section>
          </>}

          {page === 'host-performance' && <>
            <div className="page-heading"><div><span className="eyebrow">HOST PERFORMANCE</span><h1>直播主業績總覽</h1><p>依直播主及月份彙整每場直播實際業績、直播時數與蝦幣／幸運輪盤成本；可手動修正取消訂單後的認列業績。</p></div><label className="performance-month-label">統計月份<input type="month" value={performanceMonth} onChange={(e) => setPerformanceMonth(e.target.value)} /></label></div>
            <div className="host-tabs">{data.staff.filter((p) => p.staff_type === 'host' || p.staff_type === 'both').map((host) => <button key={host.id} className={selectedHostId === host.id ? 'active' : ''} onClick={() => setSelectedHostId(host.id)}><span style={{ background: host.color }}>{host.full_name.slice(0,1)}</span>{host.full_name}</button>)}</div>
            {(() => {
              const hosts = data.staff.filter((p) => p.staff_type === 'host' || p.staff_type === 'both')
              const hostId = hosts.some((h) => h.id === selectedHostId) ? selectedHostId : hosts[0]?.id || ''
              const host = hosts.find((h) => h.id === hostId)
              const rows = data.sessions.filter((session) => session.host_id === hostId && session.session_date.startsWith(performanceMonth) && session.status !== 'cancelled').sort((a,b) => (a.session_date+a.start_time).localeCompare(b.session_date+b.start_time))
              const reportRows = rows.map((session) => ({ session, report: getReport(session.id, data.reports) }))
              const totalSales = reportRows.reduce((sum, row) => sum + (row.report?.sales_amount || 0), 0)
              const totalSeconds = reportRows.reduce((sum, row) => sum + (row.report?.actual_duration_seconds || 0), 0)
              const totalCoins = reportRows.reduce((sum, row) => sum + (row.report?.live_coins_cost || 0), 0)
              const totalWheel = reportRows.reduce((sum, row) => sum + (row.report?.lucky_wheel_cost || 0), 0)
              const totalCosts = totalCoins + totalWheel
              return <>
                {!host && <div className="empty-state"><Users size={28}/><b>尚未建立直播主</b><p>請先到人員管理新增直播主。</p></div>}
                {host && <>
                  <div className="host-total-heading"><div><span className="eyebrow">{host.full_name} · MONTHLY TOTAL</span><h2>{host.full_name}｜{performanceMonth.replace('-', ' 年 ')} 月</h2></div><span className="host-session-count">{rows.length} 場排班</span></div>
                  <div className="metrics-grid host-metrics"><MetricCard label="Total 實際認列業績" value={money(totalSales)} note="可手動修正取消訂單後金額" icon={<Wallet size={18}/>} accent="violet"/><MetricCard label="Total 實際直播時數" value={`${(totalSeconds/3600).toFixed(2)} 小時`} note="以各場報表實際時長累計" icon={<Clock3 size={18}/>} accent="green"/><MetricCard label="直播蝦幣成本" value={money(totalCoins)} note="人工登錄蝦皮直播廣告成本" icon={<Coins size={18}/>} accent="orange"/><MetricCard label="幸運輪盤成本" value={money(totalWheel)} note="人工登錄活動成本" icon={<CircleDollarSign size={18}/>} accent="blue"/></div>
                  <div className="host-net-strip"><div><span>廣告相關總成本</span><b>{money(totalCosts)}</b></div><div><span>扣除蝦幣及幸運輪盤後</span><b>{money(totalSales-totalCosts)}</b></div><small>此處僅扣除本頁登錄的兩項成本，未包含平台費、商品成本及其他營運費用。</small></div>
                  <section className="content-card host-performance-card"><div className="content-card-heading"><div><h3>每場直播業績明細</h3><p>點選編輯可調整實際業績、直播時數及兩項成本；未上傳 PDF 的場次亦可手動建立紀錄。</p></div><span className="table-year-chip">{reportRows.filter(r=>r.report).length} / {rows.length} 場有數據</span></div>
                    <div className="table-scroll"><table className="data-table performance-table"><thead><tr><th>日期／場次</th><th>小幫手</th><th>PDF 原始銷售額</th><th>實際認列業績</th><th>實際直播時數</th><th>直播蝦幣</th><th>幸運輪盤</th><th>成本合計</th><th>操作</th></tr></thead><tbody>
                    {reportRows.map(({session,report}) => <tr key={session.id}><td><b>{session.session_date}</b><small className="table-subline">{session.start_time.slice(0,5)}–{session.end_time.slice(0,5)} · {session.title}</small></td><td>{getStaffName(session.assistant_id,data.staff)}</td><td>{report?.reported_sales_amount !== null && report?.reported_sales_amount !== undefined ? money(report.reported_sales_amount) : '—'}</td><td><b className="actual-hours">{report ? money(report.sales_amount) : '尚未登錄'}</b></td><td>{report ? formatDuration(report.actual_duration_seconds) : '—'}</td><td>{money(report?.live_coins_cost || 0)}</td><td>{money(report?.lucky_wheel_cost || 0)}</td><td>{money((report?.live_coins_cost || 0)+(report?.lucky_wheel_cost || 0))}</td><td><button className="secondary-button small" disabled={!canEdit} onClick={() => setPerformanceEdit({session,report})}><Pencil size={13}/>{report ? '編輯' : '補登'}</button></td></tr>)}
                    {rows.length===0 && <tr><td colSpan={9}><div className="empty-state compact">此直播主本月尚無直播場次。</div></td></tr>}
                    </tbody><tfoot><tr><th>Total</th><th>—</th><th>{money(reportRows.reduce((sum,r)=>sum+(r.report?.reported_sales_amount ?? 0),0))}</th><th>{money(totalSales)}</th><th>{formatDuration(totalSeconds)}</th><th>{money(totalCoins)}</th><th>{money(totalWheel)}</th><th>{money(totalCosts)}</th><th /></tr></tfoot></table></div>
                  </section>
                  {!canEdit && <div className="permission-note"><ShieldCheck size={15}/>目前帳號只有檢視權限，無法修改業績及成本。</div>}
                </>}
              </>
            })()}
          </>}

          {page === 'database' && <>
            <div className="page-heading"><div><span className="eyebrow">DATABASE HEALTH</span><h1>資料庫用量與狀態</h1><p>檢視 Supabase 資料庫大小、PDF 儲存用量及 KG LIVE 主要資料筆數。</p></div><button className="secondary-button" onClick={loadDatabaseStatus} disabled={dbStatusBusy}><RefreshCw size={15} className={dbStatusBusy?'spin':''}/>重新檢查</button></div>
            {dbStatusError && <div className="warning-banner"><AlertTriangle size={16}/><span>{dbStatusError} 請先在 Supabase SQL Editor 執行本次更新包內的 migration 檔。</span></div>}
            {dbStatusBusy && <div className="content-card empty-state"><RefreshCw className="spin"/><b>正在讀取資料庫狀態…</b></div>}
            {dbStatus && !dbStatusBusy && <>
              <div className="metrics-grid host-metrics"><MetricCard label="PostgreSQL 資料庫用量" value={formatBytes(Number(dbStatus.database_size_bytes)||0)} note="整個 Supabase database 大小" icon={<Database size={18}/>} accent="violet"/><MetricCard label="PDF Storage 用量" value={formatBytes(Number(dbStatus.storage_size_bytes)||0)} note={`${Number(dbStatus.storage_file_count)||0} 個檔案`} icon={<HardDrive size={18}/>} accent="green"/><MetricCard label="直播場次" value={number(Number(dbStatus.session_count)||0)} note="livestream_sessions" icon={<CalendarDays size={18}/>} accent="blue"/><MetricCard label="直播報表" value={number(Number(dbStatus.report_count)||0)} note="livestream_reports" icon={<FileText size={18}/>} accent="orange"/></div>
              <section className="content-card database-detail-card"><div className="content-card-heading"><div><h3>資料庫資源明細</h3><p>以下為本次檢查時間取得的統計快照。</p></div><span className="connected-chip">{dbStatus.demo_mode?'示範資料':'Supabase 已連線'}</span></div><div className="database-stat-grid"><div><span>人員資料</span><b>{number(Number(dbStatus.staff_count)||0)} 筆</b></div><div><span>使用者帳號</span><b>{number(Number(dbStatus.profile_count)||0)} 個</b></div><div><span>PDF 檔案</span><b>{number(Number(dbStatus.storage_file_count)||0)} 個</b></div><div><span>Storage 用量</span><b>{formatBytes(Number(dbStatus.storage_size_bytes)||0)}</b></div><div><span>最後檢查時間</span><b>{dbStatus.checked_at ? new Date(String(dbStatus.checked_at)).toLocaleString('zh-TW') : '—'}</b></div><div><span>系統模式</span><b>{dbStatus.demo_mode?'本機示範':'正式雲端資料庫'}</b></div></div></section>
            </>}
            {!dbStatus && !dbStatusBusy && !dbStatusError && <div className="content-card empty-state"><Database size={30}/><b>尚未取得資料庫狀態</b><p>點選重新檢查取得最新統計。</p></div>}
            <section className="content-card calculation-note"><div className="note-icon"><CircleHelp size={19}/></div><div><b>用量說明</b><p>資料庫大小為 PostgreSQL database 實際大小；Storage 用量依 livestream-reports bucket 物件大小加總。此頁是用量監測，不會顯示 Supabase 帳單或整個 Organization 的其他 Project 用量。</p></div></section>
          </>}

          {page === 'staff' && <>
            <div className="page-heading"><div><span className="eyebrow">TEAM DIRECTORY</span><h1>人員管理</h1><p>集中維護直播主與小幫手名單，停用人員不影響歷史排班及工時記錄。</p></div><button className="primary-button" onClick={() => setStaffModal({ open: true })} disabled={!canManageStaff}><Plus size={17} />新增人員</button></div>
            <div className="staff-toolbar"><div className="search-field"><Search size={16} /><input value={staffSearch} onChange={(e) => setStaffSearch(e.target.value)} placeholder="搜尋人員姓名…" /></div><div className="filter-tabs"><button className={staffFilter === 'all' ? 'active' : ''} onClick={() => setStaffFilter('all')}><Filter size={14} />全部</button><button className={staffFilter === 'host' ? 'active' : ''} onClick={() => setStaffFilter('host')}>直播主</button><button className={staffFilter === 'assistant' ? 'active' : ''} onClick={() => setStaffFilter('assistant')}>小幫手</button></div></div>
            <div className="staff-grid">{data.staff.filter((s) => (staffFilter === 'all' || s.staff_type === staffFilter || s.staff_type === 'both') && s.full_name.toLowerCase().includes(staffSearch.toLowerCase())).map((person) => {
              const hosted = data.sessions.filter((s) => s.host_id === person.id).length
              const helped = data.sessions.filter((s) => s.assistant_id === person.id).length
              const stats = helperStats.find((h) => h.person.id === person.id)
              return <article className={`staff-card ${!person.is_active ? 'inactive' : ''}`} key={person.id}><div className="staff-card-top"><span className="staff-avatar" style={{ background: person.color }}>{person.full_name.slice(0, 1)}</span><span className={`staff-active ${person.is_active ? 'on' : 'off'}`}>{person.is_active ? '啟用中' : '已停用'}</span><button className="icon-button" title="編輯人員" aria-label="編輯人員" disabled={!canManageStaff} onClick={() => setStaffModal({ open: true, staff: person })}><Pencil size={15} /></button></div><h3>{person.full_name}</h3><span className="staff-role">{person.staff_type === 'both' ? '直播主＋小幫手' : person.staff_type === 'host' ? '直播主' : '小幫手'}</span><div className="staff-stats"><div><span>擔任直播主</span><b>{hosted} 場</b></div><div><span>擔任小幫手</span><b>{helped} 場</b></div></div>{stats && <div className="staff-hours"><Clock3 size={14} /><span>年度實際協助時數</span><b>{(stats.actualSeconds / 3600).toFixed(2)} h</b></div>}{person.notes && <p className="staff-note">{person.notes}</p>}</article>
            })}{data.staff.filter((s) => (staffFilter === 'all' || s.staff_type === staffFilter || s.staff_type === 'both') && s.full_name.toLowerCase().includes(staffSearch.toLowerCase())).length === 0 && <div className="empty-state staff-empty"><Users size={30} /><b>找不到符合條件的人員</b><p>調整搜尋條件，或新增人員。</p></div>}</div>
            {!canManageStaff && <div className="permission-note"><ShieldCheck size={15} />目前帳號沒有修改人員名單的權限，請聯絡系統管理員。</div>}
          </>}
        </div>
        <footer className="app-footer"><span>KG LIVE · 直播排班管理系統</span><span>{demoMode ? 'Local Demo' : 'Supabase Connected'} · v2.0.0</span></footer>
      </main>
      {sessionModal.open && <SessionModal session={sessionModal.session} date={sessionModal.date} staff={data.staff} sessions={data.sessions} onClose={() => setSessionModal({ open: false, date: selectedDate })} onSave={saveSession} onDelete={deleteSession} canDelete={role === 'admin' || demoMode} />}
      {staffModal.open && <StaffModal staff={staffModal.staff} onClose={() => setStaffModal({ open: false })} onSave={saveStaff} />}
      {reportModal.open && <ReportImportModal date={reportModal.date} sessions={data.sessions} staff={data.staff} reports={data.reports} initialSessionId={reportModal.sessionId} onClose={() => setReportModal({ open: false, date: selectedDate })} onSave={saveReport} />}
      {performanceEdit && <PerformanceEditModal session={performanceEdit.session} report={performanceEdit.report} onClose={() => setPerformanceEdit(null)} onSave={savePerformance} />}
      {detailModal && <ReportDetailModal report={detailModal.report} session={detailModal.session} staff={data.staff} canUpdate={canEdit} onClose={() => setDetailModal(null)} onUpdate={() => { setReportModal({ open: true, date: detailModal.session.session_date, sessionId: detailModal.session.id }); setDetailModal(null) }} />}
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
      {dataLoading && <div className="sync-indicator"><RefreshCw size={13} className="spin" />同步中</div>}
    </div>
  )
}

export default App
