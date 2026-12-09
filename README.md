# 🇯🇵 日本退稅・優惠券地圖（Japan Tax-Free & Coupon Map）

公開使用的日本免稅（退稅）店家＋優惠券地圖。高效能架構：

| 層 | 技術 | 說明 |
|---|---|---|
| 前端 | **Vite + Vanilla JS** | 單頁應用，部署於 **Cloudflare Pages** |
| 地圖 | **MapLibre GL JS** (WebGL) | 店家以原生 GeoJSON Source（`cluster: true`）＋ circle / symbol 圖層渲染 |
| 底圖 | **Protomaps PMTiles** on **Cloudflare R2** | `pmtiles://` 協定，單一檔案、零伺服器；未設定時自動退回 OpenFreeMap |
| 資料庫 | **Supabase PostGIS** + pg_trgm | 依地圖四邊界即時查詢（≤500 筆），zoom < 11 用 `ST_SnapToGrid` 聚合 |

```mermaid
flowchart LR
  U[使用者瀏覽器] -->|靜態檔| CP[Cloudflare Pages]
  U -->|HTTP Range 讀取向量圖磚| R2[(Cloudflare R2\njapan.pmtiles)]
  U -->|moveend + 300ms debounce\nRPC search_stores_in_bbox / store_grid_clusters| SB[(Supabase PostGIS)]
  GA[GitHub Actions\n每 5 天] -->|ping| SB
  PY[import_stores.py] -->|每批 1,000 筆 upsert| SB
```

---

## 1. 專案結構

```
├── index.html                 # 單頁結構（Filter 面板、抽屜、Modal、新制說明模板）
├── src/
│   ├── main.js                # 狀態、篩選、moveend 動態撈取、列表
│   ├── map.js                 # MapLibre + PMTiles + WebGL 店家圖層
│   ├── api.js                 # Supabase RPC ／ 示範資料（相同介面）
│   ├── drawer.js              # 商店詳情抽屜、QR Code、Google Form 預填
│   ├── ads.js                 # AdSense ／ 聯盟行銷版位
│   ├── demo-data.js           # 約 7,700 筆示範資料（固定亂數種子）
│   ├── config.js              # 環境變數、分類、城市商圈、聯盟連結
│   └── style.css
├── public/_headers            # Cloudflare Pages 快取與安全標頭
├── supabase_setup.sql         # 資料表、索引、RLS、RPC
├── import_stores.py           # CSV → Supabase（每批 1,000 筆 upsert）
├── sample_stores.csv          # CSV 範本
├── r2-cors.json               # R2 CORS 設定
└── .github/workflows/keep-supabase-awake.yml
```

## 2. 本機開發

```bash
npm install
cp .env.example .env     # 全部留空也能跑：自動使用示範資料 + OpenFreeMap 底圖
npm run dev              # http://localhost:5173
npm run build            # 輸出 dist/
```

| 變數 | 用途 | 未設定時 |
|---|---|---|
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | 即時資料 | 使用示範資料 |
| `VITE_PMTILES_URL` | R2 上的 `japan.pmtiles` | 使用 OpenFreeMap `liberty` 樣式 |
| `VITE_MAP_LANG` / `VITE_MAP_FLAVOR` | 底圖語言（`ja`、`zh-Hant`、`en`…）／配色（`light`、`white`、`grayscale`、`dark`） | `ja` / `light` |
| `VITE_GOOGLE_FORM_URL` + `VITE_GF_ENTRY_*` | 回報表單預填 | 按鈕顯示提示 |
| `VITE_ADSENSE_CLIENT` + `VITE_ADSENSE_SLOT_*` | AdSense | 顯示聯盟行銷卡片（`src/config.js` 的 `AFFILIATES`） |

> ⚠️ `VITE_` 開頭的變數會被打包進前端。**只能放 anon key**，`service_role` key 絕不可加 `VITE_` 前綴。

---

## 3. Supabase 設定

1. 建立專案 → **SQL Editor** → 貼上 [`supabase_setup.sql`](./supabase_setup.sql) → **Run**（可重複執行）。
2. 建立的物件：

| 物件 | 說明 |
|---|---|
| `brands` | 品牌、分類、退稅方式、手續費類型、`coupon` JSONB |
| `stores` | 分店、城市、商圈、地址、營業時間、`lat`/`lng`，自動產生 `geom geography(Point,4326)`＋GIST 索引、`search_text`＋trigram 索引 |
| RLS | `anon`、`authenticated` 僅能 `SELECT`；寫入只能用 service_role |
| `search_stores_in_bbox(...)` | 依四邊界＋城市／商圈／分類／手續費／營業時間／優惠券／多關鍵字，回傳離畫面中心最近的 ≤500 筆與 `total_count` |
| `store_grid_clusters(...)` | zoom < 11 時以 `ST_SnapToGrid` 聚合統計（店數、優惠券數、主要分類） |
| `get_filter_options()` | 城市／商圈連動下拉選單 |
| `ping()` | 喚醒用的輕量 RPC |

