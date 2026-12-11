# RF Studio R2 Alpha 0.26 — 開發版品質審查

## 實際交付
- 圓圖局部檢視：明示啟用，1–8 倍，滾輪以指標定位、按鈕、雙指捏合、拖曳、方向鍵、+/−、Home，重設及退出回復原 viewBox。拖曳模式取得 pointer capture；取消／失去捕捉後清除相應手勢。
- 專注視窗共用相機控制，適用 XY、Smith、Polar 的局部觀看；主工作區 XY 工程縮放操作保持原樣。兩個相機獨立，退出視窗不影響主圖。局部模式與圖例拖曳互斥；停用後回到原本互動。
- Smith 格線專屬模板：RF Studio Smith Appearance v1，`.rfsmith.json`，明確白名單、16 KiB 上限、嚴格驗證，匯入只載入表單，按套用後才修改圖表並沿用既有 Undo。非格線欄位不納入模板，避免意外修改資料、半徑及曲線。此模板不包含共用圓圖外觀；該外觀仍使用既有 `.rfstyle.json`。

## 架構與決策
`packages/chart/camera.ts` 為純函式，相機座標使用 SVG 內部單位，而非阻抗或複數單位；同一縮放因子套用 X/Y，限制在原完整 viewBox 範圍。`apps/web/camera-controls.ts` 負責 DOM、輸入事件、相機暫態，無專案／來源／history 依賴。以 `getScreenCTM().inverse()` 取得實際變換後的比例座標，並在手指數量改變時重建手勢基準。相機只改變當前 SVG 的 viewBox，不修改其子元素、工程設定、曲線或格線。專注視窗同一套控制，不建立新領域資料。輸出重新渲染完整圖表，未使用 DOM 當前相機狀態。

比較替代方案：若把平移加入 RF 半徑／工程資料，會使格線中心、頻率 Marker 與輸出語意耦合；若用 CSS 非等比例拉伸，圓形可能失真；若引進完整繪圖框架，將提高遷移成本。本輪選擇獨立、暫態、等比相機。限制是圖表重繪、切換或關閉視窗後局部狀態重置，不寫入專案、歷史或樣式，且目前不支援匯出局部畫面。此為明確產品決策，非持久相機功能。

Smith 格線模板以原 `validateSmithAppearance` 驗證，明確序列化八個支援欄位；不依賴一般外觀模板格式，也不新增第三方套件。讀檔後檢查請求序列與面板仍連接 DOM，避免過期非同步結果套到新表單。

## 實際測試
- Alpha 0.25 原始碼乾淨建置：132/132 單元測試通過。
- 最終 Alpha 0.26：137/137 Node 測試，TypeScript strict 乾淨建置、循環依賴檢查等既有測試通過；新增 4 項相機數學測試、1 項模板測試。詳 `test-results-alpha26.txt`。
- 最終 23/23 Chromium 測試腳本（22 組既有 + alpha26），分三批執行、每批最多 3 個獨立 Chromium；所有 exit code 0。詳 `browser-results-alpha26.txt`。`npm run test:e2e` 已更新為可依序重現同組腳本。
- 新腳本實際滑鼠、滾輪、鍵盤、CDP 觸控事件、獨立專注視窗、Escape、重設、六種視窗寬度、Polar/XY 分離、無未捕捉錯誤。相機使用前後 JSON plots 深度相等，SVG 匯出位元組相等，SVG 子元素一致；未另外作 PNG 位元組相等比較。模板實際下載、匯入、套用、Undo，確認不改變 rfRadius。
- 原 12 組 Smith Z/Y/Z+Y 模式與半徑 1/2/5/10 實際標籤座標、文字邊界測試重新通過。原 `packages/chart/smith.ts` 完全未改；41 個既有 packages TypeScript 檔案 40 個位元組一致，僅修改 `model/smith-appearance.ts` 新增模板編解碼，另外新增 `chart/camera.ts`。V0.49 baseline SHA256 `3bd9725c3d210658031ad4d6763145064b1d7995354563d895c793e5e9942641`，保持不變。
- 實際檢視 `release/alpha26-focus.png` 和 `release/alpha26-mobile.png`；局部裁切為刻意放大行為，不代表曲線或刻度消失於完整輸出。
- 測試開發中發現兩個測試假設錯誤：Escape 後需等待 dialog close 移除；沒有圖表設定時 `settings` 為可選欄位。已修正腳本並重新執行最終回歸，不是忽略失敗。

## 剩餘阻礙
持久儲存仍為 P0：先前實際來源導航被環境政策封鎖，本輪沒有重試相同阻礙。CDP 是 Chromium 觸控模擬，不是真實手機；Firefox/WebKit、實機、多指異常手勢、列印與完整資安仍未正式驗收。未測大型資料峰值記憶體或百萬點效能。本輪沒有完成完整工作區控制器、React/Vite/Tauri、Polar 進階樣式、指定點數散佈圖、完整自訂模板庫、來源操作歷史或 SOLT。所有缺口留在 backlog，不宣稱正式產品完成。

放行範圍：Alpha 0.26 開發版，非正式產品。下一階段優先補齊指定點數散佈圖、Polar 專屬樣式、工作區控制器及遺留項目。
