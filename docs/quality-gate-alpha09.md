# RF Studio R2 — Alpha 0.9 品質閘門與架構審查

**版本：** 0.50.0-alpha.9。**性質：**開發驗證版，並非正式產品驗收。
本版延續上一輪尚未封裝的 Alpha 0.9 工作目錄；範圍為 M0/M1/M2 的核心與繪圖移植，不新增 RF 校正或分析模組。V0.49 基準 SHA-256：`3bd9725c3d210658031ad4d6763145064b1d7995354563d895c793e5e9942641`。

## 1. 修正與證據

| 等級 | 缺陷／風險 | 處理與證據 |
|---|---|---|
| P0 | CSV 中間空白列與 XLSX 缺列可能被省略，造成曲線跨接 | 保留空白列／缺列；CSV 單元測試及兩種格式的實際 SVG 路徑測試確認分段；CSV 尾端空白行不視為新量測列。 |
| P0 | XLSX XML 或關聯資料被破壞但仍可解碼 | 對讀取的 XML/RELS ZIP 項目驗證 CRC32；獨立產生損毀樣本，驗證拒絕匯入且不加入資料來源。CRC 不等同密碼學認證。 |
| P1 | XLSX 重複儲存格或錯誤列位置 | 攔截重複位置、非遞增列號及列欄越界；重複位置由實際瀏覽器測試。 |
| P1 | 表格採 JavaScript Number 寬鬆轉換 | 僅接受十進位與科學記號；拒絕 0x、0b、Infinity 與溢位；單元及瀏覽器測試。 |
| P1 | 專案／繪圖套件耦合 | 共用 Network、Dataset、Source 型別移入 model；繪圖不再依賴 project 或 platform。自動檢查已編譯 package runtime 依賴圖與循環。此檢查不等同完整型別依賴圖或所有架構規則。 |
| P1 | Worker 解析錯誤被主執行緒再次解析；資源清理分散 | BrowserParser 封裝 Worker、逾時與清理。輸入錯誤不重試；基礎設施失敗才備援。測試以模擬 Worker 證實收到輸入拒絕後不會接受有效備援結果，且已 terminate；另以瀏覽器實際 Worker 匯入回歸。 |
| P1 | 史密斯圖使用 ts-nocheck | 補齊格線、座標、區間、標籤型別；確定性及有限座標測試，Z/Y/ZY 回歸。未執行與 V0.49 的固定字型像素差比對。 |
| P1 | Web UI 內重複實作曲線來源與索引驗證 | `packages/app/resolve-plot.ts` 統一純函式解析曲線、衍生運算、標記及索引驗證；來源查詢注入，不依賴 DOM；專案還原預先渲染驗證圖表。拒絕空白、十六進位、額外索引及非整數。 |
| P2 | 降採樣／座標範圍產生額外陣列 | 座標範圍使用 iterable；合併連續缺值斷點並保留各有效段極值；頻率轉換在建立點時直接進行。 |
| P2 | 編譯可能保留舊版輸出、未使用程式碼 | 建置先清除 build 目錄；Strict、noEmitOnError、noUnusedLocals、noUnusedParameters。所有新增程式不以 ts-ignore/ts-nocheck 略過檢查。 |

## 2. 實際架構

- `packages/model`：共用量測、來源、表格資料型別與 SHA-256；仍需加強型別及執行期不可變性。
- `packages/binary`：共享 CRC32，避免 Excel 解析器依賴繪圖匯出模組。
- `packages/parsers`：Touchstone 與通用表格/XLSX 解析。
- `packages/chart`：XY、史密斯圖、極座標、座標變換、繪圖數值運算與匯出核心。
- `packages/app`：History 與純函式曲線解析，開始分離應用層和 UI。
- `packages/project`：專案封裝、驗證與舊資料遷移；目前仍依賴 chart 的圖表設定驗證，未形成完整獨立領域模型。
- `packages/platform`：IndexedDB 儲存；本版仍未在有效持久化來源驗收。
- `apps/web`：UI 與瀏覽器適配；Worker 管理已獨立，主程式仍需拆分 UI 控制、工作區狀態、匯出流程。尚非 React/Vite 正式架構。
- `packages/rf-core` 等其他功能尚未實作完整 RF 網路數學；曲線純量運算不得當作網路參數轉換。

