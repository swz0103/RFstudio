# RF Studio R2 Alpha 0.29 — 品質審查與 UI 精修

## 實際交付
- 基準：重新解壓 Alpha 0.28 並執行 151/151 Node 測試。
- 新增 StyleLibrary、樣式捕捉與套用；同圖型的共用外觀與 Smith/Polar 專屬設定一起保存。保留缺省欄位的原始語意，避免默認樣式被強制轉換。
- 工作階段共用的樣式庫，最多 32 筆、名稱 1–64 字元、同圖型名稱不區分大小寫；JSON 128 KiB 限制；匯入先完整驗證、確認後整體取代。未知欄位白名單捨棄；文字使用 DOM textContent，不直接注入 HTML。
- 樣式僅包括 common/smith/polar；不包括工程範圍、曲線、資料、標記、圖例配置或比例。套用先渲染預檢，再沿用既有工作區歷史。管理庫本身不是工程 Undo/Redo；重新載入頁面須匯入備份。
- UI 第一階段：保留 Logo、淺藍波紋與可收合導航，導覽當前連結高亮、統一卡片圓角與背景、圖表屬性折疊面板分層、資料選取提示及手機樣式。不是完整產品 UI 重設計。

## 架構比對
既有 packages TypeScript：45/45 位元組一致。新增 style-library.ts；UI 增加 style-library-controls.ts，main 只接入 library instance 與既有 preflight/render/commit。其他變更為 workspace-shell.ts、workspace.css、測試、版本及文件。V0.49 基準位元組一致。未新增第三方依賴。

## 實際測試
- Alpha 0.29: 155/155 Node tests，TypeScript Strict clean build。
- 26/26 Chromium set_content suites，含新樣式庫測試、六種寬度、Smith 12 組中央刻度座標與文字邊界、所有既有圖表/來源/專案回歸。
- 測試 harness 依必要使用 hash bridge；不是正式 file:// 或 HTTPS / IndexedDB 儲存驗收。
- 新增樣式庫單元 4 項：範圍保護、缺省語意、隔離與往返、容量及惡意欄位。新瀏覽器測試實際下載、匯入、套用、Undo/Redo、原始資料不變、刪除、錯誤匯入與導覽；新功能完整操作主要以 Smith 合成樣本驗證，XY/Polar 由領域模型測試及舊功能回歸支持，尚非新庫每一圖型完整端對端驗收。

## 尚未驗收與下一步
P0 IndexedDB 真實持久化仍未驗收，這輪未重複受阻測試。工作區完整命令式控制器、強不可變原始資料、峰值記憶體、React/Vite/Tauri、跨瀏覽器、真實手機、完整資安仍待做。RF Data Analysis、SOL/SOLT 等尚未完成實作。UI 0.30–0.32 為目標範圍，採共用設計系統與工程模組並行，不保證版本號即完成。
