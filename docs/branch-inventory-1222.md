# 分支盤點（2026-12-22）

只盤點、未改動任何分支。資料來源：GitHub 分支列表、PR 列表、各分支與 `refactor/scientific-plotting` 的提交比對（`git rev-list`、`git cherry`）。

## 總覽
- 共 96 條分支、152 個 PR。
- **實際主幹是 `refactor/scientific-plotting`**：147 個 PR 以它為目標，約 1133 個提交，含 TRL/Multiline TRL、SOLT、Cal Kit 參數萃取、去嵌入、RF Visio、資料分析等。README 版本仍標 0.50.0-alpha.30。
- `main` 停在 008b10d（Alpha 0.30 原始匯入），沒有任何後續開發；Cloudflare Pages 專案 `rfstudio` 的正式分支設為 `main`，但部署是手動上傳（最後一次 2026-12-20），未連 GitHub。
- `claude/busy-feynman-cay2o1`（PR #137，目標 main）從 main 長出、34 個提交：介面改版（功能區、桌面外觀、Excel 式屬性窗格、右鍵、深色主題、字體）、Origin 風格繪圖、另一套 RF 校正與向量圖。後兩者與主幹功能重複。

## A. 已完整包含在主幹，可直接刪除（56 條）
- `feat/trl-guided-reference-review`
- `feat/visio-batch-route-quality`
- `feat/visio-canvas-context-layout`
- `feat/visio-compact-symbol-library`
- `feat/visio-context-bend-edit`
- `feat/visio-context-inspector`
- `feat/visio-context-route-access`
- `feat/visio-route-quality-ranking`
- `feature/kit-guided-model-review`
- `feature/mtrl-explicit-workspace-1222`
- `feature/mtrl-focused-conditions-1222`
- `feature/mtrl-guided-dimensions-1220`
- `feature/rfstudio-a-adaptive-kit-minimax`
- `feature/rfstudio-a-calibration`
- `feature/rfstudio-a-hybrid-characterized-solt`
- `feature/rfstudio-a-kit-candidate-repeat-comparison`
- `feature/rfstudio-a-kit-minimax`
- `feature/rfstudio-a-kit-repeat-batch`
- `feature/rfstudio-a-mixed-solt`
- `feature/rfstudio-a-order-selection`
- `feature/rfstudio-a-repeat-original-grid`
- `feature/rfstudio-a-single-kit-holdout`
- `feature/rfstudio-a-solt-exact-dut-coverage`
- `feature/rfstudio-a-solt-verification`
- `feature/rfstudio-a-terminal-coefficient-minimax`
- `feature/rfstudio-a-trl-browser-batch`
- `feature/rfstudio-a-uniform-thru-structural-bound`
- `feature/rfstudio-b-batch-wire-style`
- `feature/rfstudio-b-bounded-joint-route-ordering`
- `feature/rfstudio-b-cross-page-network-transfer`
- `feature/rfstudio-b-dynamic-wire-clearance`
- `feature/rfstudio-b-endpoint-route`
- `feature/rfstudio-b-joint-dynamic-routing`
- `feature/rfstudio-b-large-diagram-astar`
- `feature/rfstudio-b-matrix-arrange-existing`
- `feature/rfstudio-b-mixed-dynamic-clearance`
- `feature/rfstudio-b-priority-routing`
- `feature/rfstudio-b-rounded-wire-clearance`
- `feature/rfstudio-b-routing`
- `feature/rfstudio-b-static-batch-clearance`
- `feature/rfstudio-b-vector`
- `feature/rfstudio-b-wire-clearance`
- `feature/rfstudio-c-cross-spectrum-coherence`
- `feature/rfstudio-c-linear-cross-correlation`
- `feature/rfstudio-c-matrix-comparison`
- `feature/rfstudio-c-multi-channel-fft`
- `feature/rfstudio-c-multichannel-physical-peaks`
- `feature/rfstudio-c-reference-baseline-correction`
- `feature/rfstudio-c-release-evidence`
- `feature/rfstudio-c-science`
- `feature/rfstudio-c-shared-qr-smooth`
- `feature/rfstudio-c-spectral-transfer-estimates`
- `feature/rfstudio-c-welch-median`
- `feature/rfstudio-c-welch-multichannel`
- `feature/rfstudio-stylebar-1220h`
- `feature/trl-guided-batch-selection`

## B. PR 已合併，剩下的 1 個提交內容已在主幹（等價），可刪除（21 條）
`feature/rfstudio-a-load-model-research-comparison`、`feature/rfstudio-a-offset-short-research`、`feature/rfstudio-b-direct-edit-viewport-release-gate`、`feature/rfstudio-bands-1220c`、`feature/rfstudio-c-multi-band-weighted-statistics`、`feature/rfstudio-c-multi-worksheet-integral`、`feature/rfstudio-delta-1220d`、`feature/rfstudio-evidence-1220d`、`feature/rfstudio-flow-1220b`、`feature/rfstudio-gridrange-1220c`、`feature/rfstudio-guidedcal-1220h`、`feature/rfstudio-localroute-1220e`、`feature/rfstudio-locate-1220d`、`feature/rfstudio-manyroutes-1220f`、`feature/rfstudio-pairs-1220e`、`feature/rfstudio-referenceui-1220h`、`feature/rfstudio-residuals-1220b`、`feature/rfstudio-tolerance-1220f`、`feature/rfstudio-trlbands-1220e`、`feature/rfstudio-trlmulti-1220f`、`feature/rfstudio-untangle-1220c`

## C. PR 已合併，但合併後又推了提交、主幹沒有（需逐一檢視再決定補 PR 或捨棄）
| 分支 | 未進主幹提交 | 最後一個提交 |
|---|---|---|
| `feature/rfstudio-a-thru-model-comparison`（#103） | 2 | Fix Thru regression response variable shadowing |
| `feature/rfstudio-b-reverse-network-direction`（#102） | 2 | Exercise visible download fallback during repeated Visio file… |
| `feature/rfstudio-resample-1220b`（#111） | 2 | Parse Touchstone tokens as numeric knots for comparison |
| `feature/rfstudio-studiohome-1220g`（#125） | 4 | Type the launcher buttons and exercise explicit tool navigation |
| `fix/data-plot-context-browser-1222`（#150，合進 data-plot-integrated） | 10 | 隨 #144 一起進主幹 |

## D. 已關閉未合併
- `feature/rfstudio-c-welch-grid`（#74 closed）：2 個提交（Welch 邊界與缺值驗證測試）。

## E. 仍開啟的 PR（建議依鏈逐一合併）
- Data Plot 鏈：#130 → #136 → #144 →（#152 以 #144 為基底）
- TRL 鏈：#124；#140 → #141 → #143
- #129 空白工作區與 Redo；#145 Visio 批次路由排序
- #137（本分支，目標 main）

## 建議收攏步驟（待確認後才執行）
1. 決定唯一主幹（建議：`refactor/scientific-plotting`，之後改名或設為預設分支 `main`）。
2. 刪除 A、B 共 77 條分支（內容都已在主幹；PR 紀錄保留）。
3. 檢視 C、D 的零散提交：有價值的另開 PR，其餘刪除。
4. 依序處理 E 的開啟 PR（每個都跑完整測試再合併）。
5. 把本分支的介面改版逐項移植到主幹（重複的校正／向量圖不搬，以主幹為準），完成後關閉 #137。
6. 自動部署改由主幹觸發。
