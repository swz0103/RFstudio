# RF Studio R2 — Alpha 0.10 品質紀錄

## 實際交付及審查
- 基準：使用 Alpha 0.9 source ZIP 重新解壓縮，乾淨建置，50 項原始單元測試通過。
- P1：舊 JSON 逐位元組數字陣列封裝可能造成大型配置。新增 `packages/project/binary.ts`，Blob 原始位元組封裝，不經數字陣列或 Base64；支援舊 V1–V3 JSON 讀取。另保留 JSON 相容匯出。非串流、非壓縮格式，仍需要 Blob 和每個來源的雜湊緩衝區。
- P1：原始資料與中繼資料分別驗證 SHA-256。二進位封裝會複製原始來源為 Blob 快照；驗證輸出的實際位元組。不是電子簽章，不能防止有能力重新計算雜湊的攻擊者；不表示原始量測資料的真實性。
- P1：封裝／讀取共用來源識別、大小限制、中繼資料、工作區設定驗證；來源 ID 仍是內容雜湊，不同副檔名且相同內容在同一專案明確拒絕，避免錯誤沿用解析結果。仍需建立完整解析身分模型，並驗證持久儲存行為。
- P1：二進位標頭、長度、雜湊、來源唯一性及工作區相依性在載入前檢查；驗證失敗的測試案例保留現有工作區。載入完成或失敗會清理不屬於當前來源的解析快取。尚未完成並行匯入／載入交易隔離、所有 UI 例外的原子回復及長時間記憶體壓力測試。
- P1：來源數量上限 256、單一來源 64 MiB、總來源 128 MiB、中繼資料 4 MiB；舊 JSON 讀取 64 MiB，原始位元組總量限制 16 MiB。這是保守資源上限，非已測定可處理容量，舊大型 JSON 可能被拒絕，須保留舊版及原始檔。未涵蓋所有解壓／解析後資料規模。

## 二進位格式 RFSBIN01
8 bytes ASCII magic `RFSBIN01`；4 bytes little-endian uint32 manifest byte length；64 bytes ASCII lowercase SHA-256 hex of manifest；UTF-8 JSON manifest；依 manifest.sources 順序串接未壓縮來源位元組。每個來源記載 id（SHA-256）、name、length，offset 由累積長度計算。manifest 仍保留工作區 schema V2/V3、view、plots、operations。拒絕多餘尾端、截斷、無效長度、重複來源及雜湊不符。舊版軟體不支援此二進位容器；使用 JSON 相容匯出以便舊版讀取（衍生曲線仍需 V3）。

## 測試證據
- `npm test`：56/56 通過，包含基準 50 項及 6 項新增測試；Strict/noEmitOnError/noUnusedLocals/noUnusedParameters 乾淨建置。
- `npm run test:e2e`：7/7 回歸腳本通過（Alpha 0.4–0.10）；真實下載二進位專案，Python 獨立解碼與雙層雜湊確認，重新開啟標記，損壞中繼資料與來源拒絕，原工作區保留；384px 無橫向溢出；測試期間無頁面例外。以內容載入，環境缺 WebCrypto 時使用 Python 雜湊橋接；IndexedDB 未驗證。
- `storage-size-alpha10.txt`：1 MiB 合成原始資料（0–255 循環），二進位 1,048,859 bytes，舊 JSON 3,743,944 bytes。僅檔案大小比較，非記憶體／速度量測。未測試 128 MiB 上限。

## 尚未符合正式放行
- P0：IndexedDB 持久保存、資料庫升級、配額及重新整理讀回尚未驗收。
- P1：Web main.ts UI 責任仍過多；專案層仍依賴 chart 設定驗證；應進一步獨立工作區控制器及圖表領域模型。來源型別／TypedArray 的執行期不可變性未全面實現。二進位封裝改善不等於完成整個資料層。
- P1：正式 React/Vite/Tauri、V0.49 完整 UI 與外觀、非 XY 遷移尚未完成。大型解析後資料、並行交易及真正峰值記憶體需測試。
- P2：完整覆蓋率、安全審查、真實量測樣本與 Android 實機仍待驗證。未重新執行 Alpha 0.9 百萬點繪圖 benchmark；本次是儲存大小測試。

本版是開發驗證交付，不是正式產品驗收。原始檔及舊版基準應保留。