3. **Project Settings → API** 取得 `Project URL` 與 `anon public` key 填入 `.env`。

### RPC 呼叫範例

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/search_stores_in_bbox" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" \
  -d '{"min_lng":139.68,"min_lat":35.67,"max_lng":139.72,"max_lat":35.71,
       "p_categories":["drugstore"],"p_fee_type":"free","p_hours":"open_now",
       "p_coupon_only":true,"p_keywords":["新宿","松本"]}'
```

`p_hours`：`all`｜`open_now`（依 `p_now` 或伺服器的日本時間）｜`late_night`（22:00 後仍營業）｜`24h`。

---

## 4. 匯入店家資料（import_stores.py）

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# .env 內設定（或 export）：
# SUPABASE_URL=https://xxxx.supabase.co
# SUPABASE_SERVICE_ROLE_KEY=eyJ...   ← Project Settings → API → service_role

python import_stores.py sample_stores.csv --dry-run   # 先驗證
python import_stores.py stores.csv                     # 正式匯入（每批 1,000 筆 upsert）
```

- 以 `external_id` upsert 分店、以 `brand_name` upsert 品牌，可重複執行。
- 品牌欄位（分類、手續費、`coupon_json`…）只要在任一列填寫即可；CSV 沒提供的品牌欄位不會覆蓋資料庫既有值。
- `opening_hours` 為 `10:00-22:00` 格式時會自動解析 `open_time`／`close_time`，`10:00-02:00` 視為跨夜。
- 座標超出日本範圍（常見於經緯度顛倒）會被略過並列出警告。

欄位說明詳見 `import_stores.py` 檔頭與 [`sample_stores.csv`](./sample_stores.csv)。

---

## 5. 製作 japan.pmtiles 並上傳 Cloudflare R2

### 5.1 擷取日本範圍

```bash
# 安裝 go-pmtiles：https://github.com/protomaps/go-pmtiles/releases（macOS 可 brew install pmtiles）
# 到 https://maps.protomaps.com/builds/ 找最新的每日建置檔名（YYYYMMDD.pmtiles）
pmtiles extract https://build.protomaps.com/YYYYMMDD.pmtiles japan.pmtiles \
  --bbox=122.5,23.8,154.0,46.0 --maxzoom=15
pmtiles show japan.pmtiles      # 確認內容
```

> 日本全境 z0–15 約 1.5–2.5 GB；若想縮小，可用 `--maxzoom=14`（MapLibre 會自動 overzoom）。

### 5.2 建立 R2 Bucket 並上傳

1. Cloudflare Dashboard → **R2** → **Create bucket**（例：`maps`）。
2. 上傳：檔案 > 300 MB 無法用網頁上傳，請用 rclone 或 wrangler：
   ```bash
   # rclone（建議，支援 multipart）
   rclone copyto japan.pmtiles r2:maps/japan.pmtiles --s3-chunk-size=64M -P
   # 或 wrangler
   npx wrangler r2 object put maps/japan.pmtiles --file=japan.pmtiles --remote
   ```
3. 公開存取：Bucket → **Settings** → **Public access**
   - **建議**：**Custom Domains** → 連接 `tiles.your-domain.com`（可走 Cloudflare CDN 快取）。
   - 測試用：啟用 `r2.dev` 子網域（有流量限制，不適合正式環境）。
4. 將 `VITE_PMTILES_URL` 設為 `https://tiles.your-domain.com/japan.pmtiles`。

### 5.3 R2 CORS 設定

Bucket → **Settings** → **CORS Policy** → **Add CORS policy**，貼上 [`r2-cors.json`](./r2-cors.json)（把 `AllowedOrigins` 改成你的 Pages 網址與自訂網域）：

```json
[
  {
    "AllowedOrigins": ["https://your-project.pages.dev", "https://your-domain.com", "http://localhost:5173"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["range", "if-match"],
    "ExposeHeaders": ["etag", "content-length", "content-range", "accept-ranges"],
    "MaxAgeSeconds": 86400
  }
]
```

PMTiles 依賴 HTTP **Range** 請求，`range` header 與 `etag` 曝露是必要的。驗證：

```bash
curl -sI -H "Origin: https://your-domain.com" -H "Range: bytes=0-16383" \
  https://tiles.your-domain.com/japan.pmtiles | grep -iE "206|access-control|content-range"
```

