# RF Studio 產品與工程規格

產品要做什麼、資料與計算必須守住什麼、程式怎麼分層、怎麼驗收。操作說明在 [README](../README.md)，實測與文獻紀錄在 [EVIDENCE.md](EVIDENCE.md)，修改歷史在 Git。

「必須」是要求，不代表已完成；做到哪裡看第 10 節。

## 實測資格強制規則

自行生成的理想、Error Box 反向嵌入、合成 NumPy/scikit-rf、EM 模擬資料僅作單元回歸、數值邊界或效能測試，不能作為演算法實測正確性或發佈精度證據。已校正參考特性、相同硬體重複量測、衍生組合、參考答案輔助相位分支均須獨立標記。正式校正資格必須依原始實測、不同物理 DUT、獨立特性與溯源及不確定度取得；頻率/參考平面/阻抗/校正模型明確，失敗及缺失不得隱藏。CI regression 與正式校正資格分離：`calibration-qualification.json` 每次檢查都記錄逐模組實測證據雜湊，formal-calibration-qualification 改為手動執行的獨立流程，證據不足仍判失敗；開發版 preview 仍由既有 core/browser gate 控制，不得標示正式校正合格。目前沒有完整物理資格，禁止以合成案例總數宣稱精度。

### 工程交付契約（使用者確認 2026-12-13）
工程可用與正式計量資格分別判定。各校正方式依序完成 SOLT（含必要 Cal Kit）、單線 TRL、NIST/TUG multiline TRL、SOL、LRL。工程交付需成熟文獻求解器、可取得的真實原始量測、獨立數值參考逐頻驗證、明確適用條件與無效點拒絕、可操作的 SnP 輸入輸出及對應版本核心與端到端測試通過；僅交付經驗證範圍。正式計量資格仍需獨立實體 DUT、溯源及不確定度，維持原 G09 / formal-calibration-qualification，證據不足即判失敗；缺失不再阻塞已驗證工程範圍交付及下一功能開發。不降低精度 gate，不宣稱計量精度，禁止合成數據替代實測。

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

### 分工

射頻工程（校正、萃取、分析）負責數值與物理語意；圖表與資料表負責科學繪圖；方塊圖負責圖元與連線，只保存增益、雜訊、OIP3、頻率等數字，串接計算由 `rf-tools/budget` 執行，缺數字時點名該元件，不猜值。各部分共用同一份資料模型與數值核心，不重複建立。

### 使用原則

- 使用者匯入資料、選方法、填必要參數，就能直接看到數值與曲線，不要求資格證據、雜湊或儀器型號。
- 有定義但條件不佳的結果要標明限制；無解、奇異、非有限值必須逐頻遮罩，不捏造、不跨無效區間連線。
- 校正件萃取只有候選解時，不說成唯一的物理真值。
- 不做 VNA 控制、儀器欄位回填或韌體對應；SnP 與 CSV 輸出保留。

## 2. 全系統不可破壞的契約

