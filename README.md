# RF Studio R2 — Alpha 0.36

- 桌面軟體質感：控制項不再是瀏覽器外觀、右鍵選單、深色主題（Ctrl+Shift+L）、存檔提示（見 `docs/desktop-alpha36.md`）。
- 右側屬性窗格改為 Excel 式工作窗格：數列／座標軸／外觀／版面分類分頁、「標籤｜數值」排列、去框化；同時只展開一個進階群組，小設定兩兩並排，窗格大幅縮短（見 `docs/inspector-alpha36.md`）。
- 字體：英數字與中文改用各平台原生成對的介面字體（Windows：Segoe UI＋微軟正黑體 UI；macOS：系統字體＋蘋方；其他：Noto Sans TC），中英文字形一致；數字等寬對齊。

# RF Studio R2 — Alpha 0.35（歷史紀錄）

圖表屬性窗格精簡：
- 常用的放最上面：曲線 → 標記 → 名稱與匯出；進階設定集中在「更多設定」之下並預設收合。
- 每條曲線只佔一行（顯示、顏色、名稱、樣式、移除）；線型、Y 軸、線寬等收進「樣式」，展開後圖表重繪也不會收回。
- 長寬比與總覽配置合併為「版面配置」。

說明見 `docs/quality-alpha35.md`。

# RF Studio R2 — Alpha 0.34（歷史紀錄）

介面改為圖表編輯軟體的樣式（參考 Visio 的慣例）：
- 上方是功能區：「檔案」選單，以及常用、資料、圖表、檢視、說明分頁。
- 左側為資料窗格；中間是灰色畫布上的白色圖表頁面，旁邊是圖表屬性窗格。
- 頁面分頁在畫布下方，底部是淺灰狀態列。
- 其他按鈕、面板、輸入框統一成同一套樣式。
- 每張圖是一頁「圖表｜屬性窗格」，兩邊等高。
- 資料窗格寬度可拖曳；功能區可收合（Ctrl+F1）。
- 資料窗格改為檔案總管式清單加屬性表格，各區塊可收合；SHA-256、數據預覽、相依性預設收合。
- 視覺全面打磨：統一色彩與陰影、圓角卡片、點狀格線畫布；圖表按鈕加圖示，「加入曲線」醒目。
- 屬性窗格寬度可拖曳；單張圖頁面填滿畫布。

說明見 `docs/quality-alpha34.md`；對照圖見 `reports/ui-alpha34.png`。

# RF Studio R2 — Alpha 0.33（歷史紀錄）

介面整合為桌面軟體式的固定版面：
- 上方工具列放匯入、復原／重做、來源選擇與開啟／儲存。
- 左側資料面板可收合；右側圖表工作區的圖表與屬性並排。
- 支援 Ctrl+Z／Ctrl+Shift+Z 復原與重做。

說明見 `docs/quality-alpha33.md`；改版前後對照見 `reports/ui-before-after.png`。

# RF Studio R2 — Alpha 0.32（歷史紀錄）

免安裝：直接用 Chrome 或 Edge 開啟 `release/RF_Studio_R2_M1_preview.html`。專案以 `.rfproject` 檔存在你的硬碟：使用「開啟…」（Ctrl+O）、「儲存」（Ctrl+S）、「另存新檔…」（Ctrl+Shift+S）。標題列「●」表示有尚未儲存的變更。瀏覽器另外會自動保存工作區作為保險。Firefox／Safari 的「儲存」改為下載檔案。說明見 `docs/quality-alpha32.md`。

# RF Studio R2 — Alpha 0.31（歷史紀錄）

直接開啟 `release/RF_Studio_R2_M1_preview.html`。本版新增工作區自動保存：圖表、曲線、衍生曲線、標記、版面與來源會保存在此瀏覽器，重新開啟時自動恢復。原始檔與工作區快照在同一個 IndexedDB 交易提交，恢復時逐檔驗證 SHA-256。Undo/Redo 歷史不保存；要搬到其他電腦或長期備份，仍請匯出專案。說明與限制見 `docs/quality-alpha31.md`。