## 3. 測試與重現

- Node.js 22.16.0 / TypeScript 5.8.3；`npm test` 從乾淨建置執行全部單元測試。
- `npm run test:e2e` 執行六組 Playwright Chromium 回歸；目前腳本使用 Linux `/usr/bin/chromium`，需要 Python、Playwright、Pillow、openpyxl。以 HTML 內容載入，缺 WebCrypto 時使用測試雜湊橋接；不能據此宣稱部署後的永久儲存已驗證。
- `npm run benchmark` 執行 10k/100k/1M 合成 XY 點 SVG 生成測試。預熱後各五次，報告中位數；不包含匯入、建點、DOM、互動和畫面更新時間。保留點數與極值驗證一併記錄。heap delta 不是峰值，也不能用來宣稱記憶體改善百分比。
- 單元測試、瀏覽器測試、效能紀錄分別見同目錄 test-results-alpha09.txt、browser-results-alpha09.txt、benchmark-alpha09.txt。

## 4. 正式放行阻礙（尚未關閉）

| 等級 | 未完成事項 | 放行條件 |
|---|---|---|
| P0（驗收阻礙） | IndexedDB 持久化與跨重新整理讀回未驗證。localhost 與額外的 route-intercepted HTTPS 來源測試均受執行環境限制。 | 在實際安全來源驗證原始位元組、SHA-256、交易、配額失敗、資料庫升級、重啟讀回與備份還原；未完成前保留手動專案匯出。 |
| P1 | JSON 專案以數字陣列封裝位元組；高容量時仍可能有記憶體壓力；解析快取及原始資料生命週期缺少完整資源預算。 | 導入有大小上限與串流／二進位封裝的資料層，測試多檔與配額失敗。 |
| P1 | 專案圖表設定驗證仍位於 chart；Web 主程式有全域可變狀態與過長 UI 函式；目前檢查是編譯後 runtime 圖，不是完整原始碼型別圖。 | 獨立圖表領域模型／設定驗證，進一步拆分應用指令、UI 與平台；建立完整依賴規則。 |
| P1 | TypeScript readonly 不保證 TypedArray 位元組不可變；Network/Dataset 的 sourceId 需統一回填。來源目前由原始檔與 Trace 的 SHA-256 關聯追蹤；相同位元組、不同副檔名的解析身分需明確處理。 | 確立資料所有權、不可變 API 及來源模型，新增同雜湊不同解析方式、重新載入和多來源測試。 |
| P1 | 數值驗證未覆蓋所有極端浮點值、單位相容性及正式 RF 數學參考；Touchstone 2.0 仍部分支援。 | 以獨立黃金樣本、規格及參考工具驗證；定義缺值、單位和複數波定義，擴大異常輸入測試。 |
| P1 | V0.49 正式 UI、完整外觀、非 XY 遷移尚未移植。 | 功能／視覺驗收、真實量測樣本與遷移測試；舊資料不能無提示丟失。 |
| P2 | 100 萬點只測 XY SVG 核心；圓形圖、大量圖表、長時間操作與端對端效能未驗收。 | 在 Web/桌面平台測完整流程、峰值記憶體、最差延遲。 |
| P2 | 尚無覆蓋率報告、完整資安審查、Android 實機及正式 React/Vite/Tauri 建置。 | 建立 CI、涵蓋率與跨平台測試，執行獨立審查。 |

本版僅可作為開發驗證交付，不通過 R2 正式產品放行。保留 V0.49 與 Alpha 0.8 基準。測試通過不代表無缺陷。
