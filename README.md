# KG LIVE｜直播排班管理系統

一套可部署在 GitHub Pages、使用 Supabase 作為雲端資料庫的直播排班與報表管理網站。介面為繁體中文，支援桌機、平板與手機。

## 1. 功能清單

### 直播排班月曆
- 標準週一至週日月曆；可切換月份／年度、快速回到今天。
- 可在任意日期新增多場直播，逐場編輯日期、開始／結束時間、直播主、小幫手、狀態與備註。
- 每日明細顯示直播時間、人員、場次狀態、報表上傳狀況。
- 同一人若在相同日期有重疊班次，前端會提示衝突，資料庫亦有排班重疊檢查，避免不同編輯者同時存入衝突班次。
- v1 每場直播需在同一天內結束，暫不支援跨午夜場次。
- 場次狀態：已排定、直播中、已完成、已取消。

### 蝦皮 PDF 報表
- 從月曆日期明細選擇「上傳 PDF」，並明確指定該日的直播場次。
- 先抽取 PDF 文字層；若核心欄位無法辨識，會將頁面轉成影像並使用繁體中文／英文 OCR 備援。
- 可辨識／保存的欄位包括銷售額、直播開始時間、直播時長、參與觀看人數、觀看次數、平均觀看時長、訂單數、買家數、已售商品、評論、加入購物車、分享、按讚、最高同時觀看、觀看總數、轉換率、商品點擊率、千次觀看交易額、平均客單價。
- 辨識結果會先顯示確認表單，可人工修正後再存檔；不能辨識的欄位不會假裝成已辨識。
- PDF 原檔上傳至 Supabase 私有 Storage bucket；資料表只保存檔案路徑與解析內容。單檔上限 20 MB。
- 每個排班場次只允許一份有效報表。重新上傳會更新原報表，不會重複累加工時。

### 小幫手實際工時
- 每一場排班指定一位小幫手。
- 排班時數與實際協助時數分開統計。
- 實際協助時數以該場 PDF 報表的「直播時長／觀看時長」欄位計算，並累加到場次所指定的小幫手。
- 尚未上傳報表的場次只顯示排班時數，不列入實際工時。
- 提供年度彙總、排班場次、報表完成場次、排班／實際時數差異、對應銷售額及 CSV 匯出。

### 人員與營運總覽
- 人員角色：直播主、小幫手、直播主＋小幫手。
- 人員可停用，不必刪除歷史紀錄。
- 本月銷售額、場次、實際直播時數、平均單場銷售額、近期排班及小幫手工時排行。
- 已上傳的每日場次可開啟「查看數據」，瀏覽銷售額、直播時長、觀看、互動與轉換指標。
- Supabase Realtime 啟用後，其他已登入使用者新增或更新班表／報表時，頁面會自動重新同步。

### v2.0 新增：直播主業績與廣告成本
- 工作區新增「直播主業績總覽」，依直播主分頁及月份顯示每場次數據。
- 每位直播主可查看月度 Total：實際認列業績、直播時數、直播蝦幣、幸運輪盤及兩項成本合計。
- 可手動修正取消訂單後的實際認列業績，並保留 PDF 原始銷售額供追溯。
- 每場可手動修正直播時數，或補登未上傳 PDF 的業績紀錄。
- 重新上傳 PDF 時保留已手動修正的業績及廣告成本。

### v2.0 新增：資料庫用量與狀態
- 管理員專用「資料庫狀態」頁面。
- 顯示 PostgreSQL database 大小、直播 PDF Storage 用量／檔案數、人員／排班／報表／帳號筆數。
- 透過管理員限定的 `kg_live_system_status()` RPC 取得資料；不在前端暴露服務端金鑰。

### v2.0 PDF 時長辨識修正
- 移除容易誤匹配「直播開始時間」的寬鬆「直播時間」關鍵字。
- 優先解析明確的「直播時長」欄位；右側分區 OCR 若同時辨識到開始時間與時長，採最後一個有效時間值。
- 若辨識時長的小時數與開始時間小時數相同且達 8 小時以上，會要求人工確認，避免將 12:00:07 誤當成 12 小時。

## 2. 技術架構

- 前端：React + TypeScript + Vite
- 雲端資料庫：Supabase Postgres
- 登入驗證：Supabase Auth（Email / Password）
- PDF：PDF.js；文字層無法辨識時以 Tesseract.js `chi_tra + eng` OCR 備援
- PDF 原檔：Supabase Storage 私有 bucket `livestream-reports`
- 靜態網站：GitHub Pages + GitHub Actions

## 3. 本機先預覽

需要 Node.js 20.19+ 或 22.12+（建議 Node.js 22）。在專案資料夾執行：