- INV-01 原始檔：匯入時建立獨立的原始位元組快照與 SHA-256。重新命名只改顯示資訊。裁切、平滑、校正、轉換均建立衍生結果；不得覆寫原檔或假裝生成資料為量測原件。
- INV-02 工程數值：以 Hz、Ω、線性複數 RI、IEEE 754 Float64 為內部基礎；dB、GHz、度為具有明確單位的投影。公式、波定義、Sij 方向、參考阻抗與有效範圍必須可追溯。
- INV-03 缺值與奇異點：不把缺值、除零、開路、溢位、無定義相位補成正常數字。以明確狀態與遮罩表達；曲線不得跨無效區間連線，匯出須可辨認無效值。
- INV-04 來源身分：內容雜湊識別原始位元組；解析鍵同時包含格式、必要解析選項與解析器版本。檔名和別名不作工程數據的主鍵。相同位元組的不同解析解釋須明示或拒絕，不可默默混用。
- INV-05 資料流：圖表只顯示數值或操作檢視，不能成為 RF 運算的權威資料來源。顯示降採樣、縮放、半徑、樣式、座標切換不得改變原始樣本、計算結果或完整資料匯出。
- INV-06 交易：匯入、開啟、替換、計算與遷移先產生候選工作區，完整驗證後一次提交；失敗時保留前次有效快照，並釋放候選資源。儲存是否成功必須有獨立且真實的狀態。
- INV-07 可重現：衍生資料必須記錄父資料 ID、演算法 ID/版本、參數、對齊方法、單位及有效點策略。重開舊專案不得默默重新定義舊演算法；需要升級時提供明確遷移與提示。
- INV-08 相容與安全：舊專案不支援的資料或屬性必須提示或拒絕，不可悄悄捨棄；未知格式、惡意檔案、超限輸入、公式注入、HTML/SVG 注入須有控制。雜湊是損壞偵測，不代表來源簽章或真實性。

## 3. 架構

單一 TypeScript 核心，沒有執行期相依套件，建置成一個 HTML 檔。

```text
apps/web/            介面：main.ts 起點、project.ts 資料與存檔、各頁面
  cal chart data rf diagram   校正、圖表、資料表、分析、方塊圖
  browser            下載、背景讀檔、本機檔案
packages/
  format rf-visio    序列化工具；方塊圖資料（不依賴其他部分）
  model              來源、網路、圖表、樣式的資料型別
  rf-core            複數、矩陣、二埠與多埠數值
  parsers            Touchstone、表格、XLSX
  analysis           網路分析、時域、曲線運算
  calibration        SOL、SOLT、TRL、多線 TRL、多埠、校正件
  rf-tools           元件、濾波器、雜訊、匹配、傳輸線、串接預算
  chart              繪圖與圖檔輸出
  project            專案格式與輸出
  platform           瀏覽器儲存
  app                工作區命令、復原、快取
tools/               在本機用 Python 執行的校正與萃取
tests/               unit 單元、e2e 瀏覽器、reference 公開量測比對、benchmark 效能
baseline/            第 49 版，用來驗證舊檔相容，必須保留
```

`tests/unit/architecture.test.cjs` 檢查以下規則，違反即失敗：

- 每個部分只能使用測試中列出的下層部分；計算不得依賴圖表或介面。
- 檔案之間不得循環引用，不得使用外部套件。
- 只有介面與 `platform` 可以碰瀏覽器功能。

另外，已提交的工程狀態只能經由 `app` 的命令改變；介面只持有尚未送出的輸入、焦點與檢視位置。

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

#### 匯入

