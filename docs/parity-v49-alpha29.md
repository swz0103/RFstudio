# V0.49 → R2 Alpha 0.28 功能盤點（第八輪更新）

依據：封存的 `baseline/RF_Studio_DataPlot_v49.html` 及 R2 原始碼，與本輪單元／Chromium 測試紀錄交叉檢查。這是**源碼層級的主要功能差異矩陣**，不是 V0.49 全部操作的實機驗收。舊版大量函式在後段重新定義，不能只看第一次定義。以下以函式或模組定位，保留其行為差異，不假定所有舊功能均正確。

| 功能 | V0.49 證據（函式／欄位） | R2 0.27 證據 | 狀態／剩餘差異 |
|---|---|---|---|
| 匯入 SnP/CSV/TXT/XLSX | parsePlotFile、dpReplace | packages/parsers；alpha04_content、alpha09 | 基礎驗證；Touchstone 2.0 非全規格、XLSX 公式及日期有限制 |
| 原始來源選擇、預覽、管理 | plotSheet、dp34SourceInfo、dp45SourceDependencies、dp45RemoveSource | source-manager.ts、source-management.ts；alpha18/19 | 有界預覽與相依性保護；0.28 統一歷史、批次移除及歷史容量保護已測 |
| 相容來源替換 | dpReplace | app/replace-source.ts、source-manager.ts；alpha22 | 嚴格同網格及相容欄位/Z0 重新綁定、含隱藏及衍生曲線；保留原檔、標記檢查、Undo/Redo、來源標示已通過。異網格映射尚未支援 |
| XY/Smith/polar | plotSnapshot、dpRF、dpXY | chart/multi.ts；alpha04_content | 基礎驗證；舊版每頁各圖型獨立曲線/標記 store 不等同 R2 單一 kind |
| 多頁、排序、複製 | dpNew、dpSwitch、dp35Move | plot-navigation.ts；alpha17 | 基礎驗證；R2 分頁與全部圖表總覽 |
| 單圖、雙欄、三欄 | dpRefresh、dpLayout | overview-layout.ts；alpha20 | 本輪通過；R2 一欄總覽保留所有圖，單圖另有分頁；多欄為唯讀比較圖 |
| 跨欄及最小高度 | dp35Size、dpExtras.span/height | plot-view.ts、plot.tile；alpha20 | 本輪通過；0–2000 整數 px；窄螢幕限制有效跨度；不變更匯出尺寸 |
| 圖表長寬比 | dpRatio、dpExtras.ratio | plot-geometry.ts、alpha21 | 支援 0.8–2.5、圓圖等比與真實 SVG/PNG 驗證；V0.49 更寬範圍不完全相容 |
| 圖表屬性與面板 | plotSnapshot.panels、dp34Panels | plot-inspector.ts、settings-controls.ts | 部分；展開／草稿、面板配置未完整移植 |
| 雙 Y、log、手動範圍 | plotSnapshot.settings、dpXY | chart/settings.ts、viewport.ts；alpha05/06 | 基礎及邊界驗證；完整座標標籤及每軸樣式待盤點 |
| 曲線顏色、線寬、線型、點符號 | dp31Curves、dp45Edit | trace-style.ts、trace-style-controls.ts；alpha14 | 基礎驗證；0.24 支援全點圓/方/菱形及基本外觀遷移，0.27 支援明示指定點數 1–10000，依 V0.49 有效樣本索引等距選取，原資料、Marker 與折線不變；其他符號、透明度及超限仍未支援 |
| 圖例位置及外觀 | dp47Legend、dp47LegendControls、dp47Bind | multi.ts、settings-controls.ts、main.attachLegend；alpha05/07 | 0.24 相容背景/透明度/邊框/欄數已遷移；排列方向／字型及0.25 基本 RF 外觀已驗證；進階圖例仍待核對 |
| 標記操作、目標搜尋、交點 | plotMarkerAt、dp33EditMarker、dpTargetApply、dpIntersectionApply | operations.ts、main；alpha05/06 | 0.24 圓圖最近頻率及 RF Marker CSV/阻抗；0.25 舊 Marker ID 與新增 Marker 編號保留；XY 目標與交點仍不等同舊版插值 Marker |
| 參考線、註解 | dpLine、dpNote、dpExtras.lines/notes | model/plot.ts、settings-controls.ts | 部分；進階樣式與編輯待比對 |
| 縮放、平移、框選 | dp33BindTile、dp48Touch | viewport-controls.ts；alpha06 | XY 滑鼠已測；0.24 圓圖手動半徑及裁切；0.25 中心縮放/自動恢復及歷史已驗證；0.26 camera.ts、camera-controls.ts、alpha26：圓圖獨立局部檢視 1–8×，滑鼠／鍵盤／Chromium CDP 雙指與單指通過；不寫入專案；實機觸控、多欄直接互動、XY 編輯模式觸控待驗收 |
| 圖表專注模式 | dp46Toggle | chart-focus.ts、alpha21 | 唯讀全幅 dialog 已驗證；0.26 模態內局部檢視、平移、縮放已驗證；直接編輯尚未完成 |
| Undo/Redo | dp34HistoryMove | app/history.ts；alpha17/20 | 圖表及 tile 已測；總覽欄數為偏好不進歷史，0.28 匯入、來源名稱、單／批次移除與圖表共用歷史；分頁選擇不進歷史 |
| 樣式檔 | dpStyle、dpStyleLoad | appearance.ts；alpha13/14 | XY 可攜模板；0.24 舊 Style 基本外觀白名單部分轉換；0.25 共同 RF 外觀支援相同模板，Smith 專屬設定於工作區遷移；0.26 Smith 格線獨立可攜模板、草稿與明示套用通過；0.27 Polar 專屬模板及共同外觀非同步匯入保護；模板庫、聯合樣式及其他欄位未完成 |
| CSV、SVG、PNG、批次匯出 | plotExportCSV、dpExportApply、dpPNGdpi | chart/export.ts、browser-export.ts；alpha06/08/20 | 基礎驗證；自訂長寬比、SVG/PNG 實際尺寸已驗證；列印與批次 CSV 待盤點 |
| 專案多圖布局保存 | plotSaveWorkspace、plotRestoreWorkspace | workspace.ts、binary.ts、legacy.ts；alpha20 | R2 JSON/二進位通過；舊純 XY 遷移已保留欄數、跨度與高度；支援範圍內比例已遷移，0.25 已遷移明示且合法的 active 至該頁原 active 圖型；缺失 active 保留總覽 |
| 舊 Smith/polar 與跨 mode 資料遷移 | rfData、plotSnapshot.stores | legacy.ts、legacy-rf.ts；alpha23 | 支援完整 RI 矩陣、共同實數 Z0、Hz、精確 marker；非目前 mode 拆分保留，重建 SnP 不等於原始檔；不完整矩陣拒絕；0.24 RF 半徑與相容點樣式/圖例已轉換；0.25 原標記 ID、明示 active、基本 RF 外觀及 Smith 專屬格線設定已補齊；0.27 可遷移指定點數 1–10000；其他外觀仍待處理 |
| 永久儲存 | 舊版工作區 localStorage 路徑 | platform/storage.ts、storage.py | P0 未結案；0.19 來源導航被政策封鎖，0.20/0.21 未重試同一阻礙 |

