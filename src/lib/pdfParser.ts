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
    const section = text.slice(index + label.length, index + label.length + 120)
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const matches = [...section.matchAll(new RegExp(pattern.source, flags))]
    if (matches.length) return matches[0][0].replace(/\s/g, '')
  }
  return null
}

function toNumber(value: string | null): number | null {
  if (!value) return null
  const cleaned = value.replace(/[，,\s]/g, '').replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/%/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

function parseDuration(value: string | null): number | null {
  if (!value) return null
  const normalized = value.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/[：;]/g, ':')
  const match = normalized.match(/(?:^|\D)(\d{1,3})\s*:\s*(\d{1,2})\s*:\s*(\d{1,2})(?:\D|$)/)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  if (minutes > 59 || seconds > 59) return null
  return hours * 3600 + minutes * 60 + seconds
}

function parseAverageWatch(value: string | null): number | null {
  if (!value) return null
  const match = value.match(/(\d{1,2}):(?:(\d{2}):)?(\d{2})/)
  if (!match) return parseDuration(value)
  return match[2]
    ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
    : Number(match[1]) * 60 + Number(match[3])
}

function parseDateTime(text: string): { reportDate: string | null; actualStartAt: string | null } {
  const match = text.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*(?:日)?\s+(\d{1,2}):(\d{2}):(\d{2})/)
  if (!match) return { reportDate: null, actualStartAt: null }
  const [, y, m, d, hh, mm, ss] = match
  const reportDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  return { reportDate, actualStartAt: `${reportDate}T${hh.padStart(2, '0')}:${mm}:${ss}+08:00` }
}

function rowToken(text: string, anchorLabels: string[], columnIndex: number, minimumColumns: number): string | null {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const tokenPattern = /\d{1,3}:\d{2}:\d{2}|-?\d[\d,]*(?:\.\d+)?%?/g
  for (let i = 0; i < lines.length; i++) {
    if (!anchorLabels.some((label) => lines[i].includes(label))) continue
    for (let j = i + 1; j <= Math.min(i + 3, lines.length - 1); j++) {
      const values = [...lines[j].matchAll(tokenPattern)].map((match) => match[0].replace(/\s/g, ''))
      if (values.length >= Math.max(minimumColumns, columnIndex + 1)) return values[columnIndex] || null
    }
  }
  return null
}

