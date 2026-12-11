# RF Studio R2 Alpha 0.21 — 品質審查與架構復盤

## 本輪交付
- 自訂 SVG 全圖寬高比（0.8–2.5；UI 0 為自動，模型省略欄位）；高度四捨五入至整數 SVG 單位。包含底部圖例，非 CSS 拉伸。
- 共用 model/plot-geometry.ts，渲染、viewport 與專案驗證使用同一幾何規則。自動比例維持原有 900×520 基礎及圖例延伸；自訂比例保留底部圖例空間，不足時拒絕而非擠壓數據或標籤。Smith/Polar 採等半徑，原始資料與數值域不變。
- 原生 dialog 唯讀專注檢視，獨立 SVG ID、Esc、關閉按鈕、原生焦點限制與回復；不複製工作區模型、不進歷史。不是全螢幕 API，也沒有在對話框內編輯、縮放或平移。
- SVG 單張/批次匯出寫入 width/height；PNG 使用同一 viewBox 及 exportSize，保留 DPI 容量限制。
- 舊 XY 工作區 extras.ratio（0 自動）支援範圍內遷移；超出範圍明確拒絕。V0.49 可輸入更寬範圍，且其 CSS ratio 不等同本版 SVG 畫布幾何；不是像素級復刻。
- 隱藏曲線重新顯示前預檢幾何；若圖例不適合，保留圖表及勾選狀態。自訂比例設定、圖例樣式、載入專案等亦有驗證。

## 架構取捨
- CSS 拉伸成本低但可能變形或與輸出不一致；採用共享 intrinsic 幾何。固定寬度使原有 X 軸及 Smith 標籤規則易維持；高度依比例及圖例空間計算。
- 不建立另一份 plot 或另存 focus 狀態。原生 dialog 使用唯讀獨立 SVG，而非移動原本事件綁定的圖表。需多生成一份 SVG，對大量資料的專注模式峰值記憶體尚未量測。
- 不改容器版本；0.20 實際 JSON/二進位讀取器保留新欄位，但 0.20 render 不會套用。正式向前相容與舊版保存仍需更全面測試。
- 33 個既有 packages TypeScript 檔案中 27 個原封不動，6 個修改：model/plot, plot-view、project/workspace, legacy、chart/multi, viewport。新增 model/plot-geometry。RF 解析與數值運算模組未修改；Smith 格線演算法未修改；V0.49 HTML SHA256 3bd9725c3d210658031ad4d6763145064b1d7995354563d895c793e5e9942641 與基準一致。沒有新增第三方依賴。

## 測試證據（最終版本）
- 基準 100/100；最終 Strict 乾淨建置及 106/106 Node 測試。6 項新增：範圍、共享 geometry、等半徑、輸出尺寸、兩種專案往返、舊比例遷移。
- 17 組既有 Chromium set_content 測試及 1 組新版測試皆通過。包含真實下載的 SVG 900×600、PNG 1800×1200，批次 PNG 1200×600 300 DPI（Pillow 獨立驗證）；自訂比例的實際滑鼠縮放、Undo/Redo、非法比例、圖例溢位/曲線顯示回復、六個 viewport、專注模式 Escape/焦點與唯一 DOM ID。腳本必要時使用 hash bridge，不是正式來源 WebCrypto 或 IndexedDB 驗收。
- 216 組以 0.20 真實 renderer 為對照的自動比例 SVG 全字串相等：3 種圖型 × 3 種 grid × 6 種 legend × 4 種曲線數量。只涵蓋此合成樣本矩陣，不代表所有情境。
- 實際 0.20 JSON/二進位 reader 讀取新版比例欄位通過。沒有重測百萬點效能、整體覆蓋率、Firefox/WebKit、實體手機、印刷或完整資安。

## 放行與缺口
開發版通過；不是正式產品。P0 IndexedDB 真實來源在 0.19 被政策封鎖，本輪不重跑同一阻礙。來源替換、舊 Smith/Polar 遷移、完整框架、原始資料不可變性、峰值記憶體等均未結案；見 backlog-r2.md。自訂比例限制 0.8–2.5，圖例過多會拒絕，四捨五入後 PNG 有正常像素誤差；唯讀專注模式與 V0.49 互動功能仍有差異。