| Smith 中央 r/g 刻度 | smithGridSVG | chart/smith.ts、alpha25 | 0.25 精確交點定位，水平雙列、短刻線與優先省略；Z＋Y 保留單一 Z 尺度；預設格線路徑 21 組一致 |
| Smith 密度、刻度、配色及線寬 | smithDensity、smithLabels、smithLabelSize、smithGridWidth | model/smith-appearance.ts、smith-appearance-controls.ts | 0.25 已完成支援範圍，含舊工作區設定遷移 |

| Polar 獨立格線 | V0.49 圓圖共用外觀 | model/polar-appearance.ts、chart/polar.ts、polar-appearance-controls.ts | 0.27 同心圓 2–10、角度步進 15/30/45/60/90°、顏色、刻度與線寬、可攜模板；次要刻度可能省略，未設定時完全保留既有 SVG |

## 下一輪建議
1. 已完成自訂比例與唯讀全幅專注；嚴格相容來源替換已完成，接續補齊互動與遷移。
2. 舊 Smith/polar 已完成支援範圍；0.24 已補相容樣式、半徑、RF 標記與全點散佈圖；0.25 已補 active、原 marker ID、基本 RF/Smith 外觀與中心縮放；接續圓圖進階互動及模板。
3. 持續列管永久儲存、Blob/ArrayBuffer、正式框架、跨平台與資安；沒有驗證證據不得結案。


0.26 重新執行原 12 組 Smith 中央刻度位置及文字邊界檢查，全部通過；`smith.ts` 與 Alpha 0.25 完全一致。


0.27 重新比對 108 組完整預設 XY/Smith/Polar SVG 位元組一致。


## Alpha 0.29 更新
已新增共用聯合樣式庫及 UI 第一階段精修。樣式庫目前只保存同圖型共用外觀與專屬格線，非 V0.49 全樣式完整對應；永久保存、圖例與曲線樣式、完整外觀差異、跨平台與列印仍需驗收。