function extractFields(rawText: string, parseSource: 'text' | 'ocr'): ParsedReport {
  const text = rawText.replace(/\u00a0/g, ' ').replace(/\r/g, '\n').replace(/[\t ]+/g, ' ')
  const kpiText = text.split(/銷售趨勢|流量趨勢/)[0] || text
  const sales = afterLabel(kpiText, ['銷售額', '銷售額($)', '銷售額（$）', '銷售總額'], numericPattern)
  // Avoid matching「直播時間」inside「直播開始時間」; that value is a clock, not duration.
  const durationMatch = text.match(/(?:^|[^開始])直播時長\s*[:：]?\s*([\dOIl|]{1,3}\s*[:：]\s*[\dOIl|]{1,2}\s*[:：]\s*[\dOIl|]{1,2})/i)
  const durationFallback = text.match(/(?:觀看時長|開播時長)\s*[:：]?\s*([\dOIl|]{1,3}\s*[:：]\s*[\dOIl|]{1,2}\s*[:：]\s*[\dOIl|]{1,2})/i)
  const actualDuration = durationMatch?.[1] || durationFallback?.[1] || null
  const avgWatch = afterLabel(kpiText, ['平均觀看時長', '平均觀看時間'], /\d{1,2}:\d{2}(?::\d{2})?/g)
  const { reportDate, actualStartAt } = parseDateTime(text)
  const metric = (labels: string[]) => toNumber(afterLabel(kpiText, labels, numericPattern))
  const percent = (labels: string[]) => toNumber(afterLabel(kpiText, labels, percentPattern))
  const row1 = (index: number) => rowToken(kpiText, ['參與的觀眾人數', '參與的觀看人數', '總評論數', '加入購物車'], index, 3)
  const row2 = (index: number) => rowToken(kpiText, ['觀看次數', '平均觀看時長'], index, 6)
  const row3 = (index: number) => rowToken(kpiText, ['觀眾總數', '最高同時觀看人數'], index, 6)

  const parsed: ParsedReport = {
    report_date: reportDate,
    actual_start_at: actualStartAt,
    actual_duration_seconds: parseDuration(actualDuration),
    sales_amount: toNumber(sales),
    viewers: toNumber(row1(0)) ?? metric(['參與的觀眾人數', '參與的觀看人數', '參與觀看人數']),
    watch_count: toNumber(row2(0)) ?? metric(['觀看次數']),
    avg_watch_seconds: parseAverageWatch(row2(1) || avgWatch),
    orders_count: toNumber(row2(4)) ?? metric(['訂單總數', '訂單數']),
    buyers_count: toNumber(row3(4)) ?? metric(['買家數']),
    items_sold: toNumber(row3(5)) ?? metric(['已售商品', '已售商品數']),
    comments_count: toNumber(row1(1)) ?? metric(['總評論數', '評論數']),
    cart_add_count: toNumber(row1(2)) ?? metric(['加入購物車']),
    shares_count: toNumber(rowToken(text, ['分享', '按讚數', '按讚'], 1, 2)) ?? metric(['分享']),
    likes_count: toNumber(rowToken(text, ['分享', '按讚數', '按讚'], 0, 2)) ?? metric(['按讚數', '按讚']),
    peak_concurrent_viewers: toNumber(row3(1)) ?? metric(['最高同時觀看人數']),
    unique_viewers: toNumber(row3(0)) ?? metric(['觀眾總數']),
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
  parsed.raw_text = (parsed.raw_text || '').replace(/\u0000/g, '')
  return parsed
}

function makeCrop(source: HTMLCanvasElement, rect: { x: number; y: number; width: number; height: number }, scale = 3): HTMLCanvasElement {
  const crop = document.createElement('canvas')
  crop.width = Math.max(1, Math.round(source.width * rect.width * scale))
  crop.height = Math.max(1, Math.round(source.height * rect.height * scale))
  const ctx = crop.getContext('2d')
  if (!ctx) throw new Error('無法建立 OCR 分區畫布。')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(
    source,
    Math.round(source.width * rect.x), Math.round(source.height * rect.y),
    Math.round(source.width * rect.width), Math.round(source.height * rect.height),
    0, 0, crop.width, crop.height,
  )
  return crop
}

function firstMoneyValue(text: string): number | null {
  const candidates = [...text.matchAll(/(?:NT\$|\$)?\s*(\d{1,3}(?:[,，]\d{3})+(?:\.\d{1,2})?|\d{3,}(?:\.\d{1,2})?)/g)]
    .map((m) => toNumber(m[1]))
    .filter((n): n is number => n !== null && n >= 0 && n <= 100_000_000)
  // The sales KPI crop is tightly bounded around the large headline amount.
  return candidates.sort((a, b) => b - a)[0] ?? null
}

function firstDurationValue(text: string): number | null {
  const matches = [...text.matchAll(/([0-9OIl|]{1,3})\s*[:：]\s*([0-9OIl|]{1,2})\s*[:：]\s*([0-9OIl|]{1,2})/g)]
  const valid = matches.map((match) => parseDuration(`${match[1]}:${match[2]}:${match[3]}`))
    .filter((value): value is number => value !== null && value > 0 && value <= 24 * 3600)
  // Shopee's right panel places the start clock above live duration; use the last valid clock.
  return valid.at(-1) ?? null
}

export async function parseShopeePdf(
  file: File,
  onProgress?: (message: string, progress: number) => void,
): Promise<ParsedReport> {
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjsLib.getDocument({ data }).promise
  const textParts: string[] = []
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    onProgress?.(`讀取 PDF 第 ${pageNo}/${pdf.numPages} 頁文字…`, Math.round((pageNo / pdf.numPages) * 10))
    const page = await pdf.getPage(pageNo)
    const content = await page.getTextContent()
    textParts.push(content.items.map((item: any) => ('str' in item ? item.str : '')).join(' '))
  }

  const textLayer = textParts.join('\n').replace(/\u0000/g, '')
  let parsed = extractFields(textLayer, 'text')
  const needsOcr = parsed.sales_amount === null || parsed.actual_duration_seconds === null || parsed.actual_start_at === null
    || parsed.viewers === null || parsed.watch_count === null

  if (needsOcr) {
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null
    try {
      onProgress?.('文字層不完整，啟動繁體中文與數字分區 OCR…', 15)
      worker = await createWorker(['chi_tra', 'eng'], 1, {
        logger: (event) => {
          if (event.status === 'recognizing text') {
            onProgress?.('正在辨識報表文字…', 15 + Math.round((event.progress || 0) * 65))
          }
        },
      })

      const ocrParts: string[] = []
      let salesFromCrop: number | null = null
      let durationFromCrop: number | null = null

      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo)
        // Higher resolution materially improves small Traditional Chinese labels and digits.
        const viewport = page.getViewport({ scale: 3.2 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('無法建立 PDF 頁面影像。')
        await page.render({ canvasContext: context, viewport }).promise

        const fullResult = await worker.recognize(canvas)
        ocrParts.push(fullResult.data.text)

        if (pageNo === 1) {
          onProgress?.('加強辨識銷售額與直播時長欄位…', 84)
          // Shopee Creator Center layout: sales KPI at top-center; live duration in right panel.
          const salesCrop = makeCrop(canvas, { x: 0.28, y: 0.045, width: 0.49, height: 0.14 }, 3)
          const durationCrop = makeCrop(canvas, { x: 0.77, y: 0.27, width: 0.22, height: 0.18 }, 4)
          try {
            const [salesResult, durationResult] = await Promise.all([
              worker.recognize(salesCrop),
              worker.recognize(durationCrop),
            ])
            salesFromCrop = firstMoneyValue(salesResult.data.text)
            durationFromCrop = firstDurationValue(durationResult.data.text)
            ocrParts.push(`\n--- 銷售額分區 OCR ---\n${salesResult.data.text}`)
            ocrParts.push(`\n--- 直播時長分區 OCR ---\n${durationResult.data.text}`)
          } finally {
            salesCrop.width = 0; salesCrop.height = 0
            durationCrop.width = 0; durationCrop.height = 0
          }
        }
        onProgress?.(`完成第 ${pageNo}/${pdf.numPages} 頁 OCR…`, 85 + Math.round((pageNo / pdf.numPages) * 10))
        canvas.width = 0; canvas.height = 0
      }

      const ocrText = ocrParts.join('\n').replace(/\u0000/g, '')
      const ocrParsed = extractFields(ocrText, 'ocr')
      parsed = {
        ...parsed,
        ...Object.fromEntries(Object.entries(ocrParsed).filter(([key, value]) =>
          key === 'raw_text' || key === 'parse_source' || key === 'warnings' || (value !== null && value !== undefined && value !== ''),
        )),
        sales_amount: salesFromCrop ?? ocrParsed.sales_amount ?? parsed.sales_amount,
        actual_duration_seconds: durationFromCrop ?? ocrParsed.actual_duration_seconds ?? parsed.actual_duration_seconds,
        raw_text: `${ocrText}\n\n--- PDF text layer ---\n${textLayer}`.replace(/\u0000/g, ''),
        parse_source: 'ocr',
      } as ParsedReport
      parsed.warnings = []
      if (parsed.sales_amount === null) parsed.warnings.push('仍無法可靠辨識銷售額；請依報表上方橘色區塊核對後手動填入。')
      if (parsed.actual_duration_seconds === null) parsed.warnings.push('仍無法可靠辨識直播時長；請依報表右側直播資訊欄核對後手動填入。')
      if (!parsed.actual_start_at) parsed.warnings.push('OCR 未能確認開始時間，請手動確認。')
    } catch (error) {
      parsed.warnings.push(`OCR 執行失敗：${error instanceof Error ? error.message : '未知錯誤'}。請手動確認數據。`)
    } finally {
      if (worker) await worker.terminate()
    }
  }

  onProgress?.('解析完成，請檢查欄位後再儲存。', 100)
  return parsed
}
