# RF Studio R2 — 統一產品與工程規格

**文件狀態：現行工程規格 1.30（目標要求，尚非正式產品驗收）**  
**基準：** `swz0103/RFstudio` / `refactor/scientific-plotting`  
**基準提交：** `63b9c31fa6041451fb02d7ef8135ed2f52b275da`  
**基準版本：** `0.50.0-alpha.30`  
**審查日期：** 2026-12-11

本文件以需求、架構契約及驗收條件為中心，不逐版累積歷史。它將替代分散的品質紀錄、功能差異矩陣與待辦文件，成為 RF Studio 唯一的產品工程規格。Git 負責保存修改歷史；測試程式與可重現的執行結果負責提供證據。本文內的「必須」表示目標要求，不表示目前已實作或通過驗收。基準狀態在第 10 節集中描述。

## 1. 產品定位與範圍

RF Studio 是面向 RF 量測、設計、校正與資料分析的本機優先工程工作站。使用者能匯入 VNA、ADS 或其他工程工具產生的資料，管理原始量測與專案，進行可追溯的數值運算，以工程圖表和可攜式檔案輸出結果。Web 與 Windows 桌面使用同一工程核心及資料格式；其他桌面平台依實際驗證再列入支援矩陣。預設離線、不要求帳號、不把量測資料傳給外部服務。

| ID | 模組 | 目標與邊界 |
|---|---|---|
| F01 | Data Plot | 表格與 RF 資料匯入、來源管理、多圖、XY/Smith/Polar、標記、樣式、匯出 |
| F02 | RF Data Analysis | 複數網路分析、參數轉換、阻抗與相位、穩定度及其他明確定義的衍生量 |
| F03 | Calibration | SOL、雙埠 SOLT、標準件模型、誤差項、校正套用、殘差與品質報告 |
| F04 | De-embedding | 已知 fixture 網路的移除、參考面移動、明示算法與適用條件 |
| F05 | RF Tools | dB/dBm/W、反射係數、VSWR、阻抗、傳輸線及其他已驗證工程計算 |
| F06 | Circuit Drawing | 可編輯元件、連線、接地、標註、繪圖與向量匯出；不包含電路求解 |
| F07 | Workspace | 專案、原始資料、衍生來源、樣式、交易、備份、遷移、復原 |
| F08 | Platform | Web、Windows 桌面、離線、檔案、可重現建置、安全發佈 |

**非目標：** SPICE/HB/EM 模擬器、完整 ADS 替代品、未驗證的 VNA 自動控制、任意儀器校正係數直接寫入，以及為了模組數量而設置無功能的頁面。專有儀器格式或控制必須另有型號、格式、權限、真機與回復測試。TRL 與 Multiline TRL 納入正式校正範圍 C07/C08，不預設已支援。

## 2. 全系統不可破壞的契約

- INV-01 原始檔：匯入時建立獨立的原始位元組快照與 SHA-256。重新命名只改顯示資訊。裁切、平滑、校正、轉換均建立衍生結果；不得覆寫原檔或假裝生成資料為量測原件。
- INV-02 工程數值：以 Hz、Ω、線性複數 RI、IEEE 754 Float64 為內部基礎；dB、GHz、度為具有明確單位的投影。公式、波定義、Sij 方向、參考阻抗與有效範圍必須可追溯。
- INV-03 缺值與奇異點：不把缺值、除零、開路、溢位、無定義相位補成正常數字。以明確狀態與遮罩表達；曲線不得跨無效區間連線，匯出須可辨認無效值。
- INV-04 來源身分：內容雜湊識別原始位元組；解析鍵同時包含格式、必要解析選項與解析器版本。檔名和別名不作工程數據的主鍵。相同位元組的不同解析解釋須明示或拒絕，不可默默混用。
- INV-05 資料流：圖表只顯示數值或操作檢視，不能成為 RF 運算的權威資料來源。顯示降採樣、縮放、半徑、樣式、座標切換不得改變原始樣本、計算結果或完整資料匯出。
- INV-06 交易：匯入、開啟、替換、計算與遷移先產生候選工作區，完整驗證後一次提交；失敗時保留前次有效快照，並釋放候選資源。儲存是否成功必須有獨立且真實的狀態。
- INV-07 可重現：衍生資料必須記錄父資料 ID、演算法 ID/版本、參數、對齊方法、單位及有效點策略。重開舊專案不得默默重新定義舊演算法；需要升級時提供明確遷移與提示。
- INV-08 相容與安全：舊專案不支援的資料或屬性必須提示或拒絕，不可悄悄捨棄；未知格式、惡意檔案、超限輸入、公式注入、HTML/SVG 注入須有控制。雜湊是損壞偵測，不代表來源簽章或真實性。

## 3. 目標架構與依賴規則

採單一 TypeScript 工程核心、功能模組化、平台適配器及漸進式遷移。初期保留原生 TypeScript 與 SVG；先修資料所有權、交易與 RF 語意，再遷移 UI。下列路徑是目標邊界，非目前均已存在的資料夾。

```text
apps/
  web/                 Web 組合入口、介面與平台綁定
  desktop/             Tauri 組合入口、檔案與桌面權限（規劃）
packages/
  model/               來源、資料集、Network、量綱、Plot、操作契約
  rf-core/             複數、矩陣、頻率網格、投影、相位與 RF 數值
  parsers/             Touchstone、表格、XLSX、格式驗證
  analysis/            RF 工程分析（依賴 rf-core）
  calibration/         標準件、SOL/SOLT、誤差模型、結果診斷
  deembedding/         fixture、級聯與參考面運算
  chart/               渲染、軸、格線、投影結果、幾何及匯出
  project/             封裝、schema、資料版本與遷移
  app/                 工作區命令、交易、快取、協調、用例
  platform/            檔案、儲存、雜湊、worker 的契約與實作
  ui/                  共用工作區、設計系統與操作元件（規劃）
  tools/               已驗證的工程計算（規劃）
  circuit/             電路圖資料模型與編輯（規劃）
tests/                 單元、契約、相容性、端對端、工程 fixture、效能
baseline/              V0.49 相容基準及雜湊（不是歷史文件，必須保留）
docs/RF_STUDIO_SPEC.md  唯一規範；版本歷史由 Git 管理
README.md              簡短定位、建置、規格入口
```

允許依賴方向（箭頭指向被依賴模組）：

```text
Web / Desktop ──→ UI ──→ App ──→ 契約與核心服務
                         │
                         ├──→ Parsers / Project
                         ├──→ Analysis / Calibration / De-embedding / Tools
                         └──→ Chart / Circuit
                                   │
         各工程模組 ────────────────┴──→ RF Core ──→ Model

平台 adapters 實作 App 所需要的介面，由入口注入；核心不得反向依賴 adapters。
```

ARCH-01：純數值、領域模型、專案 schema 不直接使用 DOM、window、IndexedDB、Tauri 或 React。雜湊等 I/O 能力以介面注入或平台獨立實作。ARCH-02：RF 核心與工程模組不依賴 Chart；Chart 可接收工程資料、執行顯示投影，但不得定義校正與量綱語意。ARCH-03：App 為唯一工程狀態命令入口；UI 可以持有尚未提交的表單草稿、焦點、折疊和相機狀態，不可直接變更已提交的 Plot 或 Source。ARCH-04：純畫圖、計算、格式讀寫、I/O 與互動各自具有測試邊界；禁止循環依賴、隱藏全域共享狀態及第二套工作區模型。ARCH-05：不為了結構漂亮而建立無實際用例的空層、框架或服務；每次抽離需有現行行為不退化的證據。

### 3.1 技術選擇

目前 TypeScript 5.8.3 / ES2022 / CommonJS 自建單檔 HTML，strict/noUnused 編譯。先保留可工作的建置方式。後續 React + Vite 作為正式 Web UI 的候選預設方案（不是工程正確性的前提）；完成小型遷移切片、尺寸與效能對比後才決定全面採用。Tauri 在 Web 核心、資料與平台契約穩定後接入；不複製 RF 演算法。單檔 HTML 保留為可攜預覽交付選項；正式持久化測試以支援的 origin 或桌面檔案系統為準，不把 `file://` 當成可靠資料庫。不要先引入多套大型框架、全域狀態庫或 Python runtime；scikit-rf 等可作獨立離線驗證參考。

## 4. 資料模型、工作區與儲存

### 4.1 資料分層

| 模型 | 必須包含 | 所有權規則 |
|---|---|---|
| RawAsset | SHA-256、原始位元組、大小 | 不可變位元組容器；名稱不是內容身分 |
| SourceRecord | 穩定來源 ID、RawAsset ID、原名、別名、格式、解析參數 | 由 Workspace 管理；別名可更新 |
| Dataset | 欄位識別、型別、單位、數據、有效遮罩 | 唯讀服務；未知單位不得假定 |
| Network | 埠數、Hz 網格、複數 Sij、Z0、波定義、有效遮罩 | 頻率優先、矩陣 row-major、RI 交錯；不得外露可寫底層 buffer |
| DerivedRecord | 父來源、算法及版本、參數、網格、單位、狀態 | 可重算，明確追蹤；防循環依賴 |
| Plot | 曲線引用、座標、樣式、標記、版面 | 僅 App 命令可提交；繪圖不修改資料 |
| Workspace | 來源、衍生圖、分析與校正結果、圖表、必要配置 | 單一提交快照；可版本化遷移 |
| Session | 選取、暫態相機、表單草稿及 Undo/Redo | 明確區分持久工程狀態與暫態狀態 |

Sij = 從輸入埠 j 至輸出埠 i 的散射參數，內部埠索引 0-based，UI 1-based。頻率 k 的索引 `2*(k*N*N+i*N+j)` 是 Re 的索引，Im 為下一個元素。輸入頻率必須有限、非負且嚴格遞增；特殊不等網格情況由顯式運算策略處理。實數共同 Z0 的現有支援不可誤標為任意複數、每埠 Z0 已完成。新模型要能表示而非默認支援這些擴充。

### 4.2 工作區命令與交易（D01–D04）

D01 工作區命令包含匯入、來源更名/移除/替換、建立/複製/重排/移除圖表、曲線/標記/樣式/布局編輯、建立衍生結果、開啟/遷移與保存。成功一次命令產生一次有效快照；可撤銷的工程操作共用單一有界歷史。無效命令不改變工程快照、歷史或持久資料。既有 50 步上限可作初始預設。歷史不必跨關閉持久化，並須明示。

D02 流程：讀入 → 驗證資源 → staging parse/cache → 數值及引用檢查 → 產生候選快照 → 提交有效快照 → 渲染訂閱更新。錯誤清除候選資源，不能在渲染成功前把候選視為已保存。需用修訂號或命令序列消除舊非同步結果覆蓋新資料。區分命令中的可撤銷工程狀態與 I/O 成功；若支援未保存的記憶體工作，必須持續顯示 dirty 狀態，並阻止使用者誤以為已保存。

D03 Web 保存：原始 blobs 與指向其雜湊的 Workspace snapshot 應在同一個邏輯交易提交（IndexedDB 可用同交易跨 stores）；失敗、版本升級 blocked、配額、視窗關閉、跨分頁競爭均須有測試。儲存後讀回及重算雜湊；仍需使用者可匯出備份。桌面以相容的 project codec、同卷暫存檔與平台支援的原子替換策略，驗證失敗回復及上次有效備份。不得保證任意斷電下零資料損失。