# RF Studio R2 — Alpha 0.30（歷史紀錄）

直接開啟 `release/RF_Studio_R2_M1_preview.html`。本版修正 RF 相位衍生曲線跨 ±180° 的加減，以及 JSON 專案下載後超限無法開啟的問題。大型工作區請以二進位專案備份。原始資料與既有專案格式保留。

以 Node.js 22 或更新版本執行 `npm ci` 和 `npm test`，可重建 HTML 及執行單元測試。相位規約、驗證範圍和瀏覽器回歸測試指令見 `docs/quality-alpha30.md`。

# RF Studio R2 — Alpha 0.28（歷史紀錄）

目前版本為 Alpha 0.28 開發版。來源匯入、重新命名、單／批次移除及圖表操作共用 50 步有界歷史，保留原始資料引用、完整相依檢查及歷史資源容量限制。請參閱 `docs/quality-gate-alpha28.md`、`docs/backlog-r2.md`、`docs/parity-v49-alpha28.md`。

- 開啟 `release/RF_Studio_R2_M1_preview.html` 使用獨立 HTML。`npm test` 執行 TypeScript strict 建置及 Node 測試；`npm run test:e2e` 執行 Chromium 腳本，需 Python Playwright 與 Chromium。
- 目前的原始資料以位元組 SHA-256 識別；解析 Worker 已實作。歷史僅在工作階段保留，專案匯出不包含已移除來源及歷史。若需釋放歷史保留的原檔／解析快取，使用「清除工作區歷史」。不會刪除磁碟原檔或本機備份。
- IndexedDB 真實重載未驗收、React/Vite/Tauri 尚未導入，正式產品尚未放行。以下舊版描述僅供追溯，若與現況衝突，以本節與當版品質文件為準。

---

# RF Studio R2 — Alpha 0.26

目前版本：Alpha 0.26 開發版，137 項 Node 測試、23 組 Chromium 腳本通過。圓圖局部檢視（滾輪、拖曳、雙指、鍵盤）與專注視窗的獨立檢視，新增可攜式 Smith 格線模板。局部檢視不改變 RF 顯示半徑、原始資料、專案或匯出；換圖或重繪會回到完整檢視。請參閱 `docs/quality-gate-alpha26.md`、`docs/backlog-r2.md`、`docs/parity-v49-alpha26.md`。正式產品尚未放行。以下保留歷史開發紀錄。

# RF Studio R2 — M0/M1 起始切片 alpha.1

直接開啟 release/RF_Studio_R2_M1_preview.html，無需安裝。這是核心驗證頁，不是完整 Data Plot 替代品。baseline 保留 V0.49，原檔未改。正式 React/Vite、Tauri、Worker 尚未導入（此環境 npm DNS 不通）。

## 建置與測試
Node 22、TypeScript 5.8.3。若未安裝 tsc，可在可連網環境執行 npm install；npm test 執行建置及 Node 測試。瀏覽器測試需 Python Playwright 與 Chromium，執行 python tests/e2e/browser.py；測試採 set_content，未驗證正式 origin 的 IndexedDB。原始文字以 UTF-8 重編碼雜湊，非原始位元組雜湊。正式來源模型仍需改為原始 Blob、交易與可恢復儲存。TypedArray 目前只以 readonly 欄位約束，尚非強不可變。

## 完成範圍
- M0：封存 HTML、截圖、SHA-256、R2；靜態確認 D1 固定位置解析與 D2 localStorage 保存風險。D1 在新解析器以獨立測試覆蓋；舊版瀏覽器重現、D2–D7 完整重現、效能基準尚未完成。
- M1 起始：TypeScript 解析器、Network 模型、純函式 XY 圖表、IndexedDB 寫入適配器、可執行預覽、單元測試。空目錄為規劃邊界，非已實作功能。
- 新解析器只支援 Touchstone 1.x、共同正實數 Z0、S、RI/MA/DB、1–16 埠。Touchstone 2.0 明確拒絕；不代表舊版支援被移除，舊版仍保留。
- 尚未完成：React/Vite、完整 UI 移植、IndexedDB 讀回與交易失敗測試、Worker、桌面、舊資料遷移、全量回歸及獨立規格驗證。M0/M1 均未放行。

