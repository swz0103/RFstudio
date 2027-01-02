# RF Studio

在自己電腦上整理、校正與繪製 RF 量測資料的工具。一個 HTML 檔，不用安裝，檔案留在本機。

## 使用

下載或建置 `RF_Studio.html`，用 Chrome 或 Edge 開啟；Firefox 與 Safari 也能用，但存檔時會下載一份新檔，不能直接寫回原檔。線上版：https://rfstudio.pages.dev （不用登入）。

| 頁面 | 做什麼 |
|---|---|
| 首頁 | 開啟專案、匯入、最近的專案（點一下預覽，點兩下開啟） |
| 校正 | 2 埠與 4 埠校正（SOLT、TRL、多線 TRL、SOL）、2 埠 LRM 與 LRRM、從檔案算出 TRL 的線長和線的阻抗、各方法一次比較、扣焊墊（驗證中）、從儀器校正檔找出漏算的轉接頭（自行推導的算法）、去嵌入（左右治具各一檔，或只有一片直通板）、線長設計、校正件參數萃取（可整組）；結果可顯示誤差範圍 |
| 曲線圖 | 圖與表格並排的視窗。直角座標、史密斯圖、極座標；標記、參考線、局部放大、多圖合成；輸出 PNG、SVG、PDF。座標軸可設刻度間距、數字格式、反向與斷軸。表格可放文字與日期，加欄、改名、搬移、整欄或單一格公式、遮罩、色圖與分布圖 |
| 方塊圖 | RF 系統與 MMIC 電路圖；直角、直線、曲線連接線，共用的背景頁與標題欄 |
| 原理 | 每種校正方法、去嵌入、扣焊墊與方法比較的公式、推導和論文出處；旁邊是目前專案的檔案在每一步算出的數字 |

按 F1 看使用說明，會直接開到目前的頁面，快捷鍵也在裡面。按 Ctrl+F1 收起工具列。

可匯入 Touchstone（S1P–S16P、TS，1.x 到 2.1；S、Y、Z 參數）、CITI、CSV、TXT、TSV、XLSX（公式用 Excel 存下的結果），以及 PNA 網路分析儀含二埠校正的 CSA。儀器匯出的 CSV（前面有說明、單位列、多段數據）和 Big5、UTF-16 文字也能直接打開；略過或換算了什麼，畫面會說明。

Visio 圖檔（.vsdx）打開後會成為方塊圖的頁面，外形、文字、顏色和接線都可以再改。巨集不會執行；EMF 圖片和漸層不會照原樣帶入，畫面會列出。方塊圖也可以存成 Visio 檔，元件、群組、文字和黏住的連接線在 Visio 裡都能繼續改。

**存檔**：`Ctrl+S` 把專案寫成 `.rfproject`，內含原始量測檔。也可以在瀏覽器裡留一份，但清除瀏覽器資料就會消失，重要資料請存成檔案。不同網址的瀏覽器資料互不相通，換網址前先存成檔案。

誤差範圍由你填的量測重複性推算，標準件的定義當作正確，所以是最少會有的誤差。校正結果的準確度取決於量測與校正件；軟體的計算以公開量測資料和獨立程式比對，不等於正式計量資格。

## 開發

需要 Node.js 22 以上。

```sh
npm ci
npm test
npm run preview:live
```

- `npm test`：編譯、產生 `release/RF_Studio.html`、執行單元測試。
- `npm run preview:live`：開啟 http://127.0.0.1:4173/ ，改程式後自動更新；有未存的工作時會先等你確認。

### 目錄

| 位置 | 內容 |
|---|---|
| `apps/web/` | 介面。`main.ts` 是起點，`start.ts` 組合各頁，`project.ts` 管資料與存檔；`cal`、`theory`、`chart`、`data`、`diagram` 是各頁面，`browser` 是下載、讀檔等瀏覽器功能 |
| `packages/` | 計算與資料：`rf-core`、`calibration`、`analysis`、`chart`、`parsers`、`model`、`project`、`platform`、`app` |
| `scripts/` | 建置、本機預覽與發行說明 |
| `tests/unit/` | 單元測試 |
| `tests/e2e/` | 在瀏覽器裡操作正式產品的測試；`analysis` 那一組測的是另一個有「計算」分頁的檔案 |
| `tests/reference/` | 用公開量測資料與 scikit-rf 等獨立程式比對；`engine/` 是比對用的 Python 校正程式 |
| `tests/benchmark/` | 效能比較 |

### 沒有放進產品的「計算」分頁

濾波器、元件、擬合、規格檢查等 18 項工具在 `apps/web/tools-page.ts` 和 `apps/web/rf/`，產品檔案沒有它們。`npm run build` 另外產生 `build/RF_Studio_analysis.html`，是同一個程式加上這個分頁，只用來測試，不發行。要接回產品，把 `apps/web/main.ts` 改成和 `apps/web/main-analysis.ts` 一樣。

### 瀏覽器測試

```sh
npm run test:e2e
```

只跑一組：`npm run test:e2e -- --group pages`（或 `files`、`analysis`）。需要 Playwright；`RF_CHROMIUM` 可指定 Chromium 的位置，`RF_BROWSER=firefox` 或 `webkit` 換瀏覽器，`RF_SHOTS` 可指定截圖資料夾。缺少必要工具時會回報 BLOCKED，不算通過。

`tests/reference/` 的比對需要 `requirements.txt` 裡的套件，多數會下載公開資料。

### 自動檢查與部署

每個 PR 都會執行單元測試、瀏覽器測試、公開資料比對與效能比較。合併到 `main` 後，單元測試、瀏覽器測試（三種瀏覽器）與公開資料比對都通過才會自動部署。單元測試要跑過 93% 的計算程式（`npm run test:coverage`）。

正式計量資格是另一回事，由手動執行的 `Formal calibration qualification` 判定。它需要獨立的實體待測件、溯源與不確定度，目前證據不足，執行就會失敗；每次檢查仍會把現有證據記錄下來。

### 發行

1. 改 `package.json` 的版本號，在 [CHANGELOG.md](CHANGELOG.md) 寫這一版的差別，合併到 `main`。
2. 等 `main` 的檢查全部通過，再在那個 commit 加上 `v版本號` 的標籤。
3. GitHub 會用通過檢查的同一個檔案備好發行草稿，附上 SHA-256。看過後按「Publish」。

規格與架構：[docs/RF_STUDIO_SPEC.md](docs/RF_STUDIO_SPEC.md)　實測與文獻紀錄：[docs/EVIDENCE.md](docs/EVIDENCE.md)　文獻登記表：[docs/literature](docs/literature/README.md)　自行推導的算法：[docs/DERIVATIONS.md](docs/DERIVATIONS.md)　後續計畫：[docs/ROADMAP.md](docs/ROADMAP.md)　安全：[SECURITY.md](SECURITY.md)　參與開發：[CONTRIBUTING.md](CONTRIBUTING.md)

## 授權

RF Studio 以 [Apache License 2.0](LICENSE) 開源：可以使用、修改、散布與販售，散布時附上授權全文與 [NOTICE](NOTICE)，並註明改了哪些檔案。授權不包含 Logo（`apps/web/assets/logo.png`），也不包含「RF Studio」這個名稱的商標使用權：原封不動地轉發可以保留 Logo，修改過的版本請換成自己的。送進來的修改也以同一份授權提供。

內含的字型與參考的程式列在 `NOTICE`。`tests/fixtures/` 裡取自公開專案的量測資料沿用各自的授權，不會進入產品。
