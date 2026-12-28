import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'
import type { ParsedReport } from './types'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const numericPattern = /-?\d[\d,]*(?:\.\d+)?/g
const percentPattern = /-?\d+(?:\.\d+)?\s*%/g

function afterLabel(text: string, labels: string[], pattern: RegExp): string | null {
  for (const label of labels) {
    const index = text.indexOf(label)
    if (index < 0) continue
    const section = text.slice(index + label.length, index + label.length + 100)
    const matches = [...section.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))]
    if (matches.length) return matches[0][0].replace(/\s/g, '')
  }
  return null
}

function toNumber(value: string | null): number | null {
  if (!value) return null
  const n = Number(value.replace(/,/g, '').replace(/%/g, ''))
  return Number.isFinite(n) ? n : null
}

function parseDuration(value: string | null): number | null {
  if (!value) return null
  const match = value.match(/(\d{1,3}):(\d{2}):(\d{2})/)
  if (!match) return null
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function parseAverageWatch(value: string | null): number | null {
  if (!value) return null
  const match = value.match(/(\d{1,2}):(\d{2}):(\d{2})/)
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : parseDuration(value)
}

function parseDateTime(text: string): { reportDate: string | null; actualStartAt: string | null } {
  const match = text.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*(?:日)?\s+(\d{1,2}):(\d{2}):(\d{2})/)
  if (!match) return { reportDate: null, actualStartAt: null }
  const [, y, m, d, hh, mm, ss] = match
  const reportDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  // Shopee Creator Center reports are interpreted in Taiwan local time (UTC+8).
  const actualStartAt = `${reportDate}T${hh.padStart(2, '0')}:${mm}:${ss}+08:00`
  return { reportDate, actualStartAt }
}


function rowToken(text: string, anchorLabels: string[], columnIndex: number, minimumColumns: number): string | null {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const tokenPattern = /\d{1,3}:\d{2}:\d{2}|-?\d[\d,]*(?:\.\d+)?%?/g
  for (let i = 0; i < lines.length; i++) {
    if (!anchorLabels.some((label) => lines[i].includes(label))) continue
    for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
      const values = [...lines[j].matchAll(tokenPattern)].map((match) => match[0].replace(/\s/g, ''))
      if (values.length >= Math.max(minimumColumns, columnIndex + 1)) return values[columnIndex] || null
    }
  }
  return null
}

function extractFields(rawText: string, parseSource: 'text' | 'ocr'): ParsedReport {
  const text = rawText.replace(/\u00a0/g, ' ').replace(/\r/g, '\n').replace(/[\t ]+/g, ' ')
  const kpiText = text.split(/銷售趨勢|流量趨勢/)[0] || text
  const sales = afterLabel(kpiText, ['銷售額', '銷售額($)', '銷售額（$）'], numericPattern)
  const actualDurationMatch = text.match(/(?:^|[\s])觀看時長\s*[:：]?\s*(\d{1,3}:\d{2}:\d{2})/m)
  const actualDuration = actualDurationMatch?.[1] || afterLabel(text, ['直播時長', '直播時間'], /\d{1,3}:\d{2}:\d{2}/g)
  const avgWatch = afterLabel(kpiText, ['平均觀看時長', '均觀看時長'], /\d{1,2}:\d{2}:\d{2}/g)
  const { reportDate, actualStartAt } = parseDateTime(text)
  const metric = (labels: string[]) => toNumber(afterLabel(kpiText, labels, numericPattern))
  const percent = (labels: string[]) => toNumber(afterLabel(kpiText, labels, percentPattern))
  // Shopee Creator Center places several KPI labels on one line and their values
  // on the following line. Reading the first number after each label would assign
  // the first KPI's value to every column, so use the fixed column order as a fallback.
  const row1 = (index: number) => rowToken(kpiText, ['參與的觀眾人數', '參與的觀看人數', '總評論數', '加入購物車'], index, 3)
  const row2 = (index: number) => rowToken(kpiText, ['觀看女數', '觀看次數', '均觀看時長', '平均觀看時長'], index, 6)
  const row3 = (index: number) => rowToken(kpiText, ['觀眾總數', '最高同時韻看觀眾數', '最高同時觀看人數'], index, 6)

  const parsed: ParsedReport = {
    report_date: reportDate,
    actual_start_at: actualStartAt,
    actual_duration_seconds: parseDuration(actualDuration),
    sales_amount: toNumber(sales),
    viewers: toNumber(row1(0)) ?? metric(['參與的觀眾人數', '參與的觀看人數', '參與觀看人數', '參與直播觀看人數']),
    watch_count: toNumber(row2(0)) ?? metric(['觀看次數', '觀看女數']),
    avg_watch_seconds: parseAverageWatch(row2(1) || avgWatch),
    orders_count: toNumber(row2(4)) ?? metric(['訂單總數', '訂單數']),
    buyers_count: toNumber(row3(4)) ?? metric(['買家數']),
    items_sold: toNumber(row3(5)) ?? metric(['已售商品', '已售商品數']),
    comments_count: toNumber(row1(1)) ?? metric(['總評論數', '總評價數', '評論數']),
    cart_add_count: toNumber(row1(2)) ?? metric(['加入購物車']),
    shares_count: toNumber(rowToken(text, ['分享', '按讚數', '按讚'], 1, 2)) ?? metric(['分享']),
    likes_count: toNumber(rowToken(text, ['分享', '按讚數', '按讚'], 0, 2)) ?? metric(['按讚數', '按讚']),
    peak_concurrent_viewers: toNumber(row3(1)) ?? metric(['最高同時觀看人數', '最高同時韻看觀眾數', '最高同時觀看觀眾數']),
    unique_viewers: toNumber(row3(0)) ?? metric(['觀眾總數', '觀看總數', '觀覽總數']),
    order_conversion_rate: toNumber(row3(3)) ?? percent(['已下單轉換率']),
    product_click_rate: toNumber(row3(2)) ?? percent(['商品點擊率']),
    sales_per_thousand_views: toNumber(row2(3)) ?? metric(['千次觀看交易額']),
    avg_order_value: toNumber(row2(5)) ?? metric(['平均客單價']),
    raw_text: rawText,
    parse_source: parseSource,
    warnings: [],
  }

  if (parsed.sales_amount === null) parsed.warnings.push('尚未辨識銷售額，請在確認畫面手動填入。')
  if (parsed.actual_duration_seconds === null) parsed.warnings.push('尚未辨識直播時長，請手動填入；小幫手實績工時會依此欄位計算。')
  if (!parsed.actual_start_at) parsed.warnings.push('尚未辨識直播開始時間，請確認日期與時間。')
  return parsed
}

