# list-match 接手紀錄

## 施工前查核與適用條件

- 查核日期：`2026-12-25`（已完整閱讀 `C:\projects\webApp\AGENTS.md`、`webapp-kit\AGENTS.md`、`webapp-kit\START.md`、`webapp-kit\docs\TASTE.md`、`webapp-kit\publishing.md`）。
- 目標產品：**名單對帳器 (`list-match`)**，全裝置響應式（桌面左右雙欄／手機上下堆疊、單手直覺大按鈕）。無須特殊硬體、無 Siri 捷徑、無多份安裝。
- 公開範圍：公開 GitHub Pages（`peterkuo/list-match`，分支 `main` 根目錄），首發採 **`v001 · Beta`** 標記（使用者全權授權一次完成建置、驗收、Git、GH 發布與目錄佇列投遞）。
- R053 分享二分：因屬含個資之私密名單對帳工具，分享按鈕收進「？」說明視窗頂端，且僅複製純正式網址。
- TASTE 視覺對齊：無印良品極簡溫潤紙感配色（`#f5f3ec` / `#fffef9` / `#2c382f` / `#345747`）、統一線條 SVG 圖示、禁用廉價 emoji 充當主按鈕、`by TaiOne` 純文字與 `v001 · Beta` 同列低調顯示。

## 預覽編號與 Beta 狀態

- 正式預覽與發布號：`v002`（畫面顯示 `v002 · Beta`；`version.js` 為 `const RELEASE = 'v002';`）。
- `offline.html` 由 `node tools/offline.mjs` 產生，內嵌 `style.css`、`version.js`、`locales.js`、`matcher.js`、`app.js` 與完整 MIT 授權，無外部 CDN 或統計。

## v002 修繕紀錄（2026-12-26，依 `docs/REVIEW.md`）

- **關鍵 Bug 修復**：
  - `matcher.js`：`parseList` 在明確指定欄位（`colIndex >= 0`）時嚴格只從該欄位提取電話／帳號後五碼／手機末三碼，不再 fallback 到整行 `fullWork`。
  - `matcher.js`：`extractStandalonePhone3` 先剔除金額、數量與單位（如 `350元`、`100號`、`+2`），避免 `phone3` 模式誤判。
  - `matcher.js`：`detectDelimiter` 對逗號分隔要求 60% 以上含逗號且欄位數一致性 ≥ 70%，避免 LINE 接龍偶發逗號誤觸 CSV 多欄選單。
  - `app.js`：`#loadSample`、`#clearA`、`#clearB` 同步清空 `#resultFilter`；移除空的 `resultPanel` keydown 監聽器與 `cleanSettings` 空存檔；`dupes` 分頁點擊「僅複製名單」補上 A/B 組別與 `×次數`。
- **首屏層級重排與降噪（Top 2 & Top 3）**：
  - 頁首新增一句白話副標（「左貼接龍、右貼匯款，純本機 1 秒抓出誰沒付」），並將 `.inputs-grid`（A/B 名單）拉到最上方成為視覺起點，大幅改善手機首屏可見度。
  - 收斂頂部重複的 `#clearAll` 按鈕（保留 A/B 各自「清空」＋5 秒 Undo Toast），並在 A/B 卡片右上角新增「貼上」快捷鈕（支援剪貼簿讀取與覆蓋 Undo，無權限時自動聚焦並提示）。
  - 將 5 顆並排模式按鈕收斂為單一緊湊 `<select id="matchMode">`，全頁唯一實心森綠 `#345747` 專留給主輸出按鈕 `#copyLineMsg`。
  - 文案去工程師化（「整行清洗」→「整行完全相符」、頁尾改為白話核對摘要），並將 4 項常開基礎清洗內建、摺疊區「清洗與排除」精簡為高價值選項（去備註、忽略括號、排除關鍵字）。
  - `#toast` 升級為原生 `popover="manual"` Top Layer（R098），手機 `.mini-btn` 與摘要列對齊 44px 觸控熱區（R100）。
- **自動化驗收**：`node --test tools/verify.mjs` 22/22 PASS、`stability-lint list-match` 0 error / 0 warn、`stability-smoke list-match` 5/5 gates PASS。

## 歷史版本

- 首版 `v001`，`history/index.json` 為 `[]`，`tools/blocked-versions.json` 為 `[]`。

## 正式站瀏覽統計

- 使用 `taione` 的 GoatCounter（`https://taione.goatcounter.com/count`），僅在正式站 `https://peterkuo.github.io/list-match/`（含 `index.html`）頂層線上可見時統計一次固定路徑 `/list-match/` 與標題 `list-match`。
- 已透過 `verify.mjs` 單元測試驗證本機、離線檔、iframe 與私人參數隔離。

## 檔案分工與資料保存

- `index.html` / `style.css`：無印良品極簡 UI、桌面左右雙欄／手機上下堆疊、頂部安全區 `--top-gap`。
- `matcher.js`：純邏輯零 DOM 清洗與 1 對 1 對帳引擎（智慧／姓名／手機末三碼／帳號後五碼／整行清洗、TSV/CSV 欄位偵測、內部重複偵測、LINE 訊息格式與 CSV 防注入匯出）。
- `app.js`：介面互動、即時對帳、`localStorage`（`list-match.state.v1`、`list-match.language`）容錯保存、Toast 復原、剪貼簿複製與備援。
- `sw.js` / `site.js` / `download.js` / `versions.js` / `locales.js`：獨立瀏覽器自動更新／主畫面手動更新雙軌快取與 18 語系。
- `tools/icons.mjs`：程式產生 `icons/app-180.png`、`192.png`、`512.png`（簡約雙欄核對圖示）。

