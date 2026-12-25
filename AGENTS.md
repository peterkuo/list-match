# list-match 專案規則

此為獨立的 GitHub Pages Web App（繁體中文顯示名稱：**名單對帳器**，公開網址：`https://peterkuo.github.io/list-match/`）。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節；無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案具體例外優先，用繁體中文（台灣）溝通。

- 每次施工先核對共用規範更新、`README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`、`docs/RIGHTS.md` 和 Git 工作區。
- 預設嚴格隔離不讀其他專案。拍板決策、技術取捨、解坑與收尾依共用庫 `docs/KNOWLEDGE.md` 維護。
- App 交付內容修改後先跑 `node tools/prepare-preview.mjs` 準備版號與 `offline.html`，再跑 `node --test tools/verify.mjs` 與產品測試。
- 版號使用小寫 `v` 加至少三位十進位整數（首版 `v001`）；Beta 期於畫面頁首與說明顯示 `v001 · Beta`，`version.js` 維持 `const RELEASE = 'v001';` 供快取與工具解析。
- 公開工具發布前須填妥 `tools/directory-names.json` 的 18 語系當地名稱，發布後同步 Local 清單並投遞或同步公開目錄 `webApps`。

## 本專案特有需求

- **純本機零上傳**：使用者貼上的名單極可能含姓名、電話、匯款帳號後五碼等個資，嚴禁任何網路上傳、嚴禁將名單內容寫入網址參數或 GoatCounter。
- **1 對 1 精確對帳不變量**：所有解析出的有效筆數必須滿足 `both + onlyA === totalA` 與 `both + onlyB === totalB`，不可靜默吞掉重複登記或缺少比對鍵的項目。
- **防公式注入 CSV**：匯出 CSV 須加 UTF-8 BOM（台灣 Excel 相容）並對 `=`、`+`、`-`、`@` 開頭儲存格做前置單引號防護。
- **純淨分享按鈕（R053）**：屬個人／私密名單處理工具，分享按鈕收進「？」說明視窗頂端，且只複製固定正式網址。
- **無廉價 emoji 按鈕**：介面圖示統一採線條 SVG；emoji 僅出現於內建範例名單內容（模擬真實 LINE 接龍雜訊）。