D04 來源替換預設嚴格匹配埠數、Z0、波定義、頻率/表格 X、欄位與有效 marker。異網格重取樣屬另一個明示運算，不能偷渡進替換。移除前檢查目前、隱藏與歷史曲線及衍生關係；歷史引用的資料仍須保留。快取從有效引用推導，不能把有效來源自動 LRU 淘汰造成圖表失效。所有權以不可變 Blob 或封裝式 Buffer 管理；TypedArray readonly 型別不是執行期不可變。比較複製成本、worker transfer ownership、峰值記憶體後確定實作。

### 4.3 專案格式與容量（D05–D06）

既有 JSON V1/V2/V3 依原契約讀取；JSON/RFSBIN01 V4 支援明示 RF projectionVersion=2，無 V2 descriptor 時仍輸出既有 V2/V3。二進位 RFSBIN01 V2/V3/V4 為主要可攜備份格式。RFSBIN01 header = 8-byte magic + 4-byte little-endian manifest length + 64-byte ASCII SHA-256 hex；其後 UTF-8 manifest 及順序串接的原始來源位元組。不是加密、簽章或壓縮格式。保留來源 hash、長度、順序、版本、引用、布局、曲線與 marker 驗證。新增不相容語意時明確升版；舊讀者拒絕未知版本，不自動破壞原檔。遷移回傳逐項警告及不可保留欄位；V0.49 重建 CSV/SnP 必須標記為重建來源，不能冒充量測原檔。

| 基準資源政策 | 目前常數或契約 |
|---|---:|
| 來源數量 | 256 |
| 單檔 / 來源合計 | 64 / 128 MiB |
| 專案 manifest | 4 MiB |
| JSON 原始來源合計 / 完整 UTF-8 JSON | 16 / 64 MiB |
| 解析快取估算准入 | 256 MiB |
| 批次圖表 ZIP | 1–100 張、單批未封裝輸出合計 120 MiB |
| Undo/Redo | 50 步預設 |

以上為目前保守上限，非實測處理能力。需增加解析中間物件、解壓展開、全部圖表、worker、匯出及 staging 的整體峰值預算；不得把快取估算當成 JS heap 上限。限制改動必須有量測、失敗處理與既有檔案相容性測試。

## 5. Data Plot 規格（F01）

| ID | 能力 | 驗收條件 |
|---|---|---|
| P01 | 匯入 | SnP/TS、CSV/TSV/TXT、數值 XLSX；選工作表、資料欄、Sij；格式支援矩陣與拒絕原因清楚 |
| P02 | 來源管理 | 清單、搜尋、別名、原始下載、預覽、雜湊、具名相依樹、嚴格替換、批次刪除與復原 |
| P03 | XY | 多曲線、雙 Y 軸、線性/log、自動及手動範圍、比例、線型、點符號、標題、工程單位；無效 log 點形成缺口 |
| P04 | Smith | Z/Y/Z+Y 格線、正確正規化、半徑及等比相機、獨立格線樣式、標記資訊；保留基準外觀與實軸定位 |
| P05 | Polar | 等比複數極座標、角度格線、同心圓、半徑、相機、專屬格線模板 |
| P06 | Marker | 實際樣本、最近頻率、min/max、差值、目標、交點、編輯與移除；插值 marker 明示區別並保存真實座標 |
| P07 | 曲線算術 | +/−/×/÷、頻率對齊、缺值與零點策略、量綱與相位規約、鏈式衍生 DAG；dB 與複數運算不得混淆 |
| P08 | 多圖 | 分頁、總覽 1–3 欄、自訂跨度/高度、排列、複製、獨立編輯、專注模式、視窗與觸控 |
| P09 | 互動 | XY 滾輪/平移/框選/重置；RF 等比相機；單圖及多圖所承諾的鍵盤、觸控操作 |
| P10 | 樣式 | 圖例位置/背景/字型/方向/透明度、參考線、註解；共用與圖型專屬樣式、具名可攜模板、持久模板庫 |
| P11 | 匯出 | 完整解析度 CSV、RF marker CSV、SVG、PNG（像素寬高與 DPI）、批次 ZIP、列印；明確完整圖與目前視窗差別 |
| P12 | 相容 | V0.49 實際樣本和合成工作區逐功能比對，遷移資料/marker/布局/樣式；不支援者警告或拒絕，不承諾複製舊 bug |

### 5.1 目前格式與資源邊界（非目標上限）

Touchstone：1–16 埠 S 參數、RI/MA/DB、共同正實 Z0；2.0 僅 Full 與明示二埠順序等支援子集。CSV/TSV/TXT：UTF-8 數字表格、標題與缺值，文字長度 40,000,000、儲存格 2,000,000 上限；不能把不明欄位視為物理單位。XLSX：僅數值工作表，ZIP 4096 項、XML/rels 展開合計 40,000,000 bytes、每張表 2,000,000 cells；不執行公式、巨集或外部連結，日期序號不得自動視為頻率等工程量。XLS/XLSM 非承諾支援。樣式庫目前 32 項、名稱 1–64 字元、JSON 128 KiB；共用與專屬格線模板不含來源、曲線、標記及工程範圍。點符號明示 1–10000 個，抽樣僅影響符號，不改折線、計算及 CSV。這些限制需透過實際測試再驗收。

### 5.2 Smith Chart 不變式

在正實數參考阻抗的反射係數條件下，`z=(1+Γ)/(1−Γ)`、`y=(1−Γ)/(1+Γ)`；`Z=Z0*z`。Γ=0 對應 Z0；Γ=+1 為開路、Γ=−1 為短路。實軸 r/g 刻度的位置為 `cx + sign*R*(v−1)/(v+1)`（Z +、Y −），Z+Y 保留清楚標示的 Z 實軸尺度。標籤避讓可垂直排列、引線或省略，不得水平移動而偽造實際交點。R 為單位 Γ=1 的像素半徑，手動擴大資料顯示範圍時需相應調整。非反射 Sij 可以在複數圖上顯示，但不得直接把其值當反射阻抗輸出。以非對稱二埠、50/75 Ω、已知阻抗、開短路、|Γ|>1、大/小尺寸與格線快照驗證。原始基準 HTML 不修改；只有具備數值與視覺證據才可修改格線演算法。

## 6. RF 核心與工程分析（F02、F05）

RF-01 建立獨立複數、矩陣、網格與量綱模型。矩陣逆/線性求解須檢查條件數或其他可靠的病態診斷，不用靜默 epsilon 修正有效性。各功能對波定義、埠數與 Z0 限制須有顯式前置檢查。

RF-02 先實作並獨立驗證 RI/MA/DB 投影、|Γ|、相位、阻抗、VSWR、return loss、插入損耗及 S/Z/Y/ABCD 轉換與級聯。ABCD 僅在定義適用的二埠及非奇異條件使用。RF Tools 的功率、幅度 dB、阻抗及傳輸線必須清楚使用的物理量和參考條件。

RF-03 主值相位採 [-180°,180°) 作為新算法的標準輸出；舊資料需明示相容處理。原始主值、unwrap、相位差、角度內插、繪圖跨界、交點/目標與 marker delta 均由共同規約定義。幅度為零時相位無定義；低幅度可依設定標記不可信。展相與內插不得跨越缺值；半圈相等時的方向選擇必須確定且有測試。以 `−dφ_rad/dω` 定義群延遲，必須註明數值微分方法、端點及無效區間。比較基準目前的算術、圖表投影與 RF marker 不一致問題。

RF-04 網格對齊預設完全相同網格；若需插值，明示交集、目標網格及複數 RI 或其他工程合理方法，不外推、不跨缺值。對純量資料採分段線性策略；相位採角度規約；複數運算直接使用複數，不能先轉 dB 或 wrapped phase 後代替矩陣。dB 差值的物理意義與維度檢查不得僅靠顯示文字或欄名。

RF-05 二埠穩定度、增益、K/Δ/μ 等以已知定義、線性 S 參數、實數共同 Z0 的適用範圍起步；分母為零、無效點、主動器件 |S|>1 不得被截成被動資料。被動性、互易性、因果性檢查是診斷，不可自動修改量測網路。進階算法各有獨立工程 fixture。

## 7. Calibration 與 De-embedding（F03–F04）

校正以獨立量測/標準資料與複數網路為輸入，不依賴圖表抽樣。保留原始資料、標準件定義、校正平面、量測方向、埠號、頻率、Z0、儀器設定、來源及模型版本。

| ID | 規格 | 驗收要求 |
|---|---|---|
| C01 | 標準件 | Ideal O/S/L/T、可編輯實際標準模型及量測/EM Touchstone；可描述 offset delay/loss、open capacitance、short inductance、load mismatch；明示各模型適用的數學式和單位 |
| C02 | One-port SOL | 直接性、反射追蹤、源匹配三項；由標準值與實測反射求解，診斷病態、殘差及無效頻點；校正資料另存 |
| C03 | Two-port SOLT | 前向、反向完整 12-term 模型；明確反射、傳輸、源/負載匹配、isolation 規約；量測標準與 DUT 所需矩陣完整性驗證 |
| C04 | 實際 PCB 標準 | 允許非理想 S1P/S2P 標準、不同埠的標準響應、正確已知 thru、參考面與 Z0；不能把非理想 thru 當 ideal 或僅憑 DUT 檔反推出唯一校正模型 |
| C05 | 驗證 | 人工誤差注入、已知 DUT 復原、獨立參考求解、重複量測、不參與求解的驗證件、前後比較與診斷；無效區段可辨認 |
| C06 | 結果輸出 | 校正後 S1P/S2P、各頻點誤差係數、標準設定、失敗狀態及工程報告；儀器係數/校正 kit 匯出僅在型號及格式實測後啟用 |
| C07 | TRL | 單線 TRL，明示 error-box/switch term 規約、Thru/Reflect/Line 定向、反射分支與傳播常數根選擇、參考面、line Z0；近 0/180° 奇異拒絕，20–160° 為設計建議而非精度保證；獨立 DUT 復原與 scikit-rf 交叉驗證 |
| C08 | Multiline TRL | 多線共同特性阻抗、長度與頻率覆蓋、線對選擇、分支連續性、病態與不確定度診斷；line impedance renormalization 必須有明示參考阻抗資訊；獨立驗證後才宣告支援 |
| E01 | De-embedding | 指定 fixture 方向、左右 port mapping、參考平面、波定義與網格；驗證級聯與逆問題、病態或無傳輸區段，不虛構復原值 |
| E02 | 追溯 | DUT raw、fixture raw、校正結果與 de-embedded 結果各自版本化，避免重複校正或重複去嵌入；保留執行順序與警告 |

一埠契約採明示誤差方向，例如 `Γm = ED + ER*Γ/(1−ES*Γ)`；求逆為 `Γ=(Γm−ED)/(ER+ES*(Γm−ED))`。三項求解、至少三個適當且獨立的標準、過定約束解、頻率有效範圍及容差都須測試。雙埠採完整已定義模型（例如 TwelveTerm），不可混用不同係數慣例。獨立對照可使用固定版本 scikit-rf 和人工複數 fixture；不表示其所有算法與誤差模型彼此可互換。實際 PCB 標準要使用其真實模型及校正平面，不能僅以理想件的三點驗證替代 VNA 量測驗收。

## 8. UI/UX 與平台規格（F06–F08）

UI01 採工程工作站式 layout：左側可收合模組/資料導航、上方工作區及檔案工具列、中間主要工程工作區、右側依選取項顯示屬性，底部或可展開區提供交易、運算及警告。既有 RF Logo 與已選擇的淺色方向可延續；未確認的細節由可操作的 UI 視覺樣本決定。不要在功能完整前反覆重寫全介面。

UI02 導入共用設計 tokens、按鈕/選單/表單/對話框/側欄元件、字體比例、鍵盤及焦點規則、清楚的禁用/錯誤/未保存狀態。工程參數以單位緊鄰數字、保留有效位數、可展開原始精度；計算結果與測試診斷不可被華麗視覺掩蓋。右側屬性依圖型與選取更新，不重置未提交草稿；警告不靠顏色單一辨識。桌面鍵盤、合理窄視窗、觸控、可讀圖表、長名稱與列印均有實際驗收。

