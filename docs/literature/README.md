# 文獻登記表

每一類演算法都要逐篇看過至少 100 篇相關的論文或專利，才決定要不要改。這裡是登記表，一行一篇。35 類完成，共 6557 筆（同一篇可能和兩類有關）。

| 演算法（和 `tests/fixtures/algorithm-evidence-inventory.json` 同名） | 相關文獻 | 讀過全文 | 讀過摘要 | 只有標題 | 採用或已在用 | 比過，沒有比較好 |
|---|---|---|---|---|---|---|
| [complex-lu](complex-lu.jsonl) | 133 | 11 | 107 | 15 | 6 | 37 |
| [network-matrices](network-matrices.jsonl) | 141 | 11 | 127 | 3 | 14 | 1 |
| [two-port-connection](two-port-connection.jsonl) | 122 | 10 | 108 | 4 | 10 | 8 |
| [stability-gain](stability-gain.jsonl) | 189 | 10 | 168 | 11 | 21 | 9 |
| [phase-delay](phase-delay.jsonl) | 170 | 11 | 151 | 8 | 13 | 12 |
| [line-rlgc](line-rlgc.jsonl) | 240 | 12 | 213 | 15 | 14 | 4 |
| [sol](sol.jsonl) | 178 | 11 | 165 | 2 | 16 | 17 |
| [solt](solt.jsonl) | 188 | 19 | 168 | 1 | 10 | 8 |
| [solr](solr.jsonl) | 145 | 16 | 126 | 3 | 9 | 2 |
| [switch](switch.jsonl) | 144 | 12 | 130 | 2 | 10 | 4 |
| [kit](kit.jsonl) | 197 | 21 | 176 | 0 | 7 | 6 |
| [trl](trl.jsonl) | 228 | 11 | 217 | 0 | 8 | 0 |
| [multiline](multiline.jsonl) | 156 | 12 | 143 | 1 | 12 | 10 |
| [reflect-match](reflect-match.jsonl) | 201 | 19 | 176 | 6 | 31 | 11 |
| [line-impedance](line-impedance.jsonl) | 205 | 12 | 187 | 6 | 17 | 7 |
| [method-comparison](method-comparison.jsonl) | 135 | 10 | 125 | 0 | 7 | 4 |
| [series-part-pads](series-part-pads.jsonl) | 314 | 13 | 297 | 4 | 3 | 13 |
| [analyzer-forgotten-adapter](analyzer-forgotten-adapter.jsonl) | 150 | 11 | 135 | 4 | 6 | 4 |
| [chart-and-curve](chart-and-curve.jsonl) | 206 | 11 | 176 | 19 | 11 | 9 |
| [time-domain](time-domain.jsonl) | 195 | 10 | 168 | 17 | 12 | 22 |
| [fixture-split](fixture-split.jsonl) | 238 | 10 | 222 | 6 | 10 | 8 |
| [error-range](error-range.jsonl) | 203 | 10 | 188 | 5 | 15 | 7 |
| [l-match](l-match.jsonl) | 173 | 10 | 161 | 2 | 16 | 0 |
| [worksheet-spectrum](worksheet-spectrum.jsonl) | 183 | 12 | 145 | 26 | 22 | 44 |
| [calibration-workflow](calibration-workflow.jsonl) | 260 | 10 | 250 | 0 | 19 | 6 |
| [calibration-worked-out](calibration-worked-out.jsonl) | 135 | 13 | 118 | 4 | 9 | 0 |
| [kit-extraction](kit-extraction.jsonl) | 110 | 10 | 94 | 6 | 6 | 12 |
| [formula-fit](formula-fit.jsonl) | 268 | 11 | 219 | 38 | 32 | 9 |
| [line-dimensions](line-dimensions.jsonl) | 238 | 13 | 220 | 5 | 11 | 22 |
| [amplifier-circles-and-budget](amplifier-circles-and-budget.jsonl) | 175 | 12 | 155 | 8 | 24 | 3 |
| [measured-parts-in-circuits](measured-parts-in-circuits.jsonl) | 205 | 11 | 194 | 0 | 4 | 12 |
| [component-and-filter-readings](component-and-filter-readings.jsonl) | 211 | 14 | 194 | 3 | 11 | 7 |
| [specification-verdict](specification-verdict.jsonl) | 156 | 12 | 127 | 17 | 5 | 1 |
| [file-spread](file-spread.jsonl) | 161 | 19 | 129 | 13 | 9 | 4 |
| [typed-network](typed-network.jsonl) | 204 | 11 | 187 | 6 | 12 | 5 |

欄位（內容是英文）：

- `ref`：DOI、專利號或 arXiv 編號。`read`：實際讀到哪裡，`full` 全文、`abstract` 摘要、`title` 只有標題。
- `method`：它做什麼。`differs`：和產品現在的做法差在哪裡。
- `verdict`：`in use` 產品就是這樣做；`adopt` 實測比較好，要採用；`test` 看起來比較好，還沒測；`not better` 比過，沒有比較好（`why` 有數字）；`not applicable` 不適用；`background` 理論或資料。

只讀到摘要的論文，不拿來當公式的出處，除非公式另外驗證過並寫明。採用的做法與實測數字寫在 [EVIDENCE](../EVIDENCE.md)。專利是否有效只按日期推算，不是法律意見。
