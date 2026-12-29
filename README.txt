KG LIVE v2.0.0 - PostgreSQL 22P05 / PDF NUL character fix

請將 ZIP 內兩個檔案覆蓋到你原專案相同路徑：
1. src/App.tsx
2. src/lib/pdfParser.ts

不需要執行 SQL、不需要修改 Supabase migration，也不需要刪除既有資料。

修正內容：
- PDF 文字層與 OCR 文字在解析時先移除 NUL 字元（\\u0000）。
- 寫入 Supabase 前再次遞迴清理報表物件中的字串，包含 raw_text 與 parsed_json。
- 將資料庫寫入錯誤訊息與 Storage 上傳錯誤分開顯示，方便後續診斷。

部署：覆蓋檔案後 commit/push 至 GitHub main，確認 Actions 部署成功，再用 Ctrl+Shift+R 強制重新整理網站。