UI03 Circuit Drawing 定義元件 ID、端點、wire/net、ground、座標、旋轉、樣式、標註及 Undo/Redo；匯出向量與專案 round-trip。編輯圖面不執行 circuit simulation。是否導出特定 netlist 格式依規格另行驗證，不預設已支援。

PL01 Web/桌面共用同一數值、專案、測試 fixture 與 UI 模組；平台檔案存取以最小權限。Windows 安裝、離線啟動、檔案開存、中文路徑、權限不足、更新與失敗回復須實測。Firefox/WebKit/Chromium 的實際支援矩陣、手機實機與列印另行驗收。所有量測資料預設本機處理；任何外部連線均須可辨識並明確授權。

## 9. 驗證與品質閘門

### 9.1 每輪開發的閉環

1. 從本規格選定需求 ID 和受影響不變式，固定基準 commit，列出目前行為、風險及驗收條件。
2. 閱讀實際程式碼與測試，能重現時先重現；在修改前補上應失敗或區分新舊行為的測試。至少比較維持現況、最小修改與較大重構的代價，不為重構而重構。
3. 實作最小可完整交付的功能切片；每個模組只承擔一類責任，錯誤路徑與資源釋放和正常路徑同等重要。
4. 依序執行乾淨建置、單元、契約、相容性、獨立數值、E2E、必要安全/效能與故障注入。不得透過放寬正確性斷言、刪測試或改掉基準來取得綠燈；更正錯誤預期時必須有理由和獨立參考。
5. 重新審查依賴、資料所有權、交易、風險與 UI。若有問題返回步驟 2/3；新的規格若被證明不合理，更新本文件與相關測試。
6. 只有達成明確條件且具可重現證據才更新驗收狀態；無法執行的測試標「受阻」，不是通過。依 commit、環境、命令、fixture、結果與失敗原因保存必要證據，Git/CI 保存歷史，不再每輪建立一份說明文件。

### 9.2 驗證矩陣

| Gate | 驗證 | 最低通過條件 |
|---|---|---|
| G01 | Clean build | 鎖定工具鏈、npm ci、strict/noUnused、從乾淨 clone 生成 HTML；基準可重建 |
| G02 | Architecture | 禁止反向依賴、循環、UI 直接改工程模型；純核心在無 DOM/儀器環境測試 |
| G03 | Numerical | 手算/解析解及獨立工具交叉比對；複數 Re/Im、埠順序、50/75 Ω、網格與奇異點；容差依算法及條件訂定 |
| G04 | Integrity | SHA-256、來源不變、同一操作的 commit/rollback、已損壞專案拒絕；工作區原子保存與重開、故障注入 |
| G05 | Compatibility | V0.49 及 JSON V1–V3/RFSBIN01、Alpha 0.30 功能與匯出對照；無未說明的功能/資料退化 |
| G06 | Browser/Desktop | 真實 origin/安裝執行、下載/重新開啟、跨重載、UI 互動、Firefox/WebKit/Chromium 及宣告支援平台 |
| G07 | Security | 不可信檔案、ZIP/XML 解壓與異常 token、XSS/SVG、CSV 注入、路徑權限、依賴與資源耗盡測試 |
| G08 | Performance | 固定機器與資料集下記錄解析、繪圖、匯出、操作延遲、p95、峰值記憶體；基準及上限壓力、長時間及取消/失敗 |
| G09 | RF bench | 實際 VNA/ADS 或獨立等效工程資料；量測校正驗證件、誤差診斷；按模組適用條件驗收 |
| G10 | Release | 所宣告支援範圍 G01–G09 適用項全數通過；無未結案 P0 資料或正確性風險；可回復與離線安裝交付 |

數值測試不採全域通用容差。初始建議：非病態的合成複數基本算術可先採 `abs(error) ≤ 1e-12 + 1e-9*abs(expected)`，矩陣、校正、相位、實測資料另依條件數、解析精度與量測不確定度定義。無效點、單位/方向、位元組、schema、雜湊與 ID 屬離散性質，須精確比對。效能目標先固定基準機器、1k/100k/1M 點代表資料、1/2/16 埠及單/多圖；不得將某個百萬點 SVG 測試擴大聲稱所有 16 埠百萬點可支援，超限應可預期拒絕。效能回歸門檻待取得實測基準設定，未任意宣告毫秒或記憶體目標為已達成。

### 9.3 現有測試入口的必要修正

`npm test` 為乾淨 TS 編譯及 `node --test tests/*.test.cjs`。S0 已將 `npm run test:e2e` 統一為 29 組已選定回歸腳本（26 legacy + 2 native + 1 storage），支援分組及 `--list`，不因單一失敗忽略後續結果；選定範圍內 FAIL 或 BLOCKED 皆回傳非零。固定 `RF_BASELINE_HTML` 指向 `008b10d173a5c4f822aac70b0db510dc347c0fa2` 的乾淨 worktree 建置；runner 驗證 checkout commit、tracked 修改與檔案位置，不等同證明被忽略的 HTML 是最新建置，仍須重建。README 說明 `RF_PLAYWRIGHT`、`RF_CHROMIUM`、分組與平台限制。release HTML 在 Git 只見 `.gitkeep`，須先建置。E2E 工具版本與跨平台 Python 腳本、完整自動化基準建置仍待補齊。

使用 `set_content` 或測試 hash bridge 的結果只算對應互動測試，不算真實 origin 或原生 SHA-256/持久化驗收。現有 `storage.py` 覆蓋 localhost 原檔保存、reload、讀回及下載相等，不等於完整快照交易、配額與崩潰復原。

## 10. 基準狀態與待解決問題（截至指定 commit）

狀態僅分為「源碼存在」、「部分實作」、「未實作/未驗收」。本次取得 GitHub 完整未截斷目錄（201 個 tree entries），比對 37 份 Markdown 文件（README 與 docs 36 份）及關鍵原始碼、測試入口。未執行該私人分支的完整建置、單元或 E2E；該 commit 的 combined status 及 push workflow runs 查詢為空。歷史 Alpha 0.30 文件的 160 tests 不等於第二分支測試證據。

| ID | 來源碼觀察 | 本規格要求及處置 |
|---|---|---|
| A01 | 圖表、曲線、標記及圖表設定由統一命令提交；讀取 plot 為獨立快照，Legend 拖曳只改暫態 SVG | D01/D02：待本輪 CI；工作區檢視選擇及完整交易仍須整合 |
| A02 | IndexedDB v3 保留 rawSources，新增 workspaceSnapshots 的完整 binary checkpoint；明示保存/還原、CAS、revision 確認 | D03：本輪 CI，跨分頁/abort/損毀、配額/blocked/關閉與回復驗收；P0 |
| A03 | raw source 與 parsed cache 已有獨立的所有權邊界；原始 bytes 讀取副本，NetworkView 僅標量讀取與迭代，DatasetView 凍結陣列；快取估算仍為 256 MiB | INV-01/D04/D06：本切片 CI、實際峰值、staging/生命週期驗收 |
| A04 | `resolve-plot.ts` 和 `chart/operations.ts` 用 x/y label 判斷量綱，核心相位仍在 chart | RF-01/03/04：建立工程型別和共用數值規約，再做 M3 |
| A05 | `chart/xy.ts` 對零幅度相位直接 atan2，`app/rf-marker.ts` 對零幅度回傳 null；`phaseCurveMath` 有 wrap，但 `delta` 純減 | RF-03：零幅度、跨 ±180°、顯示/標記語意一致性；現行相容需明確遷移 |
| A06 | `touchstone.ts` 支援 1–16 埠 S/RI/MA/DB、共同正實 Z0、部分 2.0 Full；沒有完整 2.x 規格或 2.1 宣告支援 | P01：規格矩陣、官方標準樣本、非支援形式拒絕，不假稱完整支援 |
| A07 | `prepare-plot-load.ts` 解析候選來源並驗證選取、marker、可繪圖；`export-plot-batch.ts` 在非同步前 snapshot plot，均已抽離 | 保留有用分層；驗證實際 UI 端原子性、資料快照、失敗回復及匯出一致性 |
| A08 | V0.49 遷移、雙軸、XY/Smith/Polar、50 步歷史、來源管理、模板與匯出等功能源碼存在；樣式/互動/列印/真實資料仍有缺口 | P01–P12：實際逐功能驗收；保留 V0.49 基準及資料安全 |
| A09 | `run_regression.py` 不含最新 CJS 與 storage；沒有此 commit 的 CI 結果 | G01–G08：已修測試入口；E2E 環境完整鎖定、乾淨建置及實際產品回歸仍待驗收 |
| A10 | 現行正式架構為原生 TS、自建 HTML；無獨立 analysis/calibration/deembedding/rf-core、Tauri、React/Vite 實作 | F02–F08/ARCH：不可用空目錄/規格冒充已交付；按第 11 節推進 |
| A11 | 舊 style library 為工作階段，完整圖例/曲線樣式、搜尋、持久化、進階 marker 與多圖直接操作仍不完整 | P06/P08/P10/P11：保留所有缺口，先使工作區資料可靠再完善操作 |
| A12 | 歷史文件列出 D1–D7 舊版缺陷；D1 為固定位置解析、D2 為 localStorage 保存風險，D2–D7 的完整定義及重現證據尚未確認 | G05：盤點舊版可重現缺陷與 V0.49 fixture，未驗證者不可消失；不猜測 D2–D7 內容 |

