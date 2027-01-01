# 文獻登記表

每一類演算法都要逐篇看過至少 100 篇相關的論文或專利，才決定要不要改。這裡是登記表，一行一篇。4 類完成，共 767 筆（同一篇可能和兩類有關）。

| 演算法（和 `tests/fixtures/algorithm-evidence-inventory.json` 同名） | 相關文獻 | 讀過全文 | 讀過摘要 | 只有標題 | 採用或已在用 | 比過，沒有比較好 |
|---|---|---|---|---|---|---|
| complex-lu | 還沒完成 | | | | | |
| network-matrices | 還沒完成 | | | | | |
| two-port-connection | 還沒完成 | | | | | |
| stability-gain | 還沒完成 | | | | | |
| phase-delay | 還沒完成 | | | | | |
| [line-rlgc](line-rlgc.jsonl) | 240 | 12 | 213 | 15 | 14 | 4 |
| sol | 還沒完成 | | | | | |
| solt | 還沒完成 | | | | | |
| [solr](solr.jsonl) | 145 | 16 | 126 | 3 | 9 | 2 |
| [switch](switch.jsonl) | 144 | 12 | 130 | 2 | 10 | 4 |
| kit | 還沒完成 | | | | | |
| trl | 還沒完成 | | | | | |
| multiline | 還沒完成 | | | | | |
| reflect-match | 還沒完成 | | | | | |
| line-impedance | 還沒完成 | | | | | |
| method-comparison | 還沒完成 | | | | | |
| series-part-pads | 還沒完成 | | | | | |
| analyzer-forgotten-adapter | 還沒完成 | | | | | |
| chart-and-curve | 還沒完成 | | | | | |
| time-domain | 還沒完成 | | | | | |
| fixture-split | 還沒完成 | | | | | |
| error-range | 還沒完成 | | | | | |
| l-match | 還沒完成 | | | | | |
| worksheet-spectrum | 還沒完成 | | | | | |
| calibration-workflow | 還沒完成 | | | | | |
| calibration-worked-out | 還沒完成 | | | | | |
| kit-extraction | 還沒完成 | | | | | |
| formula-fit | 還沒完成 | | | | | |
| [line-dimensions](line-dimensions.jsonl) | 238 | 13 | 220 | 5 | 11 | 22 |
| amplifier-circles-and-budget | 還沒完成 | | | | | |
| measured-parts-in-circuits | 還沒完成 | | | | | |
| component-and-filter-readings | 還沒完成 | | | | | |
| specification-verdict | 還沒完成 | | | | | |
| file-spread | 還沒完成 | | | | | |
| typed-network | 還沒完成 | | | | | |

欄位（內容是英文）：

- `ref`：DOI、專利號或 arXiv 編號。`read`：實際讀到哪裡，`full` 全文、`abstract` 摘要、`title` 只有標題。
- `method`：它做什麼。`differs`：和產品現在的做法差在哪裡。
- `verdict`：`in use` 產品就是這樣做；`adopt` 實測比較好，要採用；`test` 看起來比較好，還沒測；`not better` 比過，沒有比較好（`why` 有數字）；`not applicable` 不適用；`background` 理論或資料。

只讀到摘要的論文，不拿來當公式的出處，除非公式另外驗證過並寫明。採用的做法與實測數字寫在 [EVIDENCE](../EVIDENCE.md)。專利是否有效只按日期推算，不是法律意見。
