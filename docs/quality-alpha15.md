# RF Studio R2 Alpha 0.15 — 品質復盤

## 實作及設計決策

基準：由 Alpha 0.14 交付 ZIP 解壓縮，乾淨建置，79/79 單元測試通過。Alpha 0.15 保留既有 UI、RFSBIN01、資料模型及第三方依賴。

1. `ParsedCache` 新增 256 MiB 估算容量的准入控制。網路資料計算 typed array byteLength，表格使用每列、每欄保守估算，共用 worksheet 參考只計一次。拒絕超額新資料而不淘汰現有資料；同步 `get()` 的繪圖呼叫者仍可使用有效來源。並行完成的准入在 JS 同一執行緒逐次檢查；淘汰失效來源同時減少計數。
2. `storage.ts` 儲存前驗證來源識別、容量、雜湊；清單由 getAll 改為 cursor 逐筆讀取，只保留 ID/name；恢復指定來源改用單筆 get，重新驗證 bytes 類型、大小和 SHA-256。讀取交易以 complete 作為成功；blocked 之後若遲來的 open 成功則關閉連線。
3. CSV 解析早期限制實際欄位 token 與邏輯表格儲存格數（2,000,000），避免先建立大量欄位陣列才拒絕。分隔符偵測只截取第一行，不再 split 整個字串。缺值列保留。

## 替代方案比較

- LRU / 自動淘汰：目前同步繪圖依賴快取，淘汰有效來源會破壞圖表。准入限制較簡單且保持有效資料，缺點是開啟新專案時舊、新來源暫時共用預算，可能拒絕原本單獨可容納的專案。未來工作區 staging cache 可改善，但需處理實際峰值記憶體。
- 另建 metadata store：可以讓清單完全不讀 raw bytes，但涉及 IndexedDB schema 升級及資料一致性。因實機交易驗收尚被阻擋，先用 cursor；cursor 仍會逐筆 materialize raw record，不代表零複製。
- Blob / ArrayBuffer：未執行比較，不變更容器；不宣稱峰值記憶體或效能改善幅度。

## 驗證

- 最終 `npm test`：84/84，含新增 5 項單元測試。容量拒絕及重試、並行准入、共享 worksheet 與 network typed arrays 計數、儲存前置驗證、CSV 大量欄位與邏輯缺值列。
- 最終 `python tests/e2e/run_regression.py`：11 組全部通過。使用既有 set_content 測試及必要的 SHA-256 bridge；非真實永久儲存驗證。
- 本機 HTML 真實導航 `file://`：Chromium `net::ERR_BLOCKED_BY_ADMINISTRATOR`，未進入頁面。IndexedDB 讀寫、交易 rollback、upgrade blocked 的真實瀏覽器驗收未完成。
- TypeScript Strict 建置成功。未新增第三方套件。

## 剩餘風險 / 放行

開發版通過目前的測試；不符合正式產品放行條件。快取容量是估算的保留解析資料，不是整個 JS heap 硬上限，解析中間物件、原始資料、繪圖點、DOM 與 staging 均不包含。CSV 提前限制不代表 XLSX 所有異常或解壓資源問題均已處理。永久儲存 P0 仍未驗收；工作區控制器、React/Vite/Tauri、V0.49 完整 UI、原始資料不可變性、完整資安及效能比較尚未完成。本版未重跑百萬點效能與覆蓋率，不宣稱改善。下一階段優先真實儲存驗收、來源生命週期與正式 UI 功能移植，避免無止境重構。