基準證據入口（皆固定至指定 commit）：
- [專案樹](https://github.com/swz0103/RFstudio/tree/63b9c31fa6041451fb02d7ef8135ed2f52b275da)
- [package.json](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/package.json)、[main.ts](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/apps/web/main.ts)
- [workspace-controller.ts](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/app/workspace-controller.ts)、[storage.ts](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/platform/storage.ts)
- [resolve-plot.ts](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/app/resolve-plot.ts)、[chart operations](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/chart/operations.ts)、[RF marker](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/app/rf-marker.ts)
- [Touchstone parser](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/parsers/touchstone.ts)、[binary codec](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/packages/project/binary.ts)
- [E2E runner](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/tests/e2e/run_regression.py)、[compatibility test](https://github.com/swz0103/RFstudio/blob/63b9c31fa6041451fb02d7ef8135ed2f52b275da/tests/e2e/scientific-plotting-compat.cjs)

### 10.1 現行 S0 驗證狀態

- 文件：舊 docs 36 份已由單一規格取代；原始基準、fixture 與工程程式不因文件整理變更。歷史可由基準提交取得。
- 測試編排：`tests/e2e/test_runner.py` 在 Python 執行 9 項 runner 單元測試通過；這些測試驗證編排、缺少基準/執行環境、失敗/超時及狀態回傳，不是 RF 數值或瀏覽器產品測試。`--list` 列出 29 組。
- GitHub Actions [S0 core run 48782907811](https://github.com/swz0103/RFstudio/actions/runs/48782907811) 在提交 `3595bf5cd88ff70549cd4a0ba4e35ccf9c7c405a` 實際通過 Node 22.16.0 clean build、164/164 Node 單元測試、9/9 runner 測試、V0.49 HTML SHA-256 驗證及固定 Alpha 0.30 worktree 重建；基準 HTML SHA-256 為 `ab2990d594c7f40255ac3a36a34a03eb58fd188ea83d9419d0a91f4aacdaf9ff`。G01 基準建置已具證據；此 run 未執行瀏覽器與儲存回歸。
- `.github/workflows/s0-core.yml` 新增獨立 browser job，在隔離環境固定 Playwright 1.57.0、Pillow 12.0.0、openpyxl 3.1.5 直接依賴，重建固定基準，執行全部 29 組已註冊腳本。Linux ephemeral runner 用相同 Chromium 供既有 Python/Node 腳本，尚不等於完整 transitive lock 或跨平台驗收。新 browser job 的實際結果須由對應 run 證實，不能以工作流程存在視為通過。
- GitHub Actions [完整 S0 run 48783242930](https://github.com/swz0103/RFstudio/actions/runs/48783242930) 對提交 `a0a0c73c55db8a39d33a9f7cfc0d9619b59188d9` 的 core/browser 均成功；29 組瀏覽器與儲存測試全數通過（0 FAIL / 0 BLOCKED），其中 Alpha 0.30 JSON/二進位專案與 CSV/SVG/PNG、V0.49 RF fixture 遷移相等，localhost 原始來源儲存、reload、讀回及原始下載位元組相等通過。S0 在定義的 Linux/Chromium 基準範圍結案。這不是完整 IndexedDB 工作區快照、跨平台或 RF 數值驗收。
 
### 10.2 S1 現行切片：圖表生命週期命令
 
- `packages/app/plot-commands.ts` 定義新增、複製、刪除、移動及已 staging 的來源重綁替換命令，僅建構候選資料；`WorkspaceController.executePlotCommand` 以已提交快照為基準，拒絕未完成的舊式草稿，完整驗證圖表結構、來源引用與資源，逐一預檢變更的圖表，再一次提交同一個歷史。無效命令與 no-op 不清除 redo。預檢所見圖表為獨立副本。UI 先提交工程狀態再刷新呈現，提交後的 UI 例外與命令失敗分開提示。
- 原 `project/workspace.ts` 的圖表結構驗證移至 `model/plot-validation.ts`，由專案 codec 與命令共用；保留既有 API re-export、schema 版本與驗證語意。沒有新狀態庫，也未改 Chart/RF 算法。
- [S1 生命週期切片 CI 48784374593](https://github.com/swz0103/RFstudio/actions/runs/48784374593) 對提交 `426be2ea449e7ab7effc308b2c5ad086c589f0eb` 實際通過 171/171 Node 測試、9/9 runner 測試與 29/29 瀏覽器/儲存回歸（0 FAIL / 0 BLOCKED）。
- S1 曲線與標記切片將新增/衍生、名稱、顏色、Y 軸、隱藏、線型、點數與樣式、刪除曲線，以及 Marker 新增、最近頻率、極值、更新和刪除移入同一命令入口。曲線外觀 patch 不可改來源識別；刪除曲線與其標記一次提交；Marker 更新/刪除檢查原位置與樣本身份。保留既有編號、樣本及運算規約，不修改 RF/Chart 算法。預檢期間拒絕重入既有控制器的公開修改方法，新增 4 項單元測試；該切片尚待其對應 CI 驗證。
- [S1 曲線與標記 CI 48785981265](https://github.com/swz0103/RFstudio/actions/runs/48785981265) 已驗證 `52bbebecc0865a55904dd77922a5192c663c855b`：175/175 Node、9/9 runner、29/29 瀏覽器及儲存回歸，0 FAIL / 0 BLOCKED。
- S1 圖表設定切片：`plot-edit` 限制名稱、圖型、格線、Settings、版面及長寬比，所有工程圖表變更共用命令、驗證與歷史；移除舊公開 commit 及可寫 plots，讀取回傳 detached snapshot，reset 亦執行 schema 驗證。Legend 控制獨立成 Web adapter，移動僅暫態 SVG；放開提交一次、取消與失去 capture 回復且不產生歷史。來源 metadata 讀取及 admission 隔離；raw ArrayBuffer 仍共享。既有相容、RF 數值與封裝格式不變。新增 4 項 Node 測試，將舊草稿測試改為命令及快照隔離等價驗證；既有 Alpha 0.5 瀏覽器測試增加 Legend 取消、無歷史污染及單步 Undo/Redo 驗證，保留原本儲存、恢復和圖表驗證。本輪結果以 CI 為準。
- [S1 設定命令 CI 48787168809](https://github.com/swz0103/RFstudio/actions/runs/48787168809) 的 core 與原 29 組 browser 均成功；179/179 Node、9/9 runner。新增 Legend 取消測試的後續提交 `abd7936` 亦由 [CI 48787259006](https://github.com/swz0103/RFstudio/actions/runs/48787259006) 通過 core 與 29/29 browser，確認取消不提交、拖曳單步 Undo/Redo。
- S1 原始資料所有權切片：`model/source.ts` 的 owned source 私有 backing 僅在首次 admission 複製，凍結來源 metadata；讀取 bytes 僅交付副本、容量查詢不配置 raw copy，別名及歷史共享同一私有 backing。控制器、staging、重匯、容量與 codec 路徑配合新契約；原始檔與既有 JSON/binary/IndexedDB 磁碟 schema 未變。Worker 只 transfer 獨立副本，不能 detach 原始量測資料。新增 6 項 Node 測試，覆蓋輸入與讀取 buffer 修改、transfer、歷史/別名、重匯、codec roundtrip 及超限拒絕；資源與格式先檢查才 admission 複製；實際結果以本提交 CI 為準。
- [S1 原始資料 CI 48787823503](https://github.com/swz0103/RFstudio/actions/runs/48787823503)（`9feda47`）184/184 Node；[資源限制 CI 48787923909](https://github.com/swz0103/RFstudio/actions/runs/48787923909)（`dfa2f12`）185/185 Node；兩輪皆 9/9 runner、29/29 瀏覽器/儲存回歸，0 FAIL / 0 BLOCKED。
- S1 解析資料所有權切片：parser 仍回傳可寫的 `Network`/ `Dataset` transport DTO；ParsedCache 容量預檢後只複製一次，發佈凍結的 `ParsedView`。NetworkView 的 NumericVector 只提供 length、byteLength、at(index) 與 scalar iterator，不暴露 buffer、subarray 或可寫引用；DatasetView 深凍結欄、列、工作表，保留共享 sheet 身份。Chart、RF Marker、source preview、replace-source、prepare-load 及 Web 使用 read view；不改工程運算規則或檔案格式。快取讀取可共享同一不可變 view，避免每條曲線/每個 marker 複製全矩陣；取消的 pending parse 結果拒絕發佈且不得覆蓋新請求。新增 6 項 Node 測試（typed-array 邏輯區間、防修改、數值與 SVG 一致、worksheet、重複讀取、取消/重入、容量），更新既有 cache 測試的身份契約與取消結果。CI 尚待此提交驗證。非完整 parser schema 驗證，解析/複製峰值與 scalar 讀取效能仍待量測；256 MiB 為常駐估算而非真實 heap 上限。
- [S1 解析資料 CI 48788594588](https://github.com/swz0103/RFstudio/actions/runs/48788594588)（`94da564`）實際通過 191/191 Node、9/9 runner、29/29 瀏覽器及儲存回歸，0 FAIL / 0 BLOCKED。
- S1 工作區快照切片：`model/workspace-state.ts` 定義可保存的 preview descriptor、plotView、overviewColumns 及 revision snapshot。Controller 持有權威 presentation，讀取獨立快照；圖表/來源變更與 undo/redo 會清除失效引用，導航不進工程 Undo/Redo，避免重做被導航清除。revision 於有效工程或導航變更、reset、undo/redo 遞增，不隨 no-op 變動；為未來保存回報提供基準，尚未實作 dirty/save acknowledgement。Web 由快照渲染預覽、選取及版面；DOM 只提出變更，專案匯出使用單次 snapshot，載入在既有 parsed preflight 後一起 reset 工程與 presentation。沿用 codec 格式，新增 6 組單元測試；Alpha 0.4 瀏覽器測試增加 preview/工作表、總覽及圖表分頁完整 roundtrip，以及未提交 DOM 草稿不進專案的驗證。CI 待驗收。工程狀態已提交後 UI 刷新失敗不得逆轉有效歷史。 
- [S1 工作區快照 CI 48793193130](https://github.com/swz0103/RFstudio/actions/runs/48793193130)（`51b44f7`）實際通過 197/197 Node、9/9 runner、29/29 瀏覽器及儲存回歸，確認 presentation roundtrip 與未提交 DOM 草稿不進專案。
- S1 本機持久化切片：IndexedDB v3 加入 workspaceSnapshots，完整 binary Blob（既有 codec 的 manifest SHA-256、逐來源 SHA-256、工程/檢視 metadata）作單一原子 checkpoint；原始 rawSources library 保留且不作 restore 相依。選擇單 record 而非多 store 交易以避免跨引用孤兒、複雜 GC 和新 codec，代價為與 raw library 重複儲存、每次保存完整封裝。每 origin 一份、明示保存/還原，無自動保存；嚴格 durability 提示非斷電保證。交易內 CAS generation（128-bit random token）拒絕舊分頁寫入；成功 commit 後讀回並解碼檢查才確認 revision。保存與匯出區分，dirty badge 持續顯示；開啟外部檔案不代表本機已保存。還原先解碼/解析/圖表預檢，再 reset；歷史不永久化。新增 2 項 Node 測試、1 組 localhost 真實 IDB browser suite（v2 升級、完整 roundtrip、跨分頁 stale、實際 abort、損毀），runner 現為 30 組，待對應 CI 驗收。
- [S1 本機持久化 CI 48794627908](https://github.com/swz0103/RFstudio/actions/runs/48794627908)（`6045c14`）199/199 Node、9/9 runner、30/30 browser，實際驗證 v2 升級、完整 checkpoint roundtrip、跨分頁拒絕、真實 IDB abort、損毀拒絕及 raw library 保留。
- S1 儲存可靠性切片：同 store 的 current/previous 兩個 slots 在同一交易更新，僅將已解碼驗證的 current 轉為 previous；新 archive 寫入前驗證，CAS 仍以 current generation 保護，寫入後讀回失敗明示「交易已完成但未確認」，不宣稱已保存。使用者明示復原上一版，預檢通過才載入為 dirty 工作區，保留當下 current CAS token，下一次保存可修復有效 generation 的損毀 archive，且不將損毀 current 轉為 backup。識別自身損毀時拒絕覆寫，需匯出可攜檔後另設安全重置策略。上限兩份 checkpoint，原始 library 仍獨立；新增 1 項 Node 測試，擴充既有 localhost 測試：真實 IDB blocked/retry、注入 QuotaExceededError（不是實際耗盡配額）、兩 slot abort、備份復原及修復。實際結果以本提交 CI 為準。
- S1 效能初步量測：`npm run benchmark:workspace` 在 CI 固定 Node 22.16.0/Linux 環境、每個 case 獨立子程序、1 次 warmup + 5 次量測，2-port 10k/100k、4-port 100k、16-port 10k；列出 parser、immutable admission、native/owned trace、resolve/render、binary pack/unpack 的樣本/median/p95、raw/parsed/archive 大小及 process high-water RSS。逐點驗證 projection 相等與 codec roundtrip；非瀏覽器 heap、DOM paint 或 IDB 壓力測試，5 樣本 p95 只作診斷，不設定未經量測的速度門檻。結果須由對應 CI 實際記錄。
- S1 尚未結案：實際 quota exhaustion、視窗關閉及斷電限制、識別損毀安全重置、自動保存策略待處理。另加入寫入完成後讀回故障注入：dirty 不被清除，明示 restore 驗證實際落盤資料。備份只保留上一個有效版本、不保證永久保留；仍需匯出可攜專案。style library、相機/焦點仍為 session/transient。

### 10.3 圖表渲染邊界與開發預覽

`apps/web/plot-workspace-renderer.ts` 接收獨立圖表快照、來源清單與操作介面，建立圖表卡片及控制項；不持有 WorkspaceController、不直接修改已提交工程狀態。`main.ts` 保留命令提交、工作區導航、歷史與儲存協調；沿用既有 legend-controls 的取消拖曳與單步提交。這是既有 UI 的結構拆分，尚非 UI／UX 改版，也未導入新的狀態管理框架。

相容測試新增 XY 滾輪縮放、Smith 半徑、實際滑鼠圖例拖曳、逐步 undo/redo 與專案重開；使用固定 Alpha 0.30 獨立建置，逐一比較工程資料及 CSV/SVG/PNG 匯出。取消拖曳另外驗證分支修正後的契約，不要求重現 Alpha 0.30 的錯誤行為。瀏覽器測試固定縮放事件的 SVG 幾何，避免新舊控制列高度造成 WheelEvent 整數座標捨入差異。

`npm run preview:live` 提供僅限 localhost 的開發預覽；成功建置內容有變才刷新，編譯錯誤不替換最後成功頁面。獨立建置輸出避免與一般 build 混用；測試涵蓋 watcher、路由限制、建置失敗保留、瀏覽器自動刷新及同 origin 已保存工作區的還原。這是整頁刷新，不是自動保存或公開網站部署。開發預覽依 controller revision 與 save acknowledgement 判斷已提交工作區是否 dirty，I/O busy 時延後刷新；dirty 時顯示提示，保存成功後才自動刷新或使用者明示確認捨棄。新增實際 browser 回歸（取消、保存、捨棄、已保存快照不被覆寫）；未提交表單、session 模板、相機及手動關閉／刷新不屬本保護範圍。Windows 本機 Node 測試 201/201、runner 9/9；完整 Linux legacy/storage 回歸仍以本提交 CI 為準。

### 10.4 S1 收尾驗收

- [CI 48925449436](https://github.com/swz0103/RFstudio/actions/runs/48925449436)（`a06b679`）：201/201 Node、9/9 runner、30/30 browser，四組 RF workspace benchmark 成功。上一輪備份、blocked、abort、quota 故障注入、讀回失敗驗證已通過。[CI 48918601726](https://github.com/swz0103/RFstudio/actions/runs/48918601726) 亦全數成功。
- 本次先修復 Live Preview 未保存已提交工程資料可能被自動刷新遺失的問題；此提交的 CI 尚待驗證。後續以固定 benchmark 及 parser-only 對照定位大型 Touchstone 暫態配置，不降低資料完整性、格式支援或回歸要求。
- Touchstone 解析切片：不再建立全檔 lines、數值 `number[]`、2.0 body join；以逐行 header/token count 預檢及第二遍直接填入精確大小 TypedArray，支援跨行頻率記錄、Unicode whitespace、既有 RI/MA/DB、二埠順序及 2.0 子集。解析矩陣配置前採既有 256 MiB cache estimate 上限（不等於 process heap），不擴大格式支援。Worker 回傳自有 Network buffers 使用 transfer list，不移轉 workspace 原檔。新增 5 項單元測試；CI 另以 Alpha 0.30 獨立建置之同一舊 parser blob `3e5af1aff413ea27b7ff73f5b988ed49b0917591` 比較相同四組資料、獨立子程序、矩陣 byte hash、median 診斷（parser-only 記錄 5 個樣本與 high-water RSS；不宣稱瀏覽器記憶體或正式效能門檻）。實際結果以本提交 CI 為準。
- [初版雙遍 parser CI 48928163195](https://github.com/swz0103/RFstudio/actions/runs/48928163195) core 成功：206/206 Node、9/9 runner、四組矩陣雜湊與舊 parser 完全相同。parser-only S2P 10k/100k、S4P 100k、S16P 10k 的 RSS KiB 78292→64420、151332→117980、279396→170808、321584→184160；median ms 23.88→42.42、232.69→260.83、747.76→901.23、1097.23→1376.69。記憶體下降但速度變慢，不宣稱全面最佳化。本次復盤採 16 Ki 字元以下的逐行 native split 快路徑（不建立跨行陣列），保留超長行 scalar scanner，僅有 D/d 時轉換指數；待最新 benchmark 驗證取捨。
- Live Preview 首輪 [CI 48928021116](https://github.com/swz0103/RFstudio/actions/runs/48928021116) core 201/201，browser 29 PASS / 1 FAIL：scientific-plotting-compat 在重複專案下載時逾時，非已證明的 live guard 故障。移除同一工程狀態的多餘下載、保留最終專案內容比對，增加 timeout status 診斷；保存後刷新改用還原的持久快照驗證，避免瞬態提示競爭。未刪除任何驗收要求，不以重試遮蔽失敗。最新完整 CI 待確認。

### 10.5 S2 數值運算分層與曲線對齊

曲線對齊、加減乘除、交點與既有 marker delta 實作移至 `packages/analysis/curve-operations.ts`；Point 型別屬於 model。`packages/rf-core/phase.ts` 提供 version-1 派生曲線實際使用的角度 wrap 與主值相位短弧內插；chart 保留相容匯出與 CSV 格式化，App 的派生曲線解析直接使用 analysis。依賴檢查新增 analysis → analysis/rf-core/model、rf-core → rf-core/model 的限制，禁止反向依賴 Chart、App 或 Platform。

對齊採遞增游標線性合併，時間由逐節點二分查找的 O((n+m) log(max(n,m))) 改為 O(n+m)；算術、相位與交點皆逐段處理，不建立整份中間對齊陣列。原始點、實際輸出點與交點清單仍需儲存，不宣稱整個運算為常數記憶體。維持共同範圍、不外推、不跨缺值、分母跨零插入斷點、半圈方向與 signed zero 等既有語意；舊專案 schema、version-1 派生運算和 UI 不變。零幅度相位顯示與 RF marker 的不同語意、marker delta 的角度語意、global unwrap 及版本遷移仍未結案，不能把本切片視為完整 RF-03 驗收。

新增 7 項數值測試，包含獨立逐區間 oracle 的 80 組固定 seed 網格、缺值、退化範圍、無效 X、交點區間與角度邊界；Windows Node 共 213/213，原生瀏覽器兩組通過。`tests/benchmark-curves.cjs` 對獨立 Alpha 0.30 建置逐一比較 10k/100k 點、加減乘除/相位/交點的二進位結果 SHA-256（含缺值與交點區間）；12 組全部相同。每個版本/案例獨立程序、1 warmup + 5 samples，記錄 median 與 process high-water RSS，CI 執行同一比對，不設脆弱的時間門檻。本機 100k 相位 median 66.97→39.25 ms，交點 77.83→32.69 ms；交點 RSS 153360→98524 KiB。數字為特定 Windows/Node 診斷，包含測試資料與結果雜湊的程序峰值，非瀏覽器或全案效能保證；完整 Linux 結果以本提交 CI 為準。

### 10.6 工作區取代保護

- 外部專案完整預檢後，若目前 revision 尚未得到本機 checkpoint 確認，使用原生 modal dialog 提供保存後開啟、捨棄、取消。保存使用既有 CAS 與讀回確認；任何保存錯誤禁止取代原工作區。保留本機還原與上一版復原既有確認流程。手動離頁透過條件式 beforeunload 提示（瀏覽器政策可能抑制，不保證關閉或斷電保存）。匯出下載不視為本機 checkpoint acknowledgement。新增真實 origin 回歸，待此提交 CI 驗證。
- [最新已驗收基準 48952076281](https://github.com/swz0103/RFstudio/actions/runs/48952076281)：213/213 Node、9/9 runner、30/30 browser，12 組 curve-comparison hash 完全相同，實際由 scientific-plotting-compat.cjs 呼叫 benchmark-curves.cjs，並非缺少 CI 執行。100k phase median 38.25→14.69 ms，intersections 29.53→13.30 ms；均為該 Linux runner 診斷。

### 10.7 RF 數值投影核心與相容邊界

- `rf-core/projection.ts` 集中 RI→mag/dB/phase/re/im 與單埠反射阻抗公式。engineering-v2 對零幅度相位回傳 NaN、零幅度 dB 為 -Infinity、不可表示的幅度為 NaN；有限 RI 的 dB 以比例縮放避免 overflow/underflow；非有限 RI 不作有效投影。RF marker 沿用既有 null 表達及原有 reference/port/mask 驗證，使用共用核心。反射阻抗非完整多埠 S→Z。
- 舊專案及目前 Data Plot 明確使用 legacy-v1（保留原始 atan2 signed zero、零幅度相位及舊 magnitude/dB 表達），`trace` 提供 opt-in engineering-v2 供新數值層驗證；本輪不默默變更 marker 有效性、派生曲線、舊檔或 CSV 的意義。尚未提供 persisted projection version 與使用者遷移介面，不能宣稱現有 UI 已消除所有零幅度語意差異。新增 5 項獨立公式、極端值、strict trace/marker、mask、legacy parity 測試。
- [前次 CI 48958245980](https://github.com/swz0103/RFstudio/actions/runs/48958245980) 213/213 Node、browser 17 PASS/13 FAIL：舊測試未操作新 project replacement modal。修正 13 組測試的明示捨棄流程，不繞過 app guard、不刪除原有驗收；本輪 CI 待確認。

### 10.8 RF 投影規約保存與明示遷移

- [CI 48959437745](https://github.com/swz0103/RFstudio/actions/runs/48959437745)：218/218 Node、9/9 runner、30/30 browser，工作區取代保護及初版共用投影核心皆通過。13 組舊測試已修復，無跳過。
- TraceInput 可明示 `projectionVersion:2`；缺欄位保留 legacy-v1，不因重新開啟、複製或換圖型自動升級。選擇 RF 預覽規約影響新加入曲線，原始 XY 曲線可單獨經明示命令切換並 Undo/Redo；無效 marker 阻擋提交。衍生曲線保存兩個 operand 的版本快照，不隨原始曲線後續切換而改變；拒絕混合版本運算。表格不允許 RF 投影版本。Smith/Polar 仍用原始 RI，轉回 XY 使用保留的規約。現階段不自動批次遷移所有衍生曲線。
- 明示 V2 descriptor 的專案採 manifest V4，JSON 與 binary 都保留 view、trace、derivation operand 版本；不改 magic 或 raw hash。舊版 reader 拒絕 V4；V1–V3 不允許偷渡新版本欄位。無 V2 的專案仍維持原格式。工程 V2 相位沿用 atan2 的 ±180 端點，統一半開區間、unwrap、marker delta 與交點規約另驗收。這是數值投影切片，不是完整 RF-03。
- 本次 CI 驗收待確認；UI 預設仍相容 V1，以保留已建立的工程操作及回歸契約。

### 10.9 相位分析與有限數值穩定性

- [CI 48968419493](https://github.com/swz0103/RFstudio/actions/runs/48968419493)：221/221 Node、30/30 browser，V4 JSON/binary 實際匯出重開及 projection migration 驗收通過。
- 新增 shortest signed phase delta（半圈保留觀測方向）、逐有效區段 unwrap、Hz/degree→second group delay：非均勻三點微分、端點單邊 secant、孤立點無效、不跨 gap。UI 增加獨立的相位最短差按鈕，原 linear delta 保留。Unwrap/group delay 目前為可測純數值 API，尚未接入 plot descriptor、CSV 或 UI；不改既有 V4 principal phase 契約。取樣相位相鄰真實變化超過 180° 時無法唯一展相。
- 曲線交點、對齊與除法跨零在中間差值/乘積溢位時採縮放 fallback，普通運算保留既有公式與結果；極端有限數值仍受 IEEE754 可表示精度限制。新增獨立解析解與極端數值測試；以本次 CI 為準。

### 10.10 相位分析圖表與覆盤

- [CI 48973890783](https://github.com/swz0103/RFstudio/actions/runs/48973890783)：227/227 Node、30/30 browser，前次相位與極端曲線測試全通過。每輪執行「前次 CI 核對 → 原始碼與反例覆盤 → 最小完整功能切片 → 獨立數值/相容/E2E 驗證 → 未結案揭露」，不以測試數取代工程驗收。
- `analysis/network-projection.ts` 取代 chart 中數值投影，chart/xy 保留相容匯出；UI preview 與 App resolve 共用。V4 新增 engineering-v2 專用 mode `phase-unwrapped`（degree）與 `group-delay`（second）。保留原始頻率索引，Hz 計算後才轉 GHz 顯示。零幅度、mask gap 及孤立群延遲點不可建立 marker。可匯出曲線/marker CSV 並永久保存；舊 V4 reader 不認得新 mode，拒絕而不靜默改值。禁止新 mode 轉 Smith/Polar、切回 V1 或建立衍生運算；待量綱與跨 gap phase reference 契約確立才擴充。
- 覆盤修正：群延遲由局部 wrapped step 求導，不再相減大量累積展相值；極小 df 導致中間 degree/Hz overflow 時先除 360。尚不聲稱高噪聲微分、相位 aliasing、任意動態範圍或相位交點已完整解決。新增測試及實際 UI roundtrip，待最新 CI 驗收。
- 第二次覆盤：通用 constant-axis padding 為 ±0.5，對 ns 級群延遲會掩蓋結果；群延遲線性自動範圍使用相對尺度（全零時 ±0.5 ps），不改實際秒數。新增明確 advanced mode Y 軸相容策略：兩種新 quantity 各用獨立 Y 軸；加入時選相容軸，無可用軸要求另建圖表；舊 mixed axes 不變。禁止展相跨曲線交點（各 gap 的相位基準獨立）。此為有限新功能的顯示契約，非完整量綱系統。

### 10.11 覆盤修正與設計系統起點

- [CI 48978733937](https://github.com/swz0103/RFstudio/actions/runs/48978733937)：230/230 Node、9/9 runner、30/30 browser，展相及群延遲 CSV/V4 roundtrip 通過。[CI 48978849486](https://github.com/swz0103/RFstudio/actions/runs/48978849486)：231/232 Node、30/30 browser；alpha14 既有獨立 viewport 測試暴露新增 `plot.traces` 依賴。修正為明確 geometry/settings-only 介面加 optional traces，不改舊測試、不放寬其數值斷言。
- UI-A 起點：`apps/web/design-tokens.css` 集中 chrome 語意色、文字、控制項、邊框、尺度與間距；standalone builder 先串接 tokens 再 workspace.css，不需額外網路資源。保留現有色值與布局、工程 SVG appearance 和既有操作；尚不是完整工作站改版。色值、字級及控制尺寸集中後再逐區導入共用元件，避免一次改變所有圖表幾何。
- [CI 48980340240](https://github.com/swz0103/RFstudio/actions/runs/48980340240) core：231/232；原 viewport 單測已恢復，唯一失敗為 alpha16 原本只允許一份 stylesheet。修訂精確比對契約為 tokens + 換行 + workspace.css 完整串接，且新增無未定義 CSS var 檢查（不移除精確比對）。最新整合 CI 待確認。

### 10.12 複數與多埠矩陣求解

- `rf-core/complex.ts` 有限 RI 加減乘除、共軛、比例與幅度；乘除以各 RI 分量的二次冪 mantissa/exponent 表示極端中間乘積，避免整個複數正規化時抹除微小分量；純實／純虛除數採直接比例，極端結果超界明示拒絕。覆盤新增 1e308+j1e-308 除以 1 或 j 的反例。IEEE754 下溢與極端混合尺度的精度仍有限，不宣稱任意精度。
- `rf-core/matrix.ts` 1–16 階複數 LU partial pivoting、多 RHS、infinity norm reciprocal condition 估計及相對 backward residual；預設 min rcond=1e-12、max residual=1e-10（可明示調整，非量測誤差保證），不加入 epsilon 或 diagonal loading。病態、奇異、殘差及範圍各有診斷；無隱式偽逆。全矩陣有限且不修改輸入。
- `rf-core/network-matrix.ts` 單一頻率樣本的共同正實數 Z0 power-wave S→Z/Y，解 `(I-S) X=I+S` 或反式後比例轉換；拒絕缺值、混合/複數 Z0 及奇異矩陣。非 scalar reflection impedance；尚未加入 UI、全頻率批次、Z/Y→S、ABCD、級聯或 calibration。獨立 scalar/2-port 解析 fixture 與極端/病態測試，外部 RF 函式庫交叉驗證與 bench 仍未完成。

### 10.13 雙向網路轉換與獨立矩陣參考

- [CI 48980531630](https://github.com/swz0103/RFstudio/actions/runs/48980531630)：238/238 Node、9/9 runner、30/30 browser，viewport/CSS 封裝及複數核心全數驗收。
- `matrixToScattering` 完成共同正實數 Z0 power-wave Z/Y→S；與原 S→Z/Y 採相同 LU、rcond/residual policy。矩陣與參考阻抗正規化若直接把非零 RI 分量變為零，明示 range 或轉換錯誤；不默默接受錯誤零值。仍非任意精度、未含 renormalization、複數 Z0、ABCD 或掃頻 UI；單埠 rcond=1 不代表接近開路時對量測不確定度不敏感。
- 新增獨立 NumPy 2.3.5/LAPACK 參考程式：1/2/4/8/16 ports、50/75 Ω、兩種幅度、Z/Y 40 組（各包含正逆轉換與 rcond）；CI isolated venv 驗證，預期值不由產品實作產生。本次尚待實際 CI；scikit-rf 及真實 VNA 仍未驗證。

### 10.14 工作站操作切片

- 左側 Project Explorer 以已提交 Source/Plot snapshots 顯示資料來源及圖表；原生 details 分組可收合、顯示數量及目前選取。點選來源、單圖或總覽沿用既有 preview/presentation 命令；只在成功後導航，不直接改工程模型或新增歷史。列表 signature 避免無變更重建，保留分組及焦點。compact/mobile 隱藏 project tree，原導覽仍可使用。
- 圖表工作站模式為明示 UI-only toggle，隱藏大型來源管理及預覽區，保留資料選擇/專案工具、中央圖表及既有單圖 inspector；點選來源或資料導覽返回完整工作區。未改 SVG 匯出、project schema、既有 controls 或引入框架。此切片不是最終 docking/layout，尚需正式模組導航、共用 inspector、視覺驗收與草稿保護。
- 新增實際瀏覽器操作驗證及 ID 契約，既有 320–1366 px responsive 測試仍保留；最新 CI 待確認。

### 10.15 可檢視 UI 交付與回歸證據

- [CI 48982370063](https://github.com/swz0103/RFstudio/actions/runs/48982370063)：240/240 Node、9/9 runner、40/40 NumPy、30/30 browser，專案樹、工作站切換及 RWD 驗收通過。
- 每次 CI 交付 commit SHA 命名之實際 standalone HTML，以及 Chromium 實際操作產生的工作站、Smith、總覽及手機 PNG、synthetic S2P、可重開 project。使用者可從 private repository Actions Artifacts 取得，保留 30 天。生成腳本不注入 mock DOM 或布局 CSS，示範資料明示為 synthetic；不代表實機量測或正式 release。Artifact 可用與完整 CI 綠燈是兩個不同狀態，交付時須核對。
- 將可檢視介面及視覺覆盤列為後續 UI 工作的驗收證據；不以 ASCII 示意取代實際可操作成品。

### 10.16 RF 分析取樣檢查與工作站密度調整

- 真實 Chromium 截圖揭示工作站上方工具高度偏大，桌面 focus mode 將工具、總覽與匯出壓縮至共用列，限制單圖檢視高度以完整顯示 SVG；不修改 SVG 匯出尺寸。手機導覽配合新增模組調整。
- RF Analysis 第一個可操作切片：既有 committed RF 來源、零基取樣索引、S/Z/Y 矩陣、Hz/GHz 與共同實數 Z0、LU rcond/residual、原始 SHA-256 與單點矩陣 CSV。無插值、無原檔/專案覆寫，非全掃頻結果。
- 二埠小訊號 K、|Δ|、μ、μ′：以嚴格 K>1、|Δ|<1 及兩個 μ 判據一致才標示取樣點符合判據；分母為零、數值不可表示、距離界線 1e-12 或判據不一致不標示通過。依據 scikit-rf Network.stability 與 Keysight Measurement Expressions μ/μ′ 公式；非大訊號、全頻帶或 VNA 校正驗收。新增數值測試及實際 UI/錯誤清除/CSV capture，待 CI。

### 10.17 二埠級聯／去嵌入基礎

- [CI 48985138592](https://github.com/swz0103/RFstudio/actions/runs/48985138592)：243/243 Node、40/40 NumPy、9/9 runner、30/30 browser，RF Analysis 單點與實際 UI 證據通過。
- 依使用者決策暫停 UI 美化、布局重構與框架遷移，功能必要控制及驗證保留。優先 S3 網路分析 → S4 校正 → S5 去嵌入，UI 正式改版待功能成熟。
- `rf-core/two-port.ts` 共同正實數 Z0 power-wave S↔ABCD，電流方向兩埠均流入，內部 dimensionless T=[A,B/Z0; C*Z0,D]。直接 S-domain 連接波級聯支援 S21=0，不必轉 ABCD。去嵌入以兩次有條件數及殘差診斷的 normalized-chain solve 移除已定向 fixture；不直接求混合量綱矩陣的逆。輸入、輸出及重新嵌入均驗證。預設 min transmission=1e-12、roundtrip scaled error=1e-9 為數值保護，不是儀器動態範圍或精度保證。逐點 wrapper 要求相同取樣頻率與 Z0；不自動翻轉 fixture 或插值。
- 二次覆盤：全矩陣 scaled residual 可能掩蓋極小 S12 在 AD−BC 相消中消失；已知 S 的往返及重新嵌入另檢查每個非零 S12/S21 的相對誤差（預設 1e-6），拒絕不可靠轉換。直接 ABCD 輸入的 determinant 相消仍受浮點精度限制，不能由往返測試推斷量測動態範圍。
- RF 分析單點加入 ABCD 顯示及 CSV（A/D 無量綱、B Ω、C S）；級聯與去嵌入目前為可驗證單點 API，尚未提供掃頻、輸出 S2P、結果來源入庫或專用操作流程。獨立 NumPy 物理 fixture 及連接波方程測試待 CI。

### 10.18 掃頻輸出、TRL 路線與繪圖覆盤

- CI 48986342012 完整成功；CI 48986406364 core 248/248、48 組獨立二埠參考（最大 scaled error 1.237e-15）、browser 29/30。唯一失敗在固定 Alpha 0.30 baseline 的 download event timeout，不能宣稱完整通過；保留原測試，需重跑確認。
- 掃頻 S/Z/Y/ABCD 與二埠穩定度 CSV：逐點保留 Hz、索引、來源 SHA、Z0、診斷及有效值，無效樣本輸出狀態列而非補零；矩陣每次上限 200000 元素，穩定度同等指標預算，UI 每128頻點讓出事件迴圈並沿用工作區交易。未導入全掃頻結果入庫、曲線持久 descriptor、worker 或任意大檔。Touchstone 1.x S RI Hz 嚴格 writer，不輸出缺值或假裝為原始量測位元組；支援共同正實數 Z0，2-port 順序與 3+ port 矩陣順序明確。
- TRL：參考 Keysight TRL Calibration (https://helpfiles.keysight.com/csg/NA520xA/S3_Cals/TRL_Calibration.htm) 與 scikit-rf NISTMultilineTRL (https://scikit-rf.readthedocs.io/en/latest/skrf/calibration/generated/skrf.calibration.calibration.NISTMultilineTRL.html)。先完成 switch term / error box、line impedance、reference plane、root selection 契約，再實作單線、多線及獨立驗證。尚未實作校正。
- 繪圖功能與 RF 開發同步驗收，不恢復視覺改版。已修正展相 marker 跨 gap/跨獨立曲線比較、不同 projection version 的 XY marker delta、wrapped phase target 假交點（先拒絕，後續明示 circular 搜尋規約）；大量目標結果限制顯示前30點。後續 P0：完整量綱與 X 單位（含表格標籤誤判）、phase-aware intersections、Smith transmission/reflection 語意、log marker 可見性及極端 viewport；P1：持久模板庫、衍生 DAG、插值 marker、匯出目前視窗/完整圖、鍵盤/觸控與實際舊版功能矩陣。不得以視覺改版替代繪圖功能驗收。
- 本次 CI 待確認。

### 10.19 持久穩定度曲線與線上交付

- CI 48987763292：251/251 Node、40+48 組獨立 NumPy、9/9 runner、30/30 browser，前次 baseline timeout 未重現；掃頻與 Touchstone 匯出通過。
- V4 工程 V2 增加二埠整體指標 stability-k/delta/mu/mu-prime，固定索引 0,0（非 S11），僅 XY、原始完整二埠、不可衍生算術；四指標可同軸但不可混入其他工程量。逐頻點與 sweep 使用同一核心，null/invalid 保留缺口，原始來源 ID 與規約永久保存；可由 RF Analysis 一次新增圖表、Undo/Redo、CSV 及 project roundtrip。舊版不辨識新 mode 時拒絕而不改值。尚未提供穩定度專用快取、閾值線、全頻段判決或完整量綱系統。
- 繪圖覆盤：主值/展相曲線交點暫時拒絕，避免假交點；RF 與 table 不得只靠相同欄名建立衍生運算。既有 table 量綱仍待明示契約。
- 固定線上網址：repo private，使用者已建立 rfstudio.pages.dev 測試站及正式/萬用子網域 Access policies，repository secrets 與專案名稱 variable 已由使用者設定；預覽實測及正式自動部署仍待確認。CI 維持 opt-in 與完整驗收門檻，Cloudflare production branch main 與 GitHub 來源分支 refactor/scientific-plotting 分離；部署前查詢 production branch，拒絕不一致設定。不修改 GitHub main、不發布未驗證成品。瀏覽器資料保留依賴固定 origin，不同網址不共用 IndexedDB，部署前備份。

### 10.20 現行資料優先與增益分析

- 使用者確認目前無既有舊資料或專案需要遷移。新匯入 RF 的預設改為 engineering V2（首次選取或從 table 切換），不因舊版 parity 限制新功能；明示選擇 V1 的現存 RF session 仍保留其規約。現行規格、工程數值及資料安全優先；舊格式遷移不再為發布必備功能，後續分離並移除產品端 legacy adapter，先盤點回歸腳本替代現行功能測試。暫保留舊 reader、既有測試與 benchmark 作為安全隔離，不刪除任何使用者資料，不默默改寫已保存 descriptor。原始 SnP/CSV/XLSX 匯入、現行專案 roundtrip、儲存及損毀保護仍必須驗收。這一輪未完成全面 codec/legacy 清除。
- `rf-core/gain.ts`：二埠 matched GT、任意被動 ΓS/ΓL 小訊號 GT、MSG ratio、穩定判據通過才提供 MAG；使用穩定化公式避免 K 大時相消。Source/load 穩定度邊界以反射係數平面 circle/line/degenerate 明確區分；以直接 loaded-reflection 方程驗證 locus。近退化與非有限值明確拒絕，不把單點結果視為大訊號穩定性保證。RF Analysis 顯示 matched GT/MAG/MSG ratio 與邊界參數，尚未支援任意終端 UI、掃頻 gain 曲線、Smith overlay 或穩定區域填色。參考 scikit-rf max_gain/stability_circle 文件及 Keysight 增益定義。
- 繪圖覆盤：交點與 XY Marker delta 額外拒絕 RF 與表格混用（即使欄名相同），交點拒絕不同投影規約；仍非完整量綱系統。首次 CI 48997577952 因 gain.ts 未使用 import 未通過 strict build，已修正；不放寬編譯規約。
- 最新線上部署已於 CI 48996207473 通過 core/browser/web-package/deploy-preview；正式站 rfstudio.pages.dev 維持 Access，後續提交僅完整 CI 通過才部署。本輪待新 CI。

### 10.21 公開實測參考與增益掃頻

- CI 48997742277：257/257 Node、88 組獨立參考、30/30 browser，Cloudflare 部署成功。新資料工程 V2 預設驗收。
- 全頻 Matched GT、MAG、MSG ratio CSV 以線性功率比表示，MAG 只在嚴格穩定判據通過時提供；新增 V4 持久 dB 投影及一鍵增益圖表，三指標同軸，與 stability/其他工程量隔離；undefined 保留 gap，不自動填值。兩埠整體指標固定 0,0，不能轉 Smith 或衍生算術。未實作任意終端掃頻、實際穩定圓疊圖。
- 公開資料驗收：scikit-rf v2.0.0 commit bae3832d6b31a3da8bb7320656670517dcc2edc6 的 190ghz_tx_measured.S2P（官方 measured active two-port example）及 ring slot.s2p；CI 自 upstream 下載並驗 Git blob SHA，原始檔透過 Chromium 的真實匯入控制載入，匯出 S、K/Δ/μ/μ′、GT/MAG/MSG CSV 與持久 gain project；以獨立 scikit-rf 2.0.0、NumPy 對照所有頻點、矩陣元素、缺值與來源 hash。不改寫資料、不把公開資料包進產品、不把一致性等同實機校正精度；公開來源不可取得時明確 CI failure。實際誤差及結果須查對應 CI，待驗收。
- 後續新增工程模組須優先使用公開可追溯 fixture（量測或有標示的模擬），固定來源版本/雜湊、參考算法及容差，保存逐頻點失敗診斷。保留合成已知真值及反例，公開資料不能取代奇異/極端值測試。SOL/SOLT/TRL 特別要求不參與求解的 DUT/verify standard 與獨立校正工具比對。

### 10.22 公開繪圖資料集與實際座標驗收

- CI 48999098486：259/259 Node、30/30 browser，兩公開二埠共 1002 頻點實際匯入、數值與 scikit-rf 比對通過，Cloudflare 部署成功。各指標 max scaled error：190GHz K 1.506e-15、Δ 1.388e-16、μ 2.402e-15、GT 6.735e-16、MSG 6.624e-16、MAG 9.050e-16；Ring Slot K 8.881e-16、Δ 3.331e-16、μ 8.870e-16、GT 4.441e-16、MSG 0、MAG 1.041e-13。
- 新增 public_plot_reference.py：固定 upstream commit/每檔 blob hash，共 10 個 1–4 埠公開資料，RI/MA/DB、50/75Ω、多行矩陣；新增一埠短路/延遲短路/天線、兩條傳輸線、三埠 tee、Agilent 四埠、Mini-Circuits 三埠。實際 Chromium 原始檔匯入、全矩陣 CSV、7 種 XY 投影 CSV、Smith/Polar RI、獨立計算 SVG 路徑座標（0.0051 intrinsic SVG units 容差，排除 >3200 點降採樣、group delay 額外 padding）、marker exact sample CSV、PNG/SVG 與 binary roundtrip。生成逐檔 JSON CI artifact。量測與合成來源分別標示，不聲稱所有 upstream 檔皆量測。新測試待 CI 實際驗收；group delay SVG、gain/stability path、對數軸、降採樣、雙 Y 軸、Excel/CSV 公開資料、完整多瀏覽器與穩定圓疊圖仍須補齊。不放寬現行測試。
- 使用者要求不限測試數量、優先擴展具實質覆蓋的公開 fixture；增加新的格式、埠數、Z0、頻率、非互易、奇異性、缺值、操作、匯出、效能與故障注入；數量本身不是驗收指標。

### 10.23 嚴格繪圖一致性與大資料量

- CI 49000002476：259/259 Node；兩份公開二埠數值及 7209+1809 曲線點檢查通過（最大 SVG 座標偏差分別 0.00500/0.004998），第三份 Delay Short 的 XY 座標誤差 0.077935 超過 0.0051，未部署。初步定位為近常數 RF 曲線自動範圍放大浮點差異。V2 線性自動 Y 軸（非群延遲，無使用者指定 min/max）非零跨度下限 1e-8 × max(1,|lo|,|hi|)，預覽亦採同規約；不修改來源、數值投影、marker 或 CSV，不擴大座標驗收容差。須經新 CI 確認原因及修正效果。
- 公開資料新增 live/exported SVG path 完全相同、binary roundtrip byte-exact、重開後 SVG byte-exact，仍保留獨立 NumPy/scikit-rf 數值及座標驗證。原始位元組、來源雜湊、索引、缺值及同算法可重現輸出必須完全一致；跨語言獨立浮點算法採有根據的嚴格誤差門檻，不能承諾跨引擎 bitwise 等同。
- 新增 3200/3201/10001/40001/100000/1000000 點合成降採樣單元反例：完整保留 bucket 首尾/極值、尖峰/凹口、原始順序、缺值斷點及 SVG 路徑精確一致。百萬點僅為合成 renderer core 壓力案例，非實測、非完整瀏覽器匯入容量承諾。後續須補大資料真實瀏覽器匯入、全解析度 CSV、峰值記憶體、時間、雙軸、log、非均勻網格、跨瀏覽器與公開大檔。結果待 CI。

### 10.24 穩定度實際繪圖與 SOL 校正核心

- CI 49000756159：266/266 Node、30/30 browser、10/10 公開繪圖資料、22338 曲線樣本比對；最大 SVG 座標偏差 0.005032（門檻 0.0051）；Delay Short 修正後 0.004992；binary 與 SVG 重開 byte-exact；合成百萬點核心降採樣通過；Cloudflare 成功。公開大檔與完整大資料 browser 尚待補。
- C01/C02 第一個核心切片：`calibration/standards.ts` 支援常數 open C、short L、被動複數 load 及匹配 offset 單程 delay/loss；不等於完整商用校正套件多項式或不匹配傳輸線。 `calibration/one-port.ts` 恰三組已知/實測標準求三項誤差，複數線性求解、rcond/residual、前向標準殘差及近奇異反算拒絕；全掃頻同正實 Z0/完全相同網格、逐點失敗診斷（50000 點上限）。不插值，不自動換成 ideal，保留獨立 DUT；尚無 SOL UI、校正 session/Touchstone 輸出、超定最小平方或 thru model。
- 公開 SOL 獨立驗證：scikit-rf oneport_tiered_calibration/tier1 公開 8 檔，short/load/ro 三已知及三實測輸入，未參與求解的 delay short 實測作 DUT；校正後逐頻點對照 scikit-rf OnePort 2.0.0 及三誤差項，另報告與 nominal ds 的偏差，不能等同實機精度。以實際 RF Studio parser 與 core CLI 運算，不宣稱 SOL UI 驗收。固定 upstream commit/每檔 blob 雜湊。
- RF Analysis 加入當前頻點 ΓS/ΓL 的獨立 Smith Chart，僅被動終端單位圓內綠色表示 |Γother|<1；circle/line/degenerate、clip id 隔離、半平面、顯示範圍拒絕。為暫態 inspector，不是持久多頻疊圖；公開 stability circle 對照及 UI 座標驗收下一切片。本輪新增功能與測試待 CI。

### 10.25 SVG 四位小數與分層驗收（待 CI）

- 曲線與資料點符號統一於 chart/coordinate.ts 的 SVG_CURVE_DIGITS=4；原始 RF 數據、CSV、marker index、降採樣及專案 schema 不變。主圖及預覽使用獨立的 Float64 座標投影函式，僅 SVG 序列化時捨入；格線、字體、標記標籤及穩定圓獨立 renderer 不在此次格式變更範圍。
- 保留公開獨立 RF 數值與原端到端 0.0051 SVG units 上限；新增以實際全精度 CSV 獨立投影的 0.00005 + 1e-10 SVG units 門檻、四位字串格式檢查及單元精確字串/投影端點/缺值測試。0.00005 為半個末位量化，1e-10 為普通畫布尺度浮點餘裕，不用於 RF 數值或掩蓋近常數軸放大。逐檔記錄兩種座標誤差；不宣稱跨算法位元相等。
- 舊 Alpha 0.30 的 SVG/PNG 不再假定 byte-exact（有意變更輸出精度）；保留原工程狀態、操作、CSV 完全相同，SVG 非數字結構與原兩位座標差上限 0.0051、PNG 標頭與尺寸；本版 JSON/binary 路徑完整輸出仍須 byte-exact，公開檔重開 SVG 與 binary 仍逐位元組一致。既有合成百萬點核心降採樣檢查改成四位精確路徑，不改取樣選擇。需以 CI 查實效能與檔案大小變化、補真實大檔/群延遲/雙軸/對數/穩定圓座標驗收；本切片未完成 SOL UI。

- CI 49002656353 首輪 Node 270/273：三項既有 Smith/Polar 幾何、手動半徑及雙軸 log 缺值路徑仍硬編碼兩位小數；保留相同理論座標、路徑命令與所有其他斷言，精確更新至四位小數，重新驗收。

### 10.26 三線：SOL 操作／群延遲座標／資料邊界覆盤（待 CI）

- A：RF 分析新增暫態 SOL 七來源選擇、完整頻率診斷 CSV 及校正後 S1P。校正 session 模組不依賴 DOM、繪圖或儲存；明確要求三個不同實測來源及獨立 DUT。匯出重新計算，保留來源 SHA、頻率、三項複數誤差、rcond/residual、缺值；任何無效點拒絕 S1P，不自動匯入或覆寫工作區。尚未提供持久 session、解析標準件 UI、SOLT。
- B：公開 tier1 實測校正測試擴充至實際 Chromium 七檔匯入、角色選擇、CSV/S1P 每點與 CLI/scikit-rf 比對、重複匯出 byte-exact、重用標準拒絕。公開繪圖補群延遲專用自動軸獨立投影及四位小數驗證；數值比對原門檻保留。
- C：一埠求解前檢查資料與 mask 長度，避免將結構性損壞當作單頻缺值；衍生輸出不偽造原始 source hash，重用現有 Touchstone writer，來源快照與 UI 隔離。現階段不為暫態操作增加專案 schema，避免尚未確定的 SOLT/TRL session 需求形成錯誤抽象。仍需檢查 SVG 檔案大小與效能、完整大資料 browser、校正 provenance 與持久 schema；本輪結果以 CI 為準。

### 10.27 四線：模型標準、SOL provenance 修復、bundle 清理（待 CI）

- CI 49003159975 core 成功、browser SOL CSV 下載逾時，部署跳過。解析器預設空 sourceId，快取入庫改採原始位元組識別，保留 parser buffer 所有權；不是放寬獨立 DUT 檢查。公開 browser 測試失敗時印出校正與工作區診斷。
- A：使用 DUT 精確網格及 Z0 產生 Open C、Short L、Load R+jX 與 matched offset 的模型 S1P，明確標記模型及參考網格 SHA；使用者重新匯入為已知標準。增加解析式 NumPy 比對與重複匯出檢查，尚非完整校正套件多項式。
- B/C：共用標準核心與 Touchstone writer；解析快取作為來源識別單一權威，避免 UI 各自補 hash。打包改為 main/worker 各自從入口追蹤實際 CommonJS 靜態依賴（TypeScript scanner），不再將全部編譯模組各複製一次；加入 worker 不含 UI/校正之測試，輸出模組數與容量。全圖與效能需 CI 驗證。
- D 檔案乾淨度：刪除四個一次性歷史跨 Alpha 版本 SVG 完全相等/截圖工具（tests/compare-alpha27.cjs、tests/compare-auto-radius.cjs、tests/compare-smith-axis.cjs、tests/e2e/compare_smith_screenshot.py），其舊版 byte-exact 前提已不適用四位小數規約；不在現行 runner、CI、package scripts 或 README。歷史可由 Git 取回，保留現行幾何、Smith、半徑、樣式、公開 SVG 回歸。baseline HTML 仍被 build 取 logo 且有雜湊驗證，release/.gitkeep 保留；未註冊早期 browser 腳本及相容 shim 尚未確認全部替代，不貿然刪除。後續建立持續孤立模組及測試入口審查。

### 10.28 五線：效能獨立驗收與校正前後比較（待 CI）

- A：SOL 增加可再匯入繪圖的校正前後 CSV，全頻率、原始/校正複數、幅度、狀態及缺值；獨立公開 DUT 瀏覽器測試新增逐點與重複匯出比對。
- B/C：共用 csvCell 移至 project/csv.ts，圖表保持既有 re-export，校正不再依賴 chart 匯出工具。原有格式防公式注入保留。
- D：上輪 core 276/276，主 bundle 97/102 模組、420038 模組 bytes，worker 5/102、16804 模組 bytes；不將產物縮小當成已證明速度改善。此次保留仍需測試的相容模組，無額外刪檔。
- E：新增 CI 每次獨立建置 HEAD^，在同 runner 交替先後順序、同一合成輸入，以隔離子程序比較各功能 10000/100000 點（依容量限制 50000），1 次 warmup + 7 次量測，中位數/樣本最大值（7 樣本的 nearest-rank p95）、process peak RSS、輸出 bytes、digest、環境與 SHA，逐項 JSON artifact。相同契約 digest 必須一致；新功能無 parent 基準標記 new-baseline。初始效能警戒：median 超過 max(2ms,20%)、p95 超過 max(5ms,35%)、RSS 超過 max(16MiB,20%) 列 investigate；不是無條件部署阻擋或放寬正確性。需重測以區分 runner 噪音、建立各功能 SLO，持續擴增 browser 真實延遲、PNG、workspace、XLSX/CSV/TSV、undo/redo、穩定圓、去嵌入及桌面，未測項明列，不宣稱完整效能驗收。

- 效能 runner 覆盤：工程投影 policy 使用既有 engineering-v2 字串契約；同一輪 harness 修正仍以 bd8d906 為比較基準，並將既有 workspace benchmark 以兩版本配對執行（parse/admit/native/owned trace/render/pack/unpack、RSS 與容量），替代原先只有 current 的單獨診斷步驟，不刪除 benchmark script 或功能測試。

- CI 49004170099 core 276/277：架構 gate 正確拒絕 chart→project；修正將共用 CSV 格式工具移至無上層依賴的 format/csv.ts，保留 chart 禁止依賴 project/platform 的限制，新增 format leaf 斷言。校正比較 CSV 改為全數字欄位與 correction_valid 0/1，避免文字診斷欄位導致現行數值表格 parser 拒絕重匯入；完整診斷仍由既有診斷 CSV 保留。增加實際 parseTable roundtrip 單測。重新驗收。

## 11. 依賴導向的開發順序

| 階段 | 交付與需求 | 可開始下一階段的條件 |
|---|---|---|
| S0 基準與規格 | 收斂文件、乾淨建置、統一測試入口、固定 V0.49 和 Alpha 0.30 基準；修正 status 與發佈說明 | G01/G05 基礎驗證可重現，未通過項明示；規格與基準已固定 |
| S1 資料與交易 | A01–A03、D01–D06；命令層、不可變來源、staging/rollback、Web 儲存、可攜備份 | G02/G04/P0 通過，不把既有 UI 或科學繪圖當重寫犧牲品 |
| S2 科學繪圖完備 | P01–P12；來源、marker、圖例、模板、互動、匯出、V0.49 差異；相位共用契約的必要切片 | G03/G05/G06 適用項；Smith 格線與工程資料不退化 |
| S3 RF 核心與分析 | RF-01–RF-05、F02/F05；S/Z/Y/ABCD、相位、頻率對齊、穩定度、基本 RF 工具 | G03 獨立 fixture、病態診斷、量綱契約通過 |
| S4 校正 | C01–C08：SOL → 12-term SOLT → PCB 標準與報告 → TRL → Multiline TRL | G03/G09；獨立 DUT 和真實量測驗證；型號專用功能另驗 |
| S5 去嵌入 | E01/E02、fixture 級聯及逆問題、校正與 de-embedding 輸出 | G03/G09，已知 fixture/DUT 復原與不良條件拒絕 |
| S6 正式 UI / 平台 | UI01–UI03/PL01；共用設計系統、React/Vite 遷移決策、Tauri Windows、電路繪製 | G06/G07/G08；實際安裝與工作區往返 |
| S7 正式發佈 | 支援矩陣、資安、效能、實測、離線交付、相容與備份 | G10，所有宣告支援功能符合各自門檻 |

S1/S2/S3 可在明確介面下平行安排不相依的切片；相位與數值契約需在相關圖表功能之前先完成。UI 設計系統與頁面原型可以早期並行，但不以視覺重寫取代 P0。桌面技術驗證可提前，不應複製未穩定核心。依賴尚未通過者只能做隔離原型，不得標示正式功能已完成。

## 12. 文件收斂與管理原則

規格內容驗證完成後，README 只留專案定位、建置/測試命令、支援範圍摘要與本規格入口。docs 只保留 `RF_STUDIO_SPEC.md` 為單一規格，不再保留 `quality-alpha*`、`quality-gate-alpha*`、`parity-v49-alpha*`、`backlog-r2.md` 等歷史性獨立文件。既有歷史文件由本文件所列基準提交定位；遺留未驗收事項保留於第 10 節，README 只指向本規格；不修改 baseline、fixtures、測試或量測資料，不重寫 Git 歷史。獨立計算 fixture、格式 schema、可執行測試、建置檔及自動產生的驗證輸出不是歷史說明文件，不因整理文件被刪除。每次開發更新對應需求與第 10 節驗收狀態；不得以更多歷史文件替代實際修正。

本規格經同意作為第二分支的現行開發依據；舊說明文件由 Git 基準提交保存，不保留於現行目錄。已完成文件索引整理與關鍵程式/測試契約靜態核對；尚未完成私人分支可執行驗收、V0.49 每一操作獨立重現、全量程式逐行審查、真實 VNA 與實機測試，因此不能宣稱目標架構已建立或數值均正確。React/Vite/Tauri、具體階段順序、資料所有權模型及初始數值容差為本次提出的設計決策，需以實際用例、相容性與測試結果持續校正。

## 13. 外部工程參考

- [IBIS Open Forum — Specifications](https://www.ibis.org/specs/)：Touchstone 版本與正式規格入口；目前程式的部分 2.0 支援不能等同完整 2.x 支援。
- [scikit-rf — Calibration](https://scikit-rf.readthedocs.io/en/latest/skrf/calibration/index.html)、[OnePort](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.OnePort.html)、[TwelveTerm](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.TwelveTerm.html)：校正模型與獨立參考驗證入口。
- [MDN — Using IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)、[Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)：交易、儲存配額、來源及資料回復限制。