## Alpha 0.2
- Partial Touchstone 2.0 Full S matrix (.ts / .sNp), both two-port orders, count verification, equal positive real reference only. Unsupported metadata/matrix/noise forms are rejected; not full specification conformance.
- Original bytes (rather than decoded text) hashed with SHA-256, stored in a new IndexedDB store, listed and revalidated on reopen. Old alpha text-only store is retained but not migrated, since exact original bytes cannot be reconstructed reliably.
- `npm test`: 8 test groups passed. `python tests/e2e/browser.py`: UI checks. `python tests/e2e/storage.py`: localhost persistence test (blocked in current environment; run on permitted local browser). Storage is not yet verified end-to-end. Use `python -m http.server 8000 --directory release` on your own computer and open http://localhost:8000/RF_Studio_R2_M1_preview.html for storage-capable context.
- No complete project format or V0.49 migration yet. React/Vite, Worker, desktop, M0 defect reproduction remain open.

## Alpha 0.3
- CSV/TSV/semicolon-delimited numeric TXT, UTF-8, missing values, quoted fields; no XLSX yet.
- Multiple in-memory sources, selectable XY columns, source hash, portable JSON `.rfproject` with exact source bytes and active chart selection. Archive is not a compressed format and does not yet retain all derived operation history.
- Legacy workspace validation only, not full migration. Original V0.49 retained.
- `npm test` (14 tests); `python tests/e2e/alpha03_ui.py` uses a hash test bridge if WebCrypto unavailable. HTTPS navigation blocked in this environment, so IndexedDB persistence remains unverified. Worker, React/Vite, XLSX and full V0.49 interface migration remain open.

## Alpha 0.4 — current status (supersedes earlier limitations where noted)
- Numeric `.xlsx` import, multiple worksheet selection; ZIP stored/deflate XML reader with 40 MB cumulative XML and 2M-cell per-sheet limits. Requires header + numeric values; formulas, error values and nonnumeric data are rejected. Date serials are treated as numeric values; styles, charts, merged cells and external links are not interpreted. No XLS/XLSM support. Not full OOXML conformance.
- Blob Web Worker for SnP/CSV/TXT/TSV parsing; XLSX XML parsing currently on main thread. Synchronous fallback when worker unavailable. Parsed data cached by source hash and name.
- Independent SVG multi-curve renderer, XY/Smith/polar, ported V0.49 segmented Smith grid and mixed colors; deterministic approximate label metrics rather than original canvas font metrics. Chart creation, clone, removal, title and curve color/name editing; sample-index markers for complex plots and nearest X for XY. Legend currently fixed below plot, not draggable. XY uses one shared axis; different measurement units should not be mixed without appropriate interpretation (dual Y axis not yet ported). Circular plots do not yet have downsampling.
- `.rfproject` v2 saves all plots, trace references and markers plus source bytes and per-trace view operation records; v1 remains readable. Validates source hashes, references and marker indices before replacing workspace. Not full V0.49 migration; legacy inspection remains validation only. TypedArray immutability, complete provenance and binary archive efficiency remain open.
- `npm test`: 18/18 tests passed. `python tests/e2e/alpha04_content.py`: real Chromium Worker, SnP import, Smith Z+Y, marker, clone/polar, real two-sheet XLSX, v2 download and restore, 384px layout and no page exceptions passed. SHA256 bridge used only in test if native WebCrypto unavailable. Localhost test `alpha04.py` blocked by administrator; IndexedDB persistence remains unverified. See docs/test-results-alpha04.txt, docs/browser-ui-alpha04.txt and docs/browser-results-alpha04.txt.
- Still a core verification page; NOT a replacement for V0.49. React/Vite/Tauri not implemented; no full migration, D2–D7 reproduction, full performance baseline, all V0.49 styles/interaction or RF analysis yet. M0/M1 not formally accepted.

