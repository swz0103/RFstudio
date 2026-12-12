# RF Studio R2

本機優先 RF 工程工作站，開發版本 `0.50.0-alpha.30`。目前提供 Data Plot 預覽與 RF/表格資料匯入、XY/Smith/Polar、圖表與專案匯出。完整 RF Analysis、SOL/SOLT、De-embedding、正式桌面版及工作區永久儲存仍待驗收。原始量測檔與二進位專案應另行備份。

唯一現行規格：[RF Studio R2 統一產品與工程規格](docs/RF_STUDIO_SPEC.md)。需求、架構、驗收條件及未結案項以此文件為準；歷史由 Git 保存。

## 建置與單元測試

使用 Node.js 22+、npm 與鎖定的 TypeScript 5.8.3。

```sh
npm ci
npm test
```

建置會產生 `release/RF_Studio_R2_M1_preview.html`，此檔未納入 Git，需先建置再開啟。`npm test` 包含 clean build 與 Node 單元測試。

## 本機即時預覽

執行 `npm run preview:live`，開啟 http://127.0.0.1:4173/ 。修改 `apps/`、`packages/` 或建置設定後，成功建置才自動刷新網頁；編譯失敗保留最後成功畫面，錯誤顯示於終端。使用獨立的 `release/.live-preview/` 產物，不影響正式預覽建置；只監聽本機位址，不會發布至網際網路。可用 `RF_PREVIEW_PORT` 指定其他固定連接埠。

這是整頁刷新。工作區有未保存的已提交變更或 I/O 進行中時，開發預覽會延後刷新；保存成功後才自動刷新，亦可明示確認捨棄後重新載入。刷新後按「還原本機工作區」。暫態表單草稿、相機、模板及手動關閉／刷新不在此開發預覽保護範圍內，重要資料請匯出專案。請固定使用同一個瀏覽器與網址／連接埠，因為本機儲存依 origin 隔離。之後 UI／UX 改版可沿用此預覽入口；目前保留原操作介面。

## 瀏覽器驗證

```sh
python -m unittest discover -s tests/e2e -p test_runner.py
npm run test:e2e -- --list
npm run test:e2e -- --group all
```

`all` 包含 26 組既有 Chromium 腳本、2 組原生 Chrome/Chromium 回歸（含 Alpha 0.30 相容比對）及 2 組 localhost 儲存測試。可用 `--group legacy`、`--group native` 或 `--group storage` 單獨執行；任何選定測試失敗或受阻均回傳非零。Windows 優先執行 `native`；目前 Python legacy/storage 腳本需要 Linux `/usr/bin/chromium`、Python Playwright（legacy 另需 Pillow、openpyxl）。原生測試需 Node Playwright；`RF_PLAYWRIGHT` 可指定現有模組的絕對路徑，`RF_CHROMIUM` 可指定瀏覽器執行檔。未鎖定的 E2E 環境仍屬待補齊項。

相容比對必須從固定 Alpha 0.30 提交重新建置，不得使用現行分支產物：

```sh
git worktree add --detach ../RFstudio-alpha30 008b10d173a5c4f822aac70b0db510dc347c0fa2
cd ../RFstudio-alpha30
npm ci
npm run build
cd -
```

Bash 設定 `export RF_BASELINE_HTML="$(cd ../RFstudio-alpha30 && pwd)/release/RF_Studio_R2_M1_preview.html"`；PowerShell 設定 `$env:RF_BASELINE_HTML=(Resolve-Path ../RFstudio-alpha30/release/RF_Studio_R2_M1_preview.html).Path`。請從現行分支目錄執行。runner 檢查基準位置、提交與 tracked 檔案無修改，但不能單獨證明被忽略的 HTML 是新建置產物，因此仍須執行上述乾淨建置。測試的 set_content/hash bridge 不代表正式 origin 永久儲存驗收。

第二分支的 GitHub Actions [S0 驗證](https://github.com/swz0103/RFstudio/actions) 分開執行 core 與 browser 工作，僅文件修改不觸發。實際結果與限制見統一規格第 10 節。

曲線運算診斷：將 `RF_BASELINE_CURVES` 設為上述獨立 Alpha 0.30 建置的 `build/packages/chart/operations.js`，執行 `node tests/benchmark-curves.cjs`。比較 10k/100k 點六類運算的精確結果雜湊、五次耗時與程序記憶體峰值；數字是診斷資料，不是產品效能保證。

本機工作區：`保存本機工作區` 使用 IndexedDB v3 的單一原子 checkpoint（相容 binary codec）；`還原本機工作區` 完整驗證並取代目前工作區。不是自動儲存；同 origin 保存目前 checkpoint 與上一個已驗證版本（首次保存沒有上一版）；其他分頁保存後須先還原，避免無聲覆寫。`復原上一版` 先驗證後載入為未保存工作區，使用者確認後才保存；不自動覆蓋損毀資料。原始檔資料庫保留；另請使用二進位專案匯出備份。清除瀏覽器資料或配額回收可能移除本機資料。

### 可操作預覽與實際 UI 截圖

第二分支的每次工程 CI 會提供 `RF-Studio-HTML-<commit>` 及 `RF-Studio-UI-<commit>` Artifacts（30 天）。在 GitHub Actions 對應 run 的 Artifacts 下載 ZIP，解壓後以 Chrome/Edge 開啟 HTML；UI 套件內含實際 Chromium 截圖與可載入的 synthetic RF project。這是開發預覽，不是正式產品發布。亦可在 checkout 後執行 `npm ci && npm run build` 產生 standalone HTML，或 `npm run preview:live` 使用 localhost 開發預覽。

### 固定線上預覽（尚未啟用）

每次 core + browser 都通過後，CI 的 web-package job 才會提供 RF-Studio-Web-<commit>（index.html、revision.json、_headers）；可先手動上傳至 Cloudflare Pages Direct Upload。不包含使用者量測、示範專案或 repository 原始檔，但 HTML 包含可讀取的客戶端程式。從 file:// 或 localhost 遷移須先匯出專案再匯入；不同 origin 不共享 IndexedDB。

若要啟用固定網址自動部署，先由帳號擁有者建立 Direct Upload Pages project（Cloudflare production branch 保持 main；GitHub 來源仍為 refactor/scientific-plotting），配置 Cloudflare Access 保護正式 pages.dev 及所有 preview URL，實際以未登入瀏覽器驗證拒絕存取。設定 GitHub Repository Actions：secrets CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN（最小必要 Pages edit 權限）；variables RF_PREVIEW_CF_PROJECT（已建立專案名稱）、RF_PREVIEW_ACCESS_CONFIRMED=true。最後才於 repository Actions Variables 設 RF_PREVIEW_DEPLOY_ENABLED=true。未授權時保持關閉。CI 只部署完整驗收且仍是分支 HEAD 的版本；若有更新的提交則拒絕舊 run 部署。Access 設定仍需外部實測，開關不等於驗證保護。部署前 CI 另對現行正式網址與現行獨立部署網址發出不帶憑證的請求，要求 Cloudflare Access 登入轉址；不符合即拒絕部署。此檢查不能取代部署後的實際登入與新網址驗收。不得把 token 寫入 repo 或聊天。停止自動部署時將 enabled 設 false 並撤銷 token。

參考：https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/ 與 https://developers.cloudflare.com/pages/platform/known-issues/ 。實際部署目前未授權、未執行。