```bash
npm install
npm run dev
```

瀏覽器開啟 Vite 顯示的網址（通常是 `http://localhost:5173`）。

尚未設定 Supabase 時，網站會進入「示範模式」，資料只保存在目前瀏覽器的 localStorage。示範模式預置了一場 2026-12-28 的 PDF 樣本資料，該樣本數據依你提供的蝦皮報表第 1 頁人工核對：銷售額 NT$1,770、開始時間 2026-12-28 12:00:07、直播時長 04:00:06、參與觀看人數 2,387、觀看次數 24,867、訂單 2、買家 2、已售商品 2、評論 46、加入購物車 36、按讚 1,274、分享 4。示範用小幫手「阿哲」只是展示如何關聯工時，並非報表本身提供的人員資訊。

## 4. 建立 Supabase 資料庫

你已經有 Supabase 帳號，請先開啟既有 Project；若尚未建立 Project，先新增一個資料庫 Project。

1. 進入 Supabase Project 的 **SQL Editor**。
2. 開啟本專案 `supabase/schema.sql`。
3. 將整份 SQL 複製到 SQL Editor，按 **Run**。
4. 確認左側 Table Editor 出現 `profiles`、`staff_members`、`livestream_sessions`、`livestream_reports` 四張表。
5. 進入 Storage，確認存在 `livestream-reports` bucket，且為 Private。

SQL 已建立資料表、索引、更新時間 trigger、RLS policies、登入使用者 profile trigger，以及私有 PDF 儲存空間。這是一個「單一公司工作區」設計：被啟用的公司帳號共享同一份班表與報表資料。

### 建立第一個管理員帳號

1. Supabase Dashboard → **Authentication → Users → Add user**。
2. 輸入管理員 Email 與密碼建立帳號（若有 Email confirmation，請依設定完成確認）。
3. 回到 SQL Editor，執行以下 SQL，將 Email 換成剛才建立的管理員 Email：

```sql
update public.profiles
set role = 'admin', is_active = true
where email = 'YOUR_ADMIN_EMAIL@example.com';
```

### 建立其他公司使用者

在 Authentication → Users → Add user 建立員工帳號，再到 SQL Editor 設定權限：

```sql
-- 可新增／編輯排班與上傳報表，但不能管理人員或刪除場次
update public.profiles
set role = 'editor', is_active = true
where email = 'STAFF_EMAIL@example.com';

-- 只能查看，不可修改資料
update public.profiles
set role = 'viewer', is_active = true
where email = 'VIEWER_EMAIL@example.com';
```

`schema.sql` 預設新帳號為停用的 viewer，需管理員手動啟用。建議在 Supabase Auth 設定中關閉公開自行註冊，只由管理員建立內部帳號。這個版本沒有在前端提供員工帳號建立頁，避免任何人自行註冊後進入公司工作區。

角色權限：
- `admin`：管理人員、建立／編輯／刪除排班、上傳／更新報表。
- `editor`：建立／編輯排班、上傳／更新報表；不能管理人員，也不能刪除場次。
- `viewer`：只能查看。

### 已部署 v1 的既有 Supabase 專案升級到 v2
不要重新執行整份 `schema.sql`。請只執行本專案 `supabase/migration_v2.sql`：

1. Supabase Dashboard → SQL Editor → New query。
2. 複製 `supabase/migration_v2.sql` 全部內容並按 Run。
3. 確認 `livestream_reports` 新增 `reported_sales_amount`、`live_coins_cost`、`lucky_wheel_cost`、`sales_adjustment_note` 欄位。
4. 確認函式 `kg_live_system_status()` 已建立。
5. 登入網站管理員帳號，開啟「資料庫狀態」並按「重新檢查」。

遷移會把現有 `sales_amount` 複製到 `reported_sales_amount` 作為歷史原始值；不會自動更改任何舊報表的直播時數或銷售額。若舊資料已被錯誤記成 12 小時，請到「直播主業績總覽」選擇該直播主及月份，編輯該場並將時數改成正確的 `04:00:06`，儲存後小幫手工時會依修正值重新計算。

## 5. 將網站連接到 Supabase

1. Supabase Dashboard → **Project Settings → API**。
2. 複製 **Project URL**。
3. 複製 **Publishable key**（`sb_publishable_...`）。若你的專案仍顯示舊版 `anon` public key，也可以使用該 key。
4. 在專案根目錄複製 `.env.example` 並命名為 `.env.local`。
5. 填入：

```env
VITE_SUPABASE_URL=https://你的專案代碼.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=你的Supabase_Publishable_Key
VITE_BASE_PATH=/
```