## Alpha 0.5 — current status
- Independent XY X/left/right linear/log axes with manual or auto ranges; right-axis unit label, invalid log coordinates omitted and path gaps preserved. Hidden traces excluded from plotting/ranges; per-trace line style and axis selection.
- Common XY/Smith/polar legend fixed positions, hidden mode, pointer dragging with normalized saved positions, double-click reset. Added XY reference lines and annotations, list/removal; nearest sample, min/max marker and linear-interpolation target search (no gap bridging).
- Existing .rfproject v2 extended with optional validated settings, backward-compatible with earlier v2 files. Original data is not altered. UI uses basic verification panels, not V0.49 parity. Zoom/pan, delta markers, curve arithmetic, complete style/annotation editing, PNG/CSV export, legacy migration, React/Vite/Tauri and persistent IndexedDB verification remain open. No M0/M1/M2 formal signoff.
- `npm test` 22/22; `python tests/e2e/alpha05.py` real Chromium verifies dual axes, log, reference and annotation, max marker, mouse legend drag, project download/reopen, 384 px layout and no page exceptions. Native crypto substituted only if unavailable in the test context; touch drag and IndexedDB not tested. See docs/test-results-alpha05.txt and docs/browser-results-alpha05.txt.

## Alpha 0.6 — Quality-first Data Plot migration

- Shared viewport geometry, valid-point auto domains, linear/log wheel zoom, pointer pan, rectangle zoom and reset (XY only).
- Bounded immutable plot history (50 snapshots); undo/redo for plot, trace, marker, viewport and legend edits. History resets after opening a project; original data is not part of undo.
- Intersections on the union of piecewise-linear knots in the common X domain, with explicit coincident intervals; reject non-monotone or missing X. Delta marker and marker editing. Same displayed X/Y labels required for intersection and delta; this does not prove unit compatibility.
- Core arithmetic operations (+, −, ×, ÷) tested but not exposed as derived curves yet; divide-by-zero and missing samples remain invalid.
- CSV export from full-resolution data with quoted/formula-neutralized text; actual PNG export at 2× SVG viewBox dimensions, SVG preserved.
- Regression fixes: don't include missing/invalid coordinates in XY auto limits; avoid full-array copies when computing ranges; reject unrepresentable ranges and invalid port indices; verify markers before save and plot-kind changes.
- Tests: `npm test` (32/32); `python tests/e2e/alpha05.py`; `python tests/e2e/alpha06.py` (Python Playwright + /usr/bin/chromium). Evidence in `docs/`.
- New browser tests use the actual UI and downloaded file bytes. Test environment blocks navigation to local and intercepted test origins; `set_content` plus SHA-256 bridge if native crypto is unavailable. Real IndexedDB persistence remains unverified. Touch devices, batch exports, derived-curve provenance, full legacy migration, React/Vite/Tauri, and formal V0.49 UI parity are not complete. No production-readiness claim.

## Alpha 0.7 — Derived traces and legend styles

- Derived XY traces store two original source/parameter descriptors and operation version; no input bytes are modified. Operations are sampled on the union of input knots within the common domain, without extrapolation; missing values and division zero crossings break the curve. This is sampled scalar curve math, not complex RF network algebra. Identical axis labels are required but are not a dimensional-analysis guarantee. Chained derivations are intentionally not supported yet.
- Projects containing derived traces use format V3 so older readers reject rather than silently misinterpret them as original traces. New reader supports V1/V2/V3. A V3 project must use this or a later compatible version.
- Legend background, opacity, border and columns are saved in plot settings.
- Legacy inspection recognizes both V0.49 single and multi-plot envelopes; does not yet convert plots or datasets.
- Quality: run `npm test` and `python tests/e2e/alpha07.py` (Chromium + Python Playwright required). Regression scripts alpha04_content.py, alpha05.py and alpha06.py were also run; see docs. Browser tests use content loading and SHA-256 bridge if native crypto is unavailable; persistence remains unverified. No full coverage/security audit or million-point benchmark in this release.