- 嚴格解析器先讀；它接受的檔案結果不變，因此舊專案重讀後數值相同。被拒絕的表格才由 `packages/parsers/loose-table.ts` 整理：略過說明列與文字欄、合併單位列、補重複欄名、把第一欄相同的多段數據併成一張表。
- 看起來是數字卻讀不出來的值、欄數不同的列、分不出小數或千分位的逗號、第一欄不同的多段數據，一律拒絕並指出位置，不默默丟掉。
- Y、Z 參數與各埠不同的實數參考阻抗換算成同一阻抗的 S 參數（對照 scikit-rf，差異小於 1e-14）。頻率全部遞減時反轉；重複頻率只有在數據完全相同時合併。
- 做過的整理記在解析結果的 `note`，匯入時顯示。原始檔位元組不變。
- Visio（`rf-visio/vsdx*.ts`）：讀 `.vsdx` 的頁面、母片、樣式表與佈景主題，每頁成為方塊圖的一頁。兩端都黏住的連接線成為接線；找不到可接的外形時畫成線。只讀文字與圖形，不執行公式或巨集；加密、損壞或含外部實體宣告的檔案拒絕。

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
| P03 | XY | 多曲線、雙 Y 軸、線性/log、自動及手動範圍、比例、線型、點符號（形狀、空心、大小、平均取幾個）、標題、工程單位；無效 log 點形成缺口 |
| P04 | Smith | Z/Y/Z+Y 格線、正確正規化、半徑及等比相機、獨立格線樣式、標記資訊；保留基準外觀與實軸定位 |
| P05 | Polar | 等比複數極座標、角度格線、同心圓、半徑、相機、專屬格線模板 |
| P06 | Marker | 實際樣本、最近頻率、min/max、差值、目標、交點、編輯與移除；插值 marker 明示區別並保存真實座標 |
| P07 | 曲線算術 | +/−/×/÷、頻率對齊、缺值與零點策略、量綱與相位規約、鏈式衍生 DAG；dB 與複數運算不得混淆 |
| P08 | 多圖 | 分頁、總覽 1–3 欄、自訂跨度/高度、排列、複製、獨立編輯、專注模式、視窗與觸控 |
| P09 | 互動 | XY 滾輪/平移/框選/重置；RF 等比相機；單圖及多圖所承諾的鍵盤、觸控操作 |
| P10 | 樣式 | 圖例位置/背景/字型/方向/透明度、參考線、註解；共用與圖型專屬樣式、具名可攜模板、持久模板庫 |
| P11 | 匯出 | 完整解析度 CSV、RF marker CSV、SVG、PNG（像素寬高與 DPI）、批次 ZIP、列印；明確完整圖與目前視窗差別 |
| P12 | 相容 | 現行工作區逐功能 roundtrip；使用者確認無舊資料需遷移，V0.49 adapter 逐步清除前須以現行回歸替代必要覆蓋；不支援格式明示拒絕 |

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
| C02 | One-port SOL | Directivity、Reflection Tracking、Source Match 三項；由標準值與實測反射求解，診斷病態、殘差及無效頻點；校正資料另存 |
| C03 | Two-port SOLT | 前向、反向完整 12-term 模型；明確反射、傳輸、源/負載匹配、isolation 規約；量測標準與 DUT 所需矩陣完整性驗證 |
| C04 | 實際 PCB 標準 | 允許非理想 S1P/S2P 標準、不同埠的標準響應、正確已知 thru、參考面與 Z0；不能把非理想 thru 當 ideal 或僅憑 DUT 檔反推出唯一校正模型 |
| C05 | 驗證 | 人工誤差注入、已知 DUT 復原、獨立參考求解、重複量測、不參與求解的驗證件、前後比較與診斷；無效區段可辨認 |
| C06 | 結果輸出 | 校正後 S1P/S2P、各頻點誤差係數、標準設定、失敗狀態及工程報告；儀器係數/校正 kit 匯出僅在型號及格式實測後啟用 |
| C07 | TRL | 單線 TRL，明示 error-box/switch term 規約、Thru/Reflect/Line 定向、反射分支與傳播常數根選擇、參考面、line Z0；近 0/180° 奇異拒絕，20–160° 為設計建議而非精度保證；獨立 DUT 復原與 scikit-rf 交叉驗證 |
| C08 | Multiline TRL | 多線共同特性阻抗、長度與頻率覆蓋、線對選擇、分支連續性、病態與不確定度診斷；line impedance renormalization 必須有明示參考阻抗資訊；獨立驗證後才宣告支援 |
| C09 | Transmission Line Characterization | 已知絕對阻抗參考及線端參考面下，以單線 ABCD 或同截面異長雙線差矩陣萃取複數 Zc、γ、RLGC；未知共同 fixture 時僅允許 similarity-invariant γ，禁止直接輸出絕對 Zc；TRL 使用已知 C/G 或獨立阻抗標準建立絕對尺度；區分 Touchstone reference Z0、physical Zc、PNA offset Z0；需獨立公開資料與合成反例驗收 |
| E01 | De-embedding | 指定 fixture 方向、左右 port mapping、參考平面、波定義與網格；驗證級聯與逆問題、病態或無傳輸區段，不虛構復原值 |
| E02 | 追溯 | DUT raw、fixture raw、校正結果與 de-embedded 結果各自版本化，避免重複校正或重複去嵌入；保留執行順序與警告 |