6. 重新啟動 `npm run dev`。登入畫面會取代示範模式；以剛才建立並啟用的管理員帳號登入。
7. 到 Supabase Dashboard → **Authentication → URL Configuration**，將 Site URL 設為正式 GitHub Pages 網址（例如 `https://你的GitHub帳號.github.io/kg-live-scheduler/`），並將該網址加入 Redirect URLs。若你更換 Repository 名稱或自訂網域，記得同步更新。

**安全提醒：**前端只可放 Supabase Publishable key／舊版 anon key，絕不可把 `service_role` 或 Secret key 寫進 `.env`、GitHub Variables、前端程式碼或公開儲存庫。資料安全由 Supabase Auth 與 SQL 中的 Row Level Security（RLS）政策保護。即使網站程式碼是公開的，沒有有效登入與正確角色也不能讀寫資料。

## 6. 部署到 GitHub Pages（免費網址）

1. 在 GitHub 建立 Repository，建議名稱例如 `kg-live-scheduler`。
2. 將本專案所有檔案上傳到 Repository 根目錄，並推送到 `main` branch。
3. GitHub Repository → **Settings → Secrets and variables → Actions → Variables**，新增：
   - `VITE_SUPABASE_URL`：Supabase Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`：Supabase Publishable key
4. GitHub Repository → **Settings → Pages**，Build and deployment 的 Source 選 **GitHub Actions**。
5. 推送到 `main` 後，Actions 會自動安裝套件、建置 Vite 並部署 Pages。
6. 完成後網址通常會是：
   `https://你的GitHub帳號.github.io/kg-live-scheduler/`

Workflow 已自動將 GitHub Repository 名稱設定為 Vite base path，不需要手動修改程式碼。若 Repository 名稱不同，GitHub Pages URL 也會隨之不同。

GitHub Pages 是靜態網站主機；公司資料仍放在 Supabase，不會因為重新部署網站而清空。若使用 GitHub Free，請依 GitHub Pages 當前方案要求選擇可使用 Pages 的 Repository 可見度；公開 Repository 代表原始碼公開，但不代表 Supabase 資料公開。請勿提交 `.env.local`。

## 7. PDF 解析與工時歸屬規則

1. 在月曆點選日期，建立該場次並指派直播主、小幫手及排班時間。
2. 直播結束後，在該日期的明細卡片點擊「上傳報表」。
3. 指定正確場次，選擇蝦皮創作者中心匯出的 PDF。
4. 系統先嘗試讀取文字層；本次提供的樣本 PDF 文字層字元映射不完整，會觸發 OCR 備援。
5. 檢查銷售額、直播開始時間及實際直播時長；必要時自行修正。
6. 儲存後，報表資料會關聯到唯一場次；該場次排定的小幫手會獲得該報表的實際直播時數。

目前小幫手工時公式：

```text
小幫手年度實際協助時數
= 該小幫手所有已關聯直播場次的 PDF「實際直播時長」總和
```

如果一場直播由多位小幫手共同協助，v1 目前仍以一場一位主要小幫手計算；後續可擴充為一場多位小幫手及個別分攤比例。

## 8. 注意事項與可擴充項目

- OCR 是辨識輔助，不保證每一份 Shopee 報表都 100% 正確；儲存前務必核對核心欄位。遇到 OCR 無法辨識的欄位，可在確認表單手動填入。
- OCR 需要瀏覽器可連線至 Tesseract.js 的核心與繁體中文語言資料 CDN。若公司網路封鎖 CDN，請允許 CDN 網域，或後續改為把 OCR worker／語言資料自託管。
- 目前每個場次只支援一份有效報表；重新上傳會更新同一場次，不會產生多份累加。
- 目前工時依 PDF 直播總時長計算，並不依排班預定時數推估，也不會將沒有報表的排班自動當作實際工時。
- v1 的人員與資料為單一 Supabase Project 的單一公司工作區。若未來多品牌／多公司共用同一套網站，應再加上 workspace_id 與組織層級 RLS。
- 可再擴充：直播主個人績效、每月小幫手時數圖表、薪資／津貼計算、班表列印、Google Calendar 同步、多人小幫手分工、報表 PDF 下載、異常時數審核及稽核紀錄。

## 9. 專案結構

```text
kg-live-scheduler/
├─ .github/workflows/deploy.yml
├─ src/
│  ├─ lib/
│  │  ├─ pdfParser.ts
│  │  ├─ supabase.ts
│  │  ├─ types.ts
│  │  └─ utils.ts
│  ├─ App.tsx
│  ├─ main.tsx
│  └─ styles.css
├─ supabase/schema.sql
├─ .env.example
├─ index.html
├─ package.json
├─ tsconfig.json
└─ vite.config.ts
```