## Alpha 0.8
Batch chart ZIP (PNG/SVG), bounded pixel width and PNG DPI metadata; conservative V0.49 XY line-chart workspace migration as a separate project download. The reconstructed CSV is not the original measurement file. Keep original workspace; full appearance, RF charts, React/Vite/Tauri and IndexedDB validation remain outstanding. Run `npm test` and the scripts in `tests/e2e/`. See `docs/quality-gate-alpha08.md` for exact release boundaries and evidence.

## Alpha 0.9 — 品質與架構優先

本版先處理既有工程資料與架構風險，尚未移植正式 V0.49 UI。詳見 `docs/quality-gate-alpha09.md`。開發驗證頁在 `release/RF_Studio_R2_M1_preview.html`。

重現：安裝 TypeScript 5.8.3 後執行 `npm test`（先清除 build，strict/noUnused 編譯及全套單元測試）；`npm run test:e2e` 執行六組 Chromium 測試（Linux 腳本，需 Python Playwright、Pillow、openpyxl、Chromium）；`npm run benchmark` 測試純 SVG 生成時間。結果置於 docs。注意瀏覽器永久儲存未驗證，請使用匯出專案保留資料。這是 Alpha 開發驗證版，不是正式產品放行。

## Alpha 0.10
新增 RFSBIN01 二進位專案容器；保留 JSON 相容模式。詳細格式、資源限制、56 項單元測試、七組瀏覽器回歸及未完成的正式放行條件請參考 `docs/quality-gate-alpha10.md`。二進位容器並非串流、加密或簽章格式。原始資料較大的舊版 JSON 可能因保守資源上限被拒絕；務必保留原始工作區。

### Alpha 0.12
Stage multi-file imports before publishing; snapshot input bytes; group selected sources into one IndexedDB write transaction (persistent storage not verified). 65 unit tests and nine browser suites passed. See `docs/quality-alpha12.md`.

## Alpha 0.13
Workspace-scoped parsed cache with in-flight deduplication and eviction protection; shared source policy; independent XY appearance panel and three built-in presets. 70 unit tests and ten browser regression suites passed. See `docs/quality-alpha13.md`. IndexedDB and final UI remain unaccepted.

## Alpha 0.14
Independent trace-style validation, exact bounded scatter, line/point legend, portable XY appearance files, one-pass viewport bounds. 79 unit tests and eleven browser suites passed (header-only version-label fix subsequently retested with all unit tests and the Alpha 0.14 browser suite). See docs/quality-alpha14.md for limitations and benchmark evidence.

### Alpha 0.15
- Parsed cache admission budget; source metadata listing and direct verified restore; early CSV resource guards. 84 unit tests and 11 browser suites passed. Persistent storage remains unverified. See docs/quality-alpha15.md.

## Alpha 0.16
First workspace shell migration: original RF branding, collapsible desktop navigation, responsive mobile navigation, grouped file/project tools, keyboard focus support, separate workspace stylesheet and browser export service. Core package sources are unchanged from 0.15. Run `npm test` and `npm run test:e2e`; see `docs/quality-alpha16.md`. Standalone preview is in `release/RF_Studio_R2_M1_preview.html`. Persistent storage, full V0.49 UI and final framework architecture remain unaccepted.

### Alpha 0.17 — plot page navigation
Single-plot pages and overview share the existing plot list. Stable identity, reorder with Undo/Redo, optional saved active plot in both project containers, full-list batch export, and long-title overflow tests. See `docs/quality-alpha17.md`. Run `npm test`, `python tests/e2e/run_regression.py`, and `python tests/e2e/alpha17_overflow.py`. IndexedDB and full V0.49 multi-plot page layouts remain unaccepted.

### Alpha 0.18 — 資料來源管理
新增來源清單搜尋、專案顯示名稱、原始檔下載、有限數據預覽、圖表與歷史相依性刪除保護。移除僅作用於目前工作區；本機永久儲存仍未完成正式驗收。原始資料不變，別名保存於現有 JSON／RFSBIN01。詳細決策及風險見 `docs/quality-alpha18.md`。