### Transmission Line Characterization (C09, implementation target)
- Single-line / Two-line: require known common positive real reference impedance, uniform reciprocal line, identical cross section and mode for both lengths, explicit reference plane and length in metres. Convert S to ABCD using existing core. With calibrated line ends, Mdelta=Mlong inv(Mshort), Zc=±sqrt(B/C), gamma=acosh((A+D)/2)/deltaLength with physically justified branch and continuity; reject ambiguous roots, near-zero transmission and half-wave singularities. For unknown but identical launch error boxes, Mdelta is a similarity transform: eigenvalues determine gamma, not absolute Zc. Never infer Zc by imposing symmetry alone.
- TRL impedance anchor: Zc=gamma/(G+jωC), with C in F/m and G in S/m; G=0 only with explicit approximation. Keep unanchored TRL line-normalized impedance separate from absolute ohms. Do not silently substitute 50 Ω. RLGC from gamma*Zc and gamma/Zc; report residual, branch, conditioning, invalid mask and provenance. Complex-reference renormalization requires separately validated wave convention.
- PNA offset model: extracted dispersive Zc is not automatically the scalar Offset Z0; fit the existing instrument model over a declared band and report model mismatch, independent verify standard and acceptance. No direct instrument write.
- Tests: independent NumPy/scikit-rf ABCD/RLGC oracle, 50/75 Ω reference, non-50 Ω lossy line, multiple lengths, phase wraps, half-wave and unknown-launch similarity counterexample; public measured line pairs with pinned hashes and metadata; independent DUT, no relaxation of thresholds. References: [NIST transmission line characterization](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=3071), [scikit-rf multiline TRL](https://scikit-rf.readthedocs.io/en/latest/examples/metrology/Multiline%20TRL.html), [2023 SOLT/TRL impedance extraction](https://doi.org/10.3390/mi14010215), [Keysight TRL/LRM](https://helpfiles.keysight.com/csg/N1930xB/VNACalAndMeas/TRL_and_LRM_Calibration.htm). These references are design evidence, not completed validation.

### 直通板分成兩半

- 依 IEEE 370-2020 的 2x-thru、不含阻抗修正（NZC）：S21 脈衝最高的時間是切點；切點之前的反射屬於近端治具，其餘由訊號流圖解出，平方根的正負號逐點延續。參考 Ellison 等（2020），DOI 10.1002/mop.32098。
- 兩側在切點阻抗下求解，再換回檔案的參考阻抗。四埠時差模與共模各分一次，模態互換不處理；埠 1、2 朝左，1 接 3、2 接 4。
- 頻率不是從一格開始等距時，直通板以三次樣條重新取樣來求治具；待測件一律不補點。
- 切出來的一半如果會放大訊號（任一埠送出的功率超過送入的 1.1 倍），那個頻率視為無效，不輸出。這多半發生在頻率上限的最後幾點。
- 直通板在最高頻不到 3 個波長時照算並提醒。直通板與待測板的治具差異沒有修正。
- 數值與 scikit-rf 在合成治具與一片公開治具板上一致（1e-10 以內），不是 IEEE 370 認證。

### 誤差範圍

- 輸入是使用者填的量測重複性（每次讀值的均方根，dB）。每個用到的量測 S 參數各移動一點、整個校正重解，變化量以獨立誤差合成，圖上畫 95% 範圍。
- 標準件定義、接頭與線材漂移、治具差異不在內，所以是下限，畫面與匯出檔都要寫明。

### 切換項檢查

治具不變時，直通與每一條線的 S12/S21 必須相同（`packages/calibration/switch-check.ts`）。沒有放切換項、放反、或已經處理過又再處理，都會使這個比值散開，因此線類校正以資料判斷並在結果說明；放反時可以按一下對調重算。門檻取自兩組公開 PCB 原始量測：正確 0.0001–0.0034，缺少 0.006–0.025，放反 0.009–0.034。沒有提示不代表切換項一定正確。

一埠契約採明示誤差方向，例如 `Γm = ED + ER*Γ/(1−ES*Γ)`；求逆為 `Γ=(Γm−ED)/(ER+ES*(Γm−ED))`。三項求解、至少三個適當且獨立的標準、過定約束解、頻率有效範圍及容差都須測試。雙埠採完整已定義模型（例如 TwelveTerm），不可混用不同係數慣例。獨立對照可使用固定版本 scikit-rf 和人工複數 fixture；不表示其所有算法與誤差模型彼此可互換。實際 PCB 標準要使用其真實模型及校正平面，不能僅以理想件的三點驗證替代 VNA 量測驗收。

## 8. 介面與平台

- 工作區至少佔畫面 85%，常用尺寸 1280×720 到 1920×1080 都要成立，由瀏覽器測試檢查。
- 一頁一件事：桌面、校正板、圖表、資料表、分析、方塊圖。左右兩側可收合，選項在用到時才出現。
- 選好就生效，設定完直接輸出，不再跳一次確認；刪除與覆蓋例外。
- 錯誤要說明發生什麼事、可以怎麼做。警告不只靠顏色辨識。單位緊鄰數字。
- 重畫不得丟掉使用者正在輸入的文字。
- 圖表外觀隨專案保存，不受介面樣式影響。使用者輸入的文字可以自己換字型。
- 示意圖以 PCB 量測為準；參考面畫在校正完成後的正確位置。
- 所有量測資料只在本機處理。最終產品不用安裝，檔案存在本機。
- 支援 Chrome 與 Edge；Firefox、WebKit、手機實機與 Windows 桌面版尚未驗收。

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
| G05 | Compatibility | 現行格式 roundtrip 與功能/資料不退化；舊格式遷移非發布必要條件，保留中的相容程式仍須安全驗收 |
| G06 | Browser/Desktop | 真實 origin/安裝執行、下載/重新開啟、跨重載、UI 互動、Firefox/WebKit/Chromium 及宣告支援平台 |
| G07 | Security | 不可信檔案、ZIP/XML 解壓與異常 token、XSS/SVG、CSV 注入、路徑權限、依賴與資源耗盡測試 |
| G08 | Performance | 固定機器與資料集下記錄解析、繪圖、匯出、操作延遲、p95、峰值記憶體；基準及上限壓力、長時間及取消/失敗 |
| G09 | RF bench | 實際 VNA/ADS 或獨立等效工程資料；量測校正驗證件、誤差診斷；按模組適用條件驗收 |
| G10 | Release | 所宣告支援範圍 G01–G09 適用項全數通過；無未結案 P0 資料或正確性風險；可回復與離線安裝交付 |

數值測試不採全域通用容差。初始建議：非病態的合成複數基本算術可先採 `abs(error) ≤ 1e-12 + 1e-9*abs(expected)`，矩陣、校正、相位、實測資料另依條件數、解析精度與量測不確定度定義。無效點、單位/方向、位元組、schema、雜湊與 ID 屬離散性質，須精確比對。效能目標先固定基準機器、1k/100k/1M 點代表資料、1/2/16 埠及單/多圖；不得將某個百萬點 SVG 測試擴大聲稱所有 16 埠百萬點可支援，超限應可預期拒絕。每輪執行所有已登錄效能案例；同 runner 獨立建置前版與現版，保留相同 fixture、版本、設定、原始樣本、median、p95、峰值 RSS、輸出 bytes、digest 與差值。初始診斷警戒 median > max(2ms,20%)、p95 > max(5ms,35%)、RSS > max(16MiB,20%)；需重測排除 runner 噪音，再訂各功能預算及可信重大退化的發布閘門。7 個樣本的 nearest-rank p95 為最大值，非可靠尾端分布估計；不得宣稱產品 SLO 已達成。

### 9.3 測試入口

`npm test` 為乾淨 TS 編譯、建置與 `node --test tests/unit/*.test.cjs`。`npm run test:e2e` 在瀏覽器裡操作 `release/RF_Studio.html`，分為 `pages`（各頁面）與 `files`（匯入、存檔、舊專案相容）兩組；支援 `--list`、`--group`、`--jobs`，FAIL 或 BLOCKED 皆回傳非零。

舊專案相容以 `tests/fixtures/projects/`（由 Alpha 0.30 實際產生）與 V0.49 工作區檔驗證，要求圖表、標記與數值不變。存檔測試使用真實 origin 與瀏覽器的寫入介面，涵蓋寫入失敗、無法確認的寫入、兩個視窗互相覆蓋、損壞副本與資料庫升級。

公開量測資料與獨立程式的比對在 `tests/reference/` 與 `tests/e2e/public_*.py`，同樣操作正式產品。Firefox、WebKit 與跨平台執行仍待驗收。

## 10. 現況

| 模組 | 已完成 | 尚缺 |
|---|---|---|
| F01 圖表與資料表 | 1–16 埠與數值表格匯入；直角座標、史密斯圖、極座標、雙軸；標記、參考線、註記、局部放大、多圖合成；公式欄、遮罩、色圖與分布圖；PNG、SVG、PDF | 真實大檔與跨瀏覽器驗收 |
| F02 網路分析 | S、Z、Y、ABCD，穩定度與增益全頻段、穩定圓、時域、參考阻抗（可為複數）、量測到的源與負載阻抗、差模與共模、兩檔比較 | 各埠不同的複數參考阻抗 |
| F03 校正 | SOL、2 埠與 4 埠 SOLT、單線與多線 TRL、線長設計、校正件參數萃取（整組或單件）與重測檢查、由重複性推算的誤差範圍 | 獨立實體 DUT、溯源，以及標準件定義的不確定度；計量資格未通過 |
| F04 去嵌入 | 已知治具；直通板分成左右兩半，左右可以不一樣（IEEE 370 NZC，2 埠與 4 埠）或完全一樣；串接 | IEEE 370 的阻抗修正（ZC）只在本機 Python 工具 |
| F05 工具 | 曲線運算、擬合、規格判定、濾波器、元件、雜訊、匹配、傳輸線、串接預算；結果可送到圖表 | |
| F06 方塊圖 | 124 種元件（含 GaN、MMIC、CMOS），自動接線與跳線、依訊號排整齊、換元件不斷線、陣列、圖層、多頁、Visio 匯入、我的元件（可存成檔案）、PNG、SVG、PDF，隨專案保存 | 不含電路模擬 |
| F07 專案 | `.rfproject` 存檔、瀏覽器備份、復原、兩個視窗互相覆蓋的防護 | 瀏覽器空間用盡與當機的完整故障測試 |
| F08 平台 | 單一 HTML 檔；`main` 通過檢查後自動部署到私人網站 | Windows 桌面版 |

專案格式目前是第 6 版，較舊的程式無法開啟。

### 10.1 現行數值與繪圖契約

- 新匯入預設 engineering V2；保留中的 V1 只能明示使用，不能默默改寫既有 descriptor。使用者確認無舊資料需遷移，V0.49 相容不再為發布必要條件；逐步清理而不犧牲現行測試、來源完整性與 roundtrip。舊基準 HTML 仍被建置讀取 logo 及驗證雜湊。
- 原始 bytes、索引、順序、有效遮罩、同版同設定 CSV/SVG/binary 重複匯出須 byte-exact。跨工具 Float64 結果採可解釋的獨立數值門檻。曲線 SVG 四位小數；保留端到端 0.0051 SVG units，另以實際全精度 CSV 獨立投影驗收 0.00005+1e-10 SVG units。這不是 RF 誤差標準。近常數 engineering V2 自動線性 Y 非零跨度下限 1e-8×max(1,|lo|,|hi|)，群延遲使用獨立秒量綱顯示政策；均不修改原始值。
- 舊 Alpha 0.30 SVG/PNG 不要求 byte-exact，明示精度變更；現行重開/重匯出須精確一致。現有合成 3200/3201/10001/40001/100000/1000000 點核心測試驗證峰值、凹口、缺值、順序與降採樣；不等於百萬點瀏覽器支援。公開 fixture >3200 點降採樣、雙 Y/log、穩定圓、完整真實大資料與跨瀏覽器驗收仍須擴增。
- Web SOL 恰三組已知及實測標準，同正實 Z0、實測與 DUT 完全相同嚴格遞增頻率、1–50000 點；明示 exact-subset 時已知標準可使用原始較密網格，逐點精確對應、不插值；本機成熟求解器可接受多組已知反射標準；rcond/殘差與近奇異拒絕，任何失敗保留 index/frequency/diagnostic，不補值。校正後 S1P 任何無效點拒絕；數值比較 CSV 缺值留空及 correction_valid 0/1，完整文字診斷由診斷 CSV 保存。常數 Open C、Short L、被動 R+jX、matched offset 單程 delay/loss 非完整商用 kit；不參與求解的 DUT/verify standard 必須獨立驗證。資料快取以原始 SHA 作來源識別，不偽造衍生資料 hash。暫態 SOL 係數只保留一組，以六個唯讀標準來源物件身分及已知網格政策比對；更換標準角色、移除或替換任一標準快照即清除；DUT、無關來源匯入、別名及匯出格式變更可重用。每次工作區 refresh 以六個選取物件身分校驗，即使 ID/標籤不變。此改善及 exact-subset 已於 #250 回歸。首次求解仍同步核心，無持久 session 或跨重開復用。

- 十二項 SOLT 初始核心：forward=port 1 驅動、reverse=port 2 驅動；每向 directivity/source match/reflection tracking/load match/transmission tracking/isolation，isolation 必須明示（可為零），共同正實 Z0 power-wave 矩陣。已知非理想 Thru 由 SOL 還原 loaded reflection，再求雙向 load match 與 transmission tracking；要求已知完整 S 矩陣及相同參考面、雙向非零傳輸，不假定互易或無損。理想 flush Thru 明確限定 S11=S22=0、S21=S12=1；兩埠 SOL 已先求解，不適用任意 PCB Thru。近奇異、追蹤過小及重新嵌入殘差拒絕；64 點 75Ω 合成三路交叉驗證通過，非實測。參考 [TwelveTerm 定義與公式](https://scikit-rf-official.readthedocs.io/en/v2.0.0/_modules/skrf/calibration/calibration.html)。

## 11. 文件與檔案

- README 是入口，本文件是唯一規格，`EVIDENCE.md` 收實測與文獻紀錄。不另外維護逐輪流水帳或過時待辦。
- 做完的計畫從文件移除，歷史查 Git。
- 改到公式、單位、前置條件、容量或失敗行為時，同時更新對應段落與測試。

## 12. 外部工程參考

- [IBIS Open Forum — Specifications](https://www.ibis.org/specs/)：Touchstone 版本與正式規格入口；目前程式的部分 2.0 支援不能等同完整 2.x 支援。
- [scikit-rf — Calibration](https://scikit-rf.readthedocs.io/en/latest/skrf/calibration/index.html)、[OnePort](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.OnePort.html)、[TwelveTerm](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.TwelveTerm.html)：校正模型與獨立參考驗證入口。
- [MDN — Using IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)、[Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)：交易、儲存配額、來源及資料回復限制。
