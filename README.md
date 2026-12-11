# RF Studio R2

本機優先 RF 工程工作站，開發版本 `0.50.0-alpha.30`。目前提供 Data Plot 預覽與 RF/表格資料匯入、XY/Smith/Polar、圖表與專案匯出。完整 RF Analysis、SOL/SOLT、De-embedding、正式桌面版及工作區永久儲存仍待驗收。原始量測檔與二進位專案應另行備份。

唯一現行規格：[RF Studio R2 統一產品與工程規格](docs/RF_STUDIO_SPEC.md)。需求、架構、驗收條件及未結案項以此文件為準；歷史由 Git 保存。

## 建置與測試

使用 Node.js 22+、npm 與鎖定的 TypeScript 5.8.3。

```sh
npm ci
npm test
```

建置會產生 `release/RF_Studio_R2_M1_preview.html`，此檔未納入 Git，需先建置再開啟。`npm test` 包含 clean build 與 Node 單元測試。

瀏覽器回歸：`npm run test:e2e`（既有 Python Playwright/Chromium 腳本，部分需要 Linux `/usr/bin/chromium`、Pillow、openpyxl）。新分支的原生 Chrome 與相容測試需另行執行：

```sh
node tests/e2e/alpha30.cjs
node tests/e2e/scientific-plotting-compat.cjs
python tests/e2e/storage.py
```

`RF_BASELINE_HTML` 必須指定從 `008b10d173a5c4f822aac70b0db510dc347c0fa2` 乾淨建置的 Alpha 0.30 HTML；不能指向當前產物。Node 腳本支援 `RF_PLAYWRIGHT`、`RF_CHROMIUM`；儲存測試需要可用的 localhost。所有測試須區分實際通過、失敗與受阻，set_content 不代表永久儲存驗收。
