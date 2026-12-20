# IndexedDB 原始檔儲存驗收（Alpha 0.30 基準）

驗收對象：`packages/platform/storage.ts`（資料庫 `rf-studio-r2` v2，store `rawSources`），以及 `apps/web/main.ts` 的匯入保存、「已保存清單」與「還原」流程。

## 執行方式

```
npm run build
node tests/e2e/storage-persistence.cjs
```

測試啟動本機 `http://127.0.0.1` 伺服器（真實安全來源，非 `set_content` 或 `file://`），使用 Playwright `launchPersistentContext` 的獨立設定檔目錄，在測試中完整關閉並重新啟動瀏覽器程序。可用 `RF_PLAYWRIGHT`、`RF_CHROMIUM`、`RF_RELEASE` 指定模組、瀏覽器與 release 目錄。已加入 `tests/e2e/run_regression.py`。

## 結果（Chromium，Linux headless，連續三次全數通過）

| # | 項目 | 結果 |
|---|---|---|
| 1 | 兩檔批次匯入後寫入 2 筆，主鍵為原始位元組 SHA-256（以獨立原生 IndexedDB 讀取核對） | 通過 |
| 2 | 相同位元組重複匯入不新增紀錄、不報錯 | 通過 |
| 3 | 瀏覽器程序重啟後：清單數量與檔名正確，逐筆還原、圖表重建，下載原始檔與匯入位元組完全一致 | 通過 |
| 4 | 交易中途失敗（第二筆 add 後注入 abort）：該批次無任何紀錄寫入；UI 顯示「永久儲存失敗，請匯出專案備份」，記憶體工作區仍保有兩個來源 | 通過 |
| 5 | 失敗後重試成功寫入 | 通過 |
| 6 | 竄改儲存內容的單一位元組：還原時以 SHA-256 拒絕（「完整性錯誤」），目前來源不被替換 | 通過 |
| 7 | 第二次重啟：4 筆仍在，未竄改紀錄位元組一致還原；全程無頁面例外 | 通過 |

## 範圍與未驗收項目

- IndexedDB 只保存**原始檔位元組與檔名**。圖表、標記、樣式、衍生曲線與歷史**不寫入** IndexedDB，關閉瀏覽器後需靠 `.rfproject` 匯出保存。原始檔與工作區快照的共同提交、重開與回復是下一個資料完整性門檻。
- 未驗收：Firefox／WebKit、實際配額耗盡（`QuotaExceededError`）、多分頁同時升級資料庫（`onblocked`）、瀏覽器清除網站資料後的提示、大型檔案（接近 64 MiB）實際寫入效能。
- 中途失敗以注入 `transaction.abort()` 模擬，未以真實磁碟或配額錯誤觸發。