應看到 `HTTP/2 206` 與 `access-control-allow-origin`。若 PMTiles 載入失敗，前端會自動改用 OpenFreeMap 並在 Console 顯示原因。

> 💡 自訂網域可在 **Caching → Cache Rules** 為 `tiles.your-domain.com/*.pmtiles` 設定「Eligible for cache」，大幅減少 R2 讀取次數。

---

## 6. 部署到 Cloudflare Pages

1. 將專案推上 GitHub。
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → 選擇 repo。
3. Build 設定：

   | 項目 | 值 |
   |---|---|
   | Framework preset | `Vite`（或 None） |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
   | Environment variables | `NODE_VERSION=22`，以及所有 `VITE_*` 變數（Production 與 Preview 分別設定） |

4. **Save and Deploy**。之後每次 push 自動部署；PR 會產生預覽網址。
5. 自訂網域：Pages 專案 → **Custom domains** → 新增，並記得把網域加入 R2 CORS 的 `AllowedOrigins`。

`public/_headers` 已設定 `/assets/*` 一年 immutable 快取（檔名含 hash）與基本安全標頭。

> 也可用 CLI：`npm run build && npx wrangler pages deploy dist --project-name=japan-taxfree-map`（此時環境變數需在本機 `.env` 於 build 前設定）。

---

## 7. GitHub Actions：每 5 天喚醒 Supabase

Supabase 免費版連續 7 天無活動會暫停專案。[`keep-supabase-awake.yml`](./.github/workflows/keep-supabase-awake.yml) 會每 5 天呼叫 `ping()` RPC 並查詢一次 `stores`。

1. Repo → **Settings → Secrets and variables → Actions → New repository secret**：
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
2. **Actions** 分頁 → 選擇 *Keep Supabase awake* → **Run workflow** 手動測試一次。

> ⚠️ GitHub 會在 repo **60 天沒有任何 commit** 時自動停用排程 workflow，記得偶爾 push 或到 Actions 頁面重新啟用。

---

## 8. Google Form 預填回報

1. 建立 Google 表單，欄位例如：店家 ID、店名、地址、問題類型、說明。
2. 右上 ⋮ → **取得預先填入的連結** → 隨意填值 → 取得連結，從網址中找到各欄位的 `entry.123456789`。
3. 設定 `VITE_GOOGLE_FORM_URL`（`.../viewform`）與 `VITE_GF_ENTRY_STORE_ID`、`_STORE_NAME`、`_ADDRESS`、`_ISSUE`。

## 9. 廣告版位

- 版位：左側面板底部（`sidebar`）、店家抽屜底部（`drawer`）、手機地圖底部橫幅（`banner`）。
- 設定 `VITE_ADSENSE_CLIENT` 與對應 `VITE_ADSENSE_SLOT_*` 後顯示 AdSense；否則輪播 `src/config.js` 的 `AFFILIATES` 聯盟連結（已加 `rel="sponsored"`）。
- 使用 AdSense 時記得在 `public/` 放置 `ads.txt`。

---

## 10. 效能設計重點

- **WebGL 原生圖層**：沒有任何 DOM Marker；分類顏色、優惠券金框／金點都是 `circle` paint 表達式。
- **兩段式資料**：zoom < 11 只傳聚合網格（數百筆）；zoom ≥ 11 傳視野內最近 500 筆，再交給 MapLibre 的 supercluster 在 Web Worker 中聚類。
- **查詢最佳化**：`geom::geometry` 表達式 GIST 索引同時支援 `&&` bbox 與 `<->` KNN 排序；關鍵字用 pg_trgm GIN 索引。
- **請求節流**：`moveend` 300ms debounce、`AbortController` 取消過期請求、撈取範圍外擴 25%，在範圍內平移且結果未被截斷時不重新查詢。
- **底圖**：PMTiles 以 HTTP Range 直接從 R2/CDN 讀取，沒有圖磚伺服器；MapLibre 單獨分包以利長期快取。
- **狀態可分享**：地圖位置（`#map=z/lat/lng`）、篩選條件與選取店家（`?store=ID`）都同步到網址。

## 11. 退稅新制提醒

2026 年 11 月 1 日起，日本外國旅客免稅制度改為「リファンド（退稅）方式」：先付含稅價 → 出境時海關確認 → 由店家或退稅機構退款。站內說明以 `index.html` 的 `#tpl-news` 模板維護，規定如有更新請一併修改。

## 授權與資料

- 地圖資料 © OpenStreetMap contributors，底圖樣式 © Protomaps / OpenFreeMap。
- 示範資料（`src/demo-data.js`）的座標與地址為隨機產生，**不是**真實店址。
