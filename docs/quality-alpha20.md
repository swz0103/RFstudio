# Alpha 0.20 | 多圖配置、相容性與品質審查

## 決策與架構
- V0.49 實際 `dpRefresh` / `dp35Size` 支援 1/2/3 欄、每圖跨度 1–3、最小高度 0–2000。R2 維持既有單圖分頁，總覽提供上述欄數與配置。選取多欄時，總覽為唯讀 SVG 比較；使用「編輯圖表」進入完整面板。不複製 Plot/Source 或另存曲線，不依賴舊版全域狀態交換。
- `overviewColumns` 是工作區展示偏好，與既有 `plotView` 一樣不進圖表歷史；`Plot.tile` 是每張圖的可復原配置。兩者皆由 model/plot-view 統一驗證並進入 JSON/RFSBIN01 metadata，未增加專案格式版本。預設省略欄數代表 1 欄。舊 R2 0.19 能讀原始資料、曲線、標記及選取，但忽略新配置；若使用舊版另存，不能保證保留所有新設定。
- 新增 `apps/web/overview-layout.ts` 負責 DOM 控制與 CSS 布局。寬度低於 900 px 顯示 1 欄；900–1249 px 至多 2 欄；1250 px 以上可 3 欄。有效跨度隨畫面收合，儲存偏好不變。每圖高度為卡片最小高度而非 SVG 拉伸或匯出尺寸。
- 新舊方案比較：不採用複製工作區模型或額外快取，也不重用舊版臨時切換全域資料的方式；保留純 SVG 渲染器。多欄採用唯讀 tile，降低互動狀態耦合。尚未量測多欄效能，不宣稱加速。
- 核心 33 個既有 TS 檔案 28 個位元組一致。修改 `packages/model/plot-view.ts`、`plot.ts`、`packages/project/workspace.ts`、`binary.ts`、`legacy.ts`。RF 計算、Smith 格線、曲線渲染、解析器及 V0.49 封存全數未修改。

## 實際測試
- Alpha 0.19 baseline: 96/96；0.20: 100/100，TypeScript Strict clean build。新增四項單元測試：配置格式與邊界、SVG/歷史隔離、兩種專案往返、舊 XY 配置遷移。
- 15 組原回歸 + 長名稱額外測試 + alpha20 專屬測試 = 17 組 Chromium suites 通過。六種 viewport 320、384、600、768、1024、1366px 通過；實際下載兩種專案及三張圖 SVG ZIP。SVG 比對排除僅供操作的 root/data-legend style，其他內容一致。
- 實際 Alpha 0.19 讀取器（上一版工作目錄）成功開啟新版兩種格式，含非空 Touchstone 原始 bytes、S11 曲線及標記。新版拒絕無效欄數或跨度，保持原工作區。
- 初次單元測試預期多了一個 unpack 並不回傳的 operations 欄位，修正測試；初次瀏覽器比對包含了操作游標及 touch-action 樣式，改為僅排除這些 runtime style，不忽略其他 SVG 差異。最終測試通過。
- 既有 Chromium set_content 測試必要時使用 SHA-256 測試橋接，不等同實際安全來源/IndexedDB。永久儲存 0.19 被政策封鎖，本輪沒有反覆嘗試相同環境；仍為 P0。

## 補齊與限制
- 舊 XY 工作區多欄/跨度/高度現已遷移，使用合成的 V0.49 格式樣本，原始檔保持不變；只接受整數高度，舊版小數高度拒絕。仍不能完整遷移舊 active、比例、外觀、圖例位置、Smith/polar 及跨 mode store。
- 功能盤點：`parity-v49-alpha20.md` 為主要功能源碼矩陣，並非完整行為 parity。下一步圖表長寬比/專注模式、來源替換與舊複數資料遷移。
- 永久儲存、正式 React/Vite/Tauri、實際手機觸控、跨瀏覽器、峰值記憶體、完整覆蓋率與資安仍未驗收。沒有重跑百萬點效能；不得把測試數量當覆蓋率。
- 開發版放行：通過本輪範圍，不是正式產品放行。