## 本機預覽、測試、建置及發布指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
node ..\webapp-kit\tools\stability-lint.mjs list-match
node ..\webapp-kit\tools\stability-smoke.mjs list-match
```

## GitHub 儲存庫、分支、Pages 來源、正式網址

- Repo：`https://github.com/peterkuo/list-match`（公開，`main`）
- Pages 來源：`main` 分支根目錄 `/`
- 正式網址：`https://peterkuo.github.io/list-match/`
- 最新提交 SHA：`8e39446403809e8fd9c32d3893cd30a5fb15b629`（初始 `v001 · Beta` 本機已提交；尚未建立 GitHub 遠端）。
- GitHub 建倉狀態：依全域 `gh-throttle.mjs` 保護機制，目前 `createRepository` 處於 GitHub secondary rate limit 冷卻（由 `antigravity-flip-score` 觸發，冷卻至 `2026-12-25T07:52:24.046Z` / 台灣時間 `15:52:24`），待冷卻結束後依序執行 `gh-throttle.mjs acquire` → `gh repo create peterkuo/list-match --public --source=. --remote=origin --push` → 啟用 GitHub Pages → 設定 About / Website → 驗證 HTTP 200。

## 共用測試清單與公開目錄

- `tools/directory-names.json`：已填妥 18 語系當地名稱並通過驗證。
- Local 測試清單：已寫入 `webapp-kit/catalog.local`（`"list-match": "名單對帳器"`）；執行 `--refresh` 時本機 4417 清單服務未啟動（`fetch failed`），待服務啟動或發布完成後補刷。
- 公開目錄佇列：待 GitHub Pages 部署完成且 HTTP 200 驗證通過後再執行 `directory-queue.mjs enqueue list-match --version v001 --url https://peterkuo.github.io/list-match/`。

## 已測項目與結果

- `node --test tools/verify.mjs`：21/21 PASS（含範本更新隔離、18 語系、離線單檔、GoatCounter 隱私隔離、孤兒控件、`matcher.js` 清洗與台灣團購範例 1 對 1 不變量、`phone3`/`acct5`/CSV 指定欄位）。
- `stability-lint list-match`：PASS（0 error, 0 warn）。
- `stability-smoke list-match`：PASS（5/5 gates）。
- 暫存無頭 Edge CDP E2E 驗收（已測畢刪除）：PASS — 桌面 `1280×800` 與手機 `390×844`（`zh-TW`、`de`、`ar` RTL）無水平溢位、`v001 · Beta` 與 `by TaiOne` 標記、範例載入（僅 A=3 / 兩邊=7 / 僅 B=2 / 重複=2）、TSV 欄位選單自動顯示、LINE 催收訊息複製、分頁切換、篩選、`acct5`/`phone3` 模式、CSV 匯出、對調／清空與 Undo 復原、`localStorage` 重整還原、「？」視窗與分享純網址、`file:// offline.html` 完整互動，0 筆 `console.error`、`pageerror` 與失敗請求。

## 實機待測項目與下一步

- 待實機確認 iOS Safari / Android Chrome「加入主畫面」頂端安全區留白、剪貼簿權限與實際貼上 LINE 群組排版。
- 轉正（移除 Beta）前可再針對 16 個次要語系補齊完整 `helpIntro`/`empty*`/`toast*` 翻譯（Beta 期已完整涵蓋核心按鈕、分頁、安裝說明與 `zh-TW`/`zh-CN`/`en` 全量文案）。

- 2026-12-27 (v003): 依 R105/R154 補齊 `[hidden] { display: none !important; }` / `#toast:not(:popover-open):not(.show)` 防護，`stability-lint` 0 錯誤與 `stability-smoke` 8/8 通過。

## 2026-12-28 v004 · 雙頁對帳與輸出

- [核心任務及裝置條件](../tools/test-profile.json)。本機名單自動保存、零上傳、整行原文及逐筆對帳沿用原定案。整行模式保留空格、大小寫、標點與純表情，略過空白行，智慧比對另行運作。空 A 不報全對。每頁 200 筆，複製與 CSV 仍取完整篩選結果。
- 多頁以顯示時的欄位為基準，儲存時重讀，分欄合併，同欄衝突保留雙份選擇。清除復原只還原本次涉及且未再修改的欄位。原 5 秒復原期限不延長。若在其他頁進行很長的輸入，回來時可能已過期。
- R219 r3、R220 r2、R221 r2、R223 r4、R225 r1、R227 r1 已核對。R204 r3、R224 r2 適用。無分享草稿及最優解承諾。來源為文字表格家族與本案知識庫的兩個設計參考，無反向待辦。比對定義、保存名單與特定衝突選擇只適用本案。
- node --test tools/verify.mjs tools/regression.test.mjs 共 26 項通過，lint 0 錯誤及警告，穩定性 8 關。使用 Chrome、Playwright 與隔離合成資料，Windows 中文空白路徑單檔可操作。24 組邊界畫面，84 項中 54 項軟體通過，30 項真實剪貼簿、LINE 及安裝環境仍待實機。阿語 RTL 操作及提示已測，語言人工校訂待確認。
- 兩種視窗各以空白及 1200 筆執行雙頁正反序、各 10 輪並行，逐筆重載比對。另測同欄衝突、清空後延遲通知、更新 B 後復原 A、交換及完整匯出。曾在 5 秒內跨頁逐字重填整份長清單導致按鈕逾時，另驗整份貼上及原欄末尾追加，復原在期限內生效。保留歷史 v003，僅本機提交，待獨立複驗及實機。
