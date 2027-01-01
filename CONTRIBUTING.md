# 參與開發

歡迎回報問題和送修改。安全問題請照 [SECURITY.md](SECURITY.md) 私下回報。送進來的修改以 [Apache License 2.0](LICENSE) 提供。

## 回報問題

請附上版本、瀏覽器與重現步驟。首頁左側的「關於」裡可以複製診斷資料，內容沒有檔名和量測數值。量測檔常帶有公司或產品資訊，公開前先確認可以公開；不能公開時，用改過數值的檔案重現就好。

## 送修改

1. 從 `main` 開分支，一個合併請求只做一件事。
2. 環境與指令看 [README](README.md#開發)。送出前至少跑 `npm test`；改到畫面再跑 `npm run test:e2e`。
3. 開合併請求，照範本填寫。檢查全部通過才合併。

| 改了什麼 | 還要做什麼 |
|---|---|
| `packages/rf-core`、`analysis`、`calibration`、`rf-tools` 的計算 | 附文獻或推導，跑 `python tests/reference/run_public.py`，更新 [EVIDENCE.md](docs/EVIDENCE.md) |
| 新的校正或去嵌入方法 | 照 [ROADMAP](docs/ROADMAP.md) 最後的四項條件 |
| 專案檔格式 | 舊檔要能開啟並有測試；[規格](docs/RF_STUDIO_SPEC.md) 4.3 節與第 10 節的對照表一起改 |
| 使用者看得到的事 | 在 [CHANGELOG.md](CHANGELOG.md) 的「尚未發行」寫一行，說明對使用者有什麼不同 |

## 不接受的做法

- 為了讓檢查通過而放寬容許差、刪掉或跳過測試。預期值真的錯了，就附上獨立的依據再改。
- 執行時期的外部套件，或任何對外連線。
- 沒有依據的精度說法。