export async function parseShopeePdf(
  file: File,
  onProgress?: (message: string, progress: number) => void,
): Promise<ParsedReport> {
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjsLib.getDocument({ data }).promise
  const textParts: string[] = []

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    onProgress?.(`讀取 PDF 第 ${pageNo}/${pdf.numPages} 頁文字…`, Math.round((pageNo / pdf.numPages) * 15))
    const page = await pdf.getPage(pageNo)
    const content = await page.getTextContent()
    textParts.push(content.items.map((item: any) => ('str' in item ? item.str : '')).join(' '))
  }

  const textLayer = textParts.join('\n')
  let parsed = extractFields(textLayer, 'text')
  const coreFieldsMissing = parsed.sales_amount === null || parsed.actual_duration_seconds === null || parsed.actual_start_at === null || parsed.viewers === null || parsed.watch_count === null

  // Some Shopee exports contain an unusable embedded font map. If core fields are missing,
  // rasterize the PDF and use Traditional Chinese + English OCR as a fallback.
  if (coreFieldsMissing) {
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null
    try {
      onProgress?.('PDF 文字層無法完整辨識，啟動繁體中文 OCR…', 20)
      worker = await createWorker(['chi_tra', 'eng'], 1, {
        logger: (event) => {
          if (event.status === 'recognizing text') {
            onProgress?.('正在辨識報表文字…', 20 + Math.round((event.progress || 0) * 70))
          }
        },
      })
      const ocrParts: string[] = []
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo)
        const viewport = page.getViewport({ scale: 2.4 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('無法建立 PDF 頁面影像。')
        await page.render({ canvasContext: context, viewport }).promise
        const result = await worker.recognize(canvas)
        ocrParts.push(result.data.text)
        onProgress?.(`完成第 ${pageNo}/${pdf.numPages} 頁 OCR…`, 20 + Math.round((pageNo / pdf.numPages) * 70))
        canvas.width = 0
        canvas.height = 0
      }
      const ocrText = ocrParts.join('\n')
      const ocrParsed = extractFields(ocrText, 'ocr')
      // Prefer OCR for fields it actually recovered, otherwise retain any valid text-layer field.
      parsed = {
        ...parsed,
        ...Object.fromEntries(Object.entries(ocrParsed).filter(([key, value]) =>
          key === 'raw_text' || key === 'parse_source' || key === 'warnings' || (value !== null && value !== undefined && value !== ''),
        )),
        raw_text: `${ocrText}\n\n--- PDF text layer ---\n${textLayer}`,
        parse_source: 'ocr',
      } as ParsedReport
      parsed.warnings = []
      if (parsed.sales_amount === null) parsed.warnings.push('OCR 未能確認銷售額，請手動填入。')
      if (parsed.actual_duration_seconds === null) parsed.warnings.push('OCR 未能確認直播時長，請手動填入。')
      if (!parsed.actual_start_at) parsed.warnings.push('OCR 未能確認開始時間，請手動填入。')
    } catch (error) {
      parsed.warnings.push(`OCR 執行失敗：${error instanceof Error ? error.message : '未知錯誤'}。請手動確認數據。`)
    } finally {
      if (worker) await worker.terminate()
    }
  }

  onProgress?.('解析完成，請檢查欄位後再儲存。', 100)
  return parsed
}
