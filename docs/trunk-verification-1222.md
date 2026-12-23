# 主幹 `refactor/scientific-plotting` 功能驗證（2026-12-22，提交 f8f0916）

## 結論
主幹的運算核心正確：單元測試全過，RF 演算法與 scikit-rf 及公開量測資料比對全過。
CI 從 12/18 起連續 93 次紅燈，原因不只一個（12/23 更正，先前只寫「測試跟不上介面」並不正確）。各次失敗的步驟：

| 次數 | 失敗的步驟 |
| ---: | --- |
| 62 | 正式校正資格閘門（其中 52 次部署檢查也一併失敗） |
| 20 | 瀏覽器回歸測試 |
| 8 | 外部參考比對與證據檢查 |
| 3 | 向量圖 PNG 匯出 |

資格閘門在取得獨立實測證據前，設計上就會失敗，所以修好測試後整條流程仍不會全綠。
3 支參考測試修正後在本機通過；瀏覽器回歸的 3 個失敗需併入 #129，另 1 支需 Alpha 0.30 基準，未在本機執行。

## 結果
| 項目 | 結果 |
|---|---|
| 單元測試 `npm test` | 559 / 559 通過 |
| scikit-rf／NumPy 參考比對（24 支腳本：TRL、多線 TRL、SOLT、12 項誤差、Cal Kit、PCB 標準、去嵌入、四埠、時域） | 全部通過（修正 3 支測試腳本後） |
| 多線 TRL 證據完整性 `validate_multiline_evidence` | 8 份報告、0 問題 |
| 演算法清單覆蓋、Cal Kit 實驗精修、校正資格記錄 | 通過 |
| 瀏覽器回歸 `run_regression --group all` | 29 過、3 失敗、1 需 Alpha 0.30 基準（CI 會建） |

## CI 紅燈原因與修正
1. **#127 引導式校正**：之後每個工具單獨開啟，並以引導模式呈現，多線 TRL 也有自己的步驟分頁。
   - 3 支參考測試仍點「展開全部」，再直接填表，因此找不到欄位。
   - 修正方式：改點「多線 TRL」或「TRL」，切到「完整設定」，再到「02 指定角色」步驟。
2. **dd159c0（12/22）**：多線 TRL 的反射、參考面、切換項改為必須明示選擇。
   - 測試沒有跟著補選，所以「執行」按鈕一直停用。
   - 修正方式：補選 short／thru-ends／resolved，即原本的預設值。
3. **瀏覽器回歸的 3 個失敗**（alpha16、alpha17_overflow、alpha28）：開啟中的 PR #129 已修正。
   - 已驗證：主幹合併 #129 後，這 3 支都通過。

修正內容在 `docs/trunk-ci-fix-1222.patch`，只改測試，不改產品程式。
修正過程中，數值比對都照原標準通過：瀏覽器 CSV 與 scikit-rf 誤差在 1e-8 以內。

## 部署現況
- 主幹 CI 已內建部署工作 `deploy-preview`：通過全部測試後，把同一份檔案部署到 Cloudflare Pages，且會先確認網站有 Cloudflare Access 登入保護。
- 啟用方式：設定變數 `RF_PREVIEW_DEPLOY_ENABLED`、`RF_PREVIEW_CF_PROJECT`、`RF_PREVIEW_ACCESS_CONFIRMED`，以及密鑰 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。
- rfstudio.pages.dev 目前確實要求 Cloudflare Access 登入。
- 更正（12/23）：這個工作已啟用、變數與金鑰也已設定，並執行過多次，但都停在「Verify opt-in and latest branch」。最可能是執行時主幹已有更新的提交（尚未證實）。網站上的版本是 12/20 手動上傳的。
