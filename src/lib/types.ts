export type StaffType = 'host' | 'assistant' | 'both'
export type SessionStatus = 'planned' | 'live' | 'completed' | 'cancelled'
export type AppRole = 'admin' | 'editor' | 'viewer'

export interface StaffMember {
  id: string
  full_name: string
  staff_type: StaffType
  color: string
  is_active: boolean
  notes?: string | null
  created_at?: string
}

export interface LiveSession {
  id: string
  session_date: string
  start_time: string
  end_time: string
  host_id: string
  assistant_id: string | null
  title: string
  status: SessionStatus
  notes: string
  created_at?: string
}

export interface LiveReport {
  id: string
  session_id: string
  storage_path?: string | null
  file_name?: string | null
  report_date?: string | null
  actual_start_at?: string | null
  actual_duration_seconds: number
  sales_amount: number
  reported_sales_amount?: number | null
  live_coins_cost?: number | null
  lucky_wheel_cost?: number | null
  sales_adjustment_note?: string | null
  viewers?: number | null
  watch_count?: number | null
  avg_watch_seconds?: number | null
  orders_count?: number | null
  buyers_count?: number | null
  items_sold?: number | null
  comments_count?: number | null
  cart_add_count?: number | null
  shares_count?: number | null
  likes_count?: number | null
  peak_concurrent_viewers?: number | null
  unique_viewers?: number | null
  order_conversion_rate?: number | null
  product_click_rate?: number | null
  sales_per_thousand_views?: number | null
  avg_order_value?: number | null
  raw_text?: string | null
  parsed_json?: Record<string, unknown> | null
  created_at?: string
}

export interface ParsedReport {
  report_date: string | null
  actual_start_at: string | null
  actual_duration_seconds: number | null
  sales_amount: number | null
  viewers: number | null
  watch_count: number | null
  avg_watch_seconds: number | null
  orders_count: number | null
  buyers_count: number | null
  items_sold: number | null
  comments_count: number | null
  cart_add_count: number | null
  shares_count: number | null
  likes_count: number | null
  peak_concurrent_viewers: number | null
  unique_viewers: number | null
  order_conversion_rate: number | null
  product_click_rate: number | null
  sales_per_thousand_views: number | null
  avg_order_value: number | null
  raw_text: string
  parse_source: 'text' | 'ocr' | 'manual'
  warnings: string[]
}

export interface Profile {
  user_id: string
  email: string
  role: AppRole
  is_active: boolean
}

export interface AppData {
  staff: StaffMember[]
  sessions: LiveSession[]
  reports: LiveReport[]
}