### Alpha 0.19 — 圖表屬性側欄與舊缺口追蹤
單圖桌面右側屬性欄、總覽/手機縱向布局；抽離設定元件、補任意 Sij 有界複數預覽與具名來源相依清單。96 項單元、15 組回歸及額外長名稱測試通過。永久儲存仍未驗收。品質證據見 `docs/quality-alpha19.md`，未完成工作見 `docs/backlog-r2.md`。所有舊缺口必須保留至具備結案證據。

### Alpha 0.20
- Overview 1–3 columns with per-plot span and minimum height, responsive clamping and read-only comparison tiles; full inspector in single-plot view.
- Layout preferences round-trip in JSON/RFSBIN01; legacy XY layout migration (bounded integer pixels).
- 100 unit tests and 17 Chromium suites including long-tab test passed. See `docs/quality-alpha20.md`, `docs/parity-v49-alpha20.md` and `docs/backlog-r2.md`.
- IndexedDB persistence remains unverified; this is a development preview.

## Alpha 0.21
自訂 0.8–2.5 SVG 全圖比例、唯讀專注 dialog、SVG 明確寬高、舊 XY 比例遷移及曲線顯示預檢。106 Node tests + 18 Chromium suites passed; see docs/quality-gate-alpha21.md, docs/backlog-r2.md and docs/parity-v49-alpha21.md. Persistent storage remains unverified.

## Alpha 0.22
Safe source rebinding: strict matching grids/schema/Z0, stage all dependent plots and validate markers before confirmation; original sources retained, plot undo/redo and both archive formats. Actual source names/hash prefix are displayed separately from curve labels. 110 unit tests and 19 Chromium suites passed; see `docs/quality-gate-alpha22.md`, `docs/backlog-r2.md`. IndexedDB and full legacy complex migration remain unverified/unimplemented respectively.

## Alpha 0.23 — V0.49 complex-store migration

Reconstruct complete RI Touchstone matrices from the legacy `rfData` sheet (original frequency in Hz, common real Z0, exact saved Re/Im values), preserve all nonempty stores as independent plots, validate exact frequency and complex marker correspondence, preflight all migrated plots before download. Reconstructed files are NOT original measurement bytes. 115 unit tests and 20 Chromium suites passed; see `docs/quality-gate-alpha23.md`, `docs/backlog-r2.md`, `docs/parity-v49-alpha23.md`. Persistent storage and full appearance migration remain unaccepted.

## Alpha 0.24 — RF radius, sampled marker metadata, and legacy style conversion

Manual circular display radius, clipping without changing samples, exact original-frequency markers and reflection-equivalent impedance, RF marker CSV, supported legacy XY appearance and all-point scatter migration. The existing Smith grid remains unchanged. See `docs/quality-gate-alpha24.md`, `docs/backlog-r2.md`, `docs/parity-v49-alpha24.md`. Partial legacy style conversion is explicitly disclosed; persistent storage remains unaccepted.

## Alpha 0.25 — Smith axis anchor fix and circular controls

Real-axis resistance/conductance labels are anchored to their normalized intersections, horizontal with two rows and tick leaders; lower-priority labels are omitted rather than shifted. Z+Y uses the Z scale. Optional RF appearance and Smith-specific style are separate from XY. Centred radius zoom, original legacy marker IDs and explicit multi-page active state are supported. See docs/quality-gate-alpha25.md for evidence and limitations.


### Alpha 0.27

- 曲線明示指定資料點數 1–10000，空白為全部（既有 10000 符號上限仍有效）；採 V0.49 等距有效樣本索引選取，只影響符號，不改變原始資料、Marker 或折線。
- Polar 獨立格線設定與 `.rfpolar.json` 模板，支援同心圓數、角度間距、刻度、顏色與線寬；預設不更改既有渲染。
- 共用外觀匯入避免過時的非同步檔案讀取結果覆寫表單。
- 仍未完成完整工作區控制器、模板庫、來源操作歷史、持久化真實來源驗收或桌面正式框架。詳見 `docs/backlog-r2.md`。
