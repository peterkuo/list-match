# list-match 專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `list-match`（名單對帳器）專屬知識，隨專案 Git 保存。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

### 專案願景與「為什麼要做」
- 專治台灣團購主、福委、總務、班長面對「兩份混亂名單對不起來」（LINE 接龍 vs Google 表單／匯款明細）的日常痛點，一秒清洗對帳並產出可直接貼進 LINE 群組的催收文字。

### 🏛️ 不可動憲法原則
- 100% 純本機處理、零上傳、零外部執行期 CDN；名單內容絕不進入網址參數或瀏覽統計。
- 嚴格 1 對 1 配對不變量（`both + onlyA === totalA`、`both + onlyB === totalB`），不靜默吞掉重複登記或缺少比對鍵的項目。
- 介面恪守無印良品極簡克制（`TASTE.md`）：線條 SVG 圖示、禁用廉價 emoji 當主按鈕、`v001 · Beta` 與純文字 `by TaiOne` 低調同列顯示。

### 🗣️ 真人關鍵原話摘錄
- `2026-12-25`：「專治台灣團購主、福委、總務、班長的『兩份混亂名單對不起來』痛點（例如 LINE 接龍名單 vs Google 表單/匯款明細）。」
- `2026-12-25`：「全都做，一個對話負責一個 app，直接開工、git、gh 收尾、全程自己判斷、不要問我。」

## 💡 第二層：給人看的技術真相與決策依據

- `2026-12-25`｜重複登記與電話缺漏｜在 LINE 接龍裡同一人可能第一筆留電話、第二筆只寫姓名加購（例如「陳怡君 0923-456-789」＋「陳怡君 幫同事加購」）。若內部重複只按 `phone || nameKey` 分組會漏判，故智慧模式下改為優先按 `nameKey` 分組、僅在兩筆皆有不同電話／帳號時才拆分，避免誤判同名異人。
- `2026-12-25`｜Beta 語系範圍｜`zh-TW`、`zh-CN`、`en` 三語已完成 100% 翻譯；其餘 15 個語系核心按鈕、分頁、安裝與更新說明已完成翻譯，次要說明句暫回退英文，符合 Beta 期規範並通過 18 語系驗證；轉正前再一次補齊。
- `2026-12-25`｜`offline.html` 獨立腳本差異｜`offline.html` 不載入 `versions.js`，因此不含 `#versions` 元素；`app.js` 存取 `#versions`、`#activeVersion` 一律採可選鏈防護，避免離線單檔開機拋錯。

## ⭐ 第三層：核心決策與踩坑解法

### 關鍵決策
- `2026-12-25`｜匯出 CSV 加 UTF-8 BOM 與公式防注入｜台灣使用者多用 Excel 直接雙擊開啟 CSV，加 `\uFEFF` 避免中文亂碼，並對 `=+-@\t\r` 開頭儲存格前置單引號。
- `2026-12-25`｜分享鍵收進「？」視窗（R053）｜本工具處理私密名單，分享按鈕只放在「？」頂端且固定複製純正式網址 `https://peterkuo.github.io/list-match/`。

### 踩坑與解法
- `2026-12-25`｜`offline.html` 執行時 `TypeError`｜`el('versions').addEventListener` 在少了 `web:install` 區塊的 `offline.html` 上會因 `null` 中斷初始化 → 改用 `el('versions')?.addEventListener`，並把 `file:// offline.html` 核心點擊驗證列為發布必測。
- `2026-12-25`｜`smart` 模式內部重複漏判同名補單｜原 `findInternalDuplicates` 以 `phone || nameKey` 當鍵導致有電話與無電話的同名兩行未分入同組 → 改以 `nameKey` 分桶再依相異電話／帳號細分。
- `2026-12-25`｜Windows 無頭 Edge 啟動器提前 exit 0｜子行程接手並寫入 `DevToolsActivePort` → CDP 測試腳本應忽略 `code === 0` 並輪詢 `DevToolsActivePort`。

### 🚫 故意不做／已否決方案
- `2026-12-25`｜不把名單內容編碼進網址分享｜隱私與個資風險過高，違背零上傳底線。
- `2026-12-25`｜不將不同電話的同名者強制合併配對｜寧可留在「僅在 A／B」供人工一眼確認，也不默默誤核銷。

## 📥 第四層：近期討論收件區（待壓縮）

（目前無）

## 領域、參考來源與影響範圍

無指定強制母版。以專案第一、二層決議及對應的家族文件為準。未共用其他 App 的執行程式。共用建置工具來自 webapp-kit，修改相符語義、個資、匯出及復原時重驗本案及適用的使用情境。

```knowledge-links
{
  "app": "list-match",
  "domain": "文字／表格／開發者資料",
  "secondary": [
    "名單比對與本機保存"
  ],
  "families": [
    "KNOWLEDGE-TEXT-DATA"
  ],
  "links": [
    {
      "source": "table-to-csv",
      "version": "v001",
      "align": "表格輸出、分享隱私與手機頁首",
      "triggers": [
        "csv",
        "privacy"
      ],
      "type": "reference",
      "differences": [
        {
          "item": "本機保存 A、B",
          "reason": "本案原有重開及復原承諾，禁止外傳，沿用原始資料保留政策",
          "approval": "README.md 安全防誤觸、docs/HANDOFF.md 資料保存"
        }
      ]
    },
    {
      "source": "text-cleaner",
      "version": "v002",
      "align": "本機貼上、複製與清空復原",
      "triggers": [
        "clipboard",
        "undo"
      ],
      "type": "reference",
      "differences": []
    }
  ]
}
```
