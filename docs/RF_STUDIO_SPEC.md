# RF Studio R2 — 統一產品與工程規格

**文件狀態：現行工程規格 1.92（工程交付與正式計量資格分離）**  
**基準：** `swz0103/RFstudio` / `main`  
**本次現況審查基準：** `db03ee68991a94fd32b28672fea617729b39b732`  
**基準版本：** `0.50.0-alpha.30`  
**審查日期：** 2026-12-13

本文件以需求、架構契約及驗收條件為中心，不逐版累積歷史。它將替代分散的品質紀錄、功能差異矩陣與待辦文件，成為 RF Studio 唯一的產品工程規格。Git 負責保存修改歷史；測試程式與可重現的執行結果負責提供證據。本文內的「必須」表示目標要求，不表示目前已實作或通過驗收。基準狀態在第 10 節集中描述。

## 實測資格強制規則

自行生成的理想、Error Box 反向嵌入、合成 NumPy/scikit-rf、EM 模擬資料僅作單元回歸、數值邊界或效能測試，不能作為演算法實測正確性或發佈精度證據。已校正參考特性、相同硬體重複量測、衍生組合、參考答案輔助相位分支均須獨立標記。正式校正資格必須依原始實測、不同物理 DUT、獨立特性與溯源及不確定度取得；頻率/參考平面/阻抗/校正模型明確，失敗及缺失不得隱藏。CI regression 與正式校正資格分離：`calibration-qualification.json` 記錄逐模組實測證據雜湊，formal-calibration-qualification job fail-closed；開發版 preview 仍由既有 core/browser gate 控制，不得標示正式校正合格。目前沒有完整物理資格，禁止以合成案例總數宣稱精度。

### 工程交付契約（使用者確認 2026-12-13）
工程可用與正式計量資格分別判定。各校正方式依序完成 SOLT（含必要 Cal Kit）、單線 TRL、NIST/TUG multiline TRL、SOL、LRL。工程交付需成熟文獻求解器、可取得的真實原始量測、獨立數值參考逐頻驗證、明確適用條件與無效點拒絕、可操作的 SnP 輸入輸出及對應版本核心與端到端測試通過；僅交付經驗證範圍。正式計量資格仍需獨立實體 DUT、溯源及不確定度，維持原 G09 / formal-calibration-qualification fail-closed；缺失不再阻塞已驗證工程範圍交付及下一功能開發。不降低精度 gate，不宣稱計量精度，禁止合成數據替代實測。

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

### 三條產品主線（2026-12-16）

A = RF Engineering 射頻工程分析與運算（不是僅 Calibration）；B = RF Visio 工程向量繪圖；C = Data Plot 科學繪圖與資料分析（Origin/OriginPro 對標）。共用資料模型、RF Core、Workspace、解析器及平台。校正為 A 的現階段優先子模組，不代表 A 的全部產品範圍。

A 子模組目標：A01 Calibration（SOL/SOLT/TRL/LRL/mTRL/mLRL/多埠）；A02 Cal Kit（標準件、自動萃取、VNA 參數）；A03 Network Analysis（S/Z/Y/ABCD/T、阻抗、相位、群延遲）；A04 De-embedding（fixture、2xThru、IEEE370、參考面）；A05 Network Operations（級聯、埠交換、重新正規化、混合模式）；A06 Stability Analysis（K/Delta/mu、穩定圓）；A07 Gain & Matching（MAG/MSG/GT、增益圓、阻抗匹配）；A08 Transmission Line（Zc、gamma、電氣長度、衰減）；A09 RF Tools（功率、dB、VSWR、失配損耗、耦合度等）；A10 RF Verification（量測比較、誤差、被動性、互易性、因果性）；A11 RF System Analysis（級聯 Gain/NF/IP3/P1dB，須明示模型假設，不含電路模擬）。上述是規劃，非既有功能驗收聲明；原 F01–F08 與既有驗收契約保留。

A 負責 RF 數值與物理語意，C 負責科學繪圖、工作表與通用資料分析，B 負責工程圖幾何、圖元與連線，方塊圖元件可帶增益、雜訊、OIP3 與頻率；B 只保存這些數字，串接計算由 A 的 `rf-tools/budget` 執行，缺數字時點名該元件，不猜值。跨主線透過共用資料契約及衍生結果傳遞；不得重複建立運算核心。A 先完成目前 SOLT/TRL/Cal Kit 的工程可用範圍，正式計量資格仍獨立，不降低驗收門檻。

### 三主線加速落地路線圖（2026-12-16）

以下為研發目標時間窗，不是保證完工日期；以相同資料、精度門檻、固定基準、實際 CI 與可操作流程驗收。工程限定交付與正式計量資格分離。不以日期、提交數或排程完成狀態代替驗收。

| 時間窗（自本日） | A RF Engineering | B RF Visio | C Data Plot |
|---|---|---|---|
| 24–72 小時 | Cal Kit 求解策略對固定實測 baseline 比較；SOLT 已驗證範圍 Web/SnP 完整流程 | 基準靠齊、指定間距、即時智慧吸附與 undo/redo | Plot Details 圖面/曲線/軸直接編輯、保存重開 |
| 3–7 天 | TRL/mTRL 相位條件與特徵阻抗、成熟求解器工程流程 | 動態連線避障、手動轉折點保護 | Worksheet X/Y 角色、單位及衍生公式 |
| 1–2 週 | RF Network Analysis、已知 fixture 及 IEEE370 待驗證切片 | 多節點向量路徑、控制點與符號編輯 | 多圖層、聯動座標、多 Y 軸、inset |
| 2–4 週 | RF Tools、增益/匹配、傳輸線；LRL/mLRL 未通過項持續攻克 | 自訂元件庫、頁面尺寸比例與格式刷 | 擬合、統計、峰值、FFT、模板 |
| 核心穩定後 | 三線共用資料、跨模組流程、統一 UI、效能與桌面封裝 | 同左 | 同左 |

每輪先查 HEAD 和失敗 CI，再選單一具體功能切片；在同一輪內優先合併相關核心/UI/測試為原子提交（不強推、衝突重讀）。一次能完整完成的功能不要拆成多輪純報告或欄位修補。已有未驗收切片先完成驗證，不在等待 CI 時空轉；可選不衝突的後續核心實作。交付至少提供 SHA、實際入口/操作、測試結果、已驗證範圍、尚未驗證限制；CI 未完成不算已驗收。自動排程無實際 commit 或可交付 patch 時明確記未達標，不能以舊 commit 充數。三線各自每小時執行一次，保持錯峰；排程時長及產出不能由指令保證。

A 使用真實公開實測、固定基準與獨立 DUT；合成只用於單元及數值邊界。Cal Kit 26/60 的成熟模型基準及 0.01 門檻保留；36/60 為研發挑戰目標，不得藉改測試集、縮帶、放寬門檻達成。若模型不可辨識，保留 data-based 限定流程與係數模型拒絕，繼續其他已可驗收功能，不無限阻塞整條主線。B/C 每項核心操作需可操作、undo/redo（適用時）、保存重開與瀏覽器回歸，效能以固定 fixture 實測。共用模組不得破壞其他主線。

### A 主線簡化產品契約（2026-12-16，優先於前述衝突的使用流程要求）

A 是工程計算工具，不是計量認證系統。使用者匯入 SnP/資料、選擇成熟標準演算法、提供必要參數、直接查看數值及曲線；可比較不同方法。預設介面簡潔，必要假設、單位、頻帶及警告清楚可見，進階診斷收合或留內部測試。不要求使用者提供資格證據、雜湊、儀器型號或實體驗證件才能查看有定義的計算結果。對於有限且有數學定義但條件不佳、殘差過大或參數不唯一的結果，明確標示限制，由使用者判斷；無解、奇異、非有限值、無效輸入或不支援的模型不得捏造結果，逐頻遮罩，不跨無效區間繪圖。演算法的硬性適用條件不可假裝成立。

Cal Kit：選擇標準件類型後顯示 Offset Delay/Loss/Z0、C/L 係數或 R/X、單位、擬合曲線與誤差；可比較成熟模型或 data-based 結果，不為通過率反覆創造複雜模型。若僅有候選解，不標成唯一物理真值。不再開發 VNA 專用參數檔、儀器欄位回填、真機控制、firmware mapping 或儀器資格工作流程；既有相容程式逐步移出預設 UI，保留必要讀取與回歸，避免破壞資料。一般 SnP/CSV 工程資料輸出仍保留。

內部持續以文獻、成熟函式庫、公開真實量測及獨立參考驗證；正式計量資格報告與內部 CI 門檻維持獨立且不降低，不得把可查看的未驗收候選當正式合格結果。優先直接可操作 Web 計算，減少中間工作檔；如成熟引擎暫需本機運算，明示限制，不假裝瀏覽器已可直接求解。停止以額外診斷欄位、VNA 檔案或資格流程當核心交付，將資源投入 A 的其他 RF Engineering 功能。

### Cal Kit 互動式參數調整（2026-12-16）

自動萃取僅提供初始候選參數。使用者可透過數值輸入、步進或滑桿調整 Offset Delay/Loss/Z0、Open C0–C3、Short L0–L3、Load R/X、Thru 對應參數，依所選模型顯示適用欄位與單位。每次變更立即以同一成熟標準件正向模型在原始頻率網格重新計算 S 參數、複數殘差、最大/RMS 誤差；不重新執行最佳化。原始量測、初始萃取曲線與手動調整曲線可疊圖，支援 magnitude、phase、Smith 及適用 Sij。初始萃取參數不可變，支援單項與全部恢復、手動結果比較、必要警告。正向模型須與萃取器一致；參考阻抗與 offset Z0 不混用。數學無效值遮罩並提示，不修改原始資料，不要求 VNA 專用輸出。以可操作 Web 介面、已表徵公開 SnP 的正向模型對照及互動延遲驗收；此為 A 的 P0 核心交付，不新增複雜選模或資格流程。數值示意不得作實測精度證據。

### 下一階段功能收斂與移除清單（2026-12-16）

此清單優先於舊規格的衝突產品需求。下一階段直接移除使用者不需要的功能，而非只收合或新增另一層介面。A：先移除 VNA 輸入值驗證面板（kitEntryJob 等）、儀器型號/韌體及讀回驗證表單、VNA 專用指派及 entry-table 檔案輸出、PNA 專用重複表格、重複殘差摘要與 offset search 診斷匯出入口。保留一般數值表、模型參數單位、SnP/CSV、原始曲線、初始與手動模型、必要誤差和警告。先建立直接計算替代路徑再移除仍必需的本機工作檔；不得刪除唯一可用求解入口。逐項查引用，刪除確定無使用者或內部驗證依賴的 handler、UI、專用程式及相應過時測試；仍被內部驗證或歷史資料讀取使用的程式留於內部，不在產品介面暴露。不要移除成熟演算法、無效數值保護、物理適用條件、內部正式資格與有效回歸測試。P0 交付為 Cal Kit 即時參數調整與簡單數值結果，之後 SOLT/TRL 與其他 RF 工程功能；停止增加實驗性選模和 VNA 專用功能。

B：純向量繪圖，不加入 Gain/NF/頻率/阻抗等 RF 求解屬性；保留既有實用頁面、文件、圖元和匯出功能，停止非核心文件管理擴張，優先吸附、動態連線及向量路徑。C：對標 Origin 科學繪圖、工作表及分析；RF 物理演算法由 A 提供，C 不重複實作，保留 Smith/Polar/SnP 與既有圖表功能，合併重複樣式入口但不任意刪除有效功能。三線共用資料及平台，原始資料不變。移除項與替代操作須有對應版本 build/browser 驗證，不因清理而破壞現有專案或資料。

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
  format/              無上層依賴的共用序列化格式工具
  project/             封裝、schema、資料版本與遷移
  app/                 工作區命令、交易、快取、協調、用例
  platform/            檔案、儲存、雜湊、worker 的契約與實作
  ui/                  共用工作區、設計系統與操作元件（規劃）
  tools/               已驗證的工程計算（規劃）
  circuit/             電路圖資料模型與編輯（規劃）
tests/                 unit 單元、reference 對照公開資料、benchmark 效能、e2e 瀏覽器、fixtures 工程資料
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

### C 主線獨立開發契約（2026-12-16）

Data Plot 獨立為 C 主線，對標 Origin/OriginPro 科學繪圖與資料分析工作流程，保留 RF Studio 的 SnP、Smith、Polar、RF 投影能力，不複製專有介面或檔案格式。A RF Engineering、B RF Visio、C Data Plot 分別負責核心功能交付，共用 RF core、資料模型、Workspace 與平台；不得建立互相競爭的資料所有權或重複數值核心。

官方參考：[Origin Graphing](https://docs.originlab.com/tutorials/graphing/)、[Customizing Graphs](https://docs.originlab.com/user-guide/customizing-graphs/)、[Graph Templates](https://docs.originlab.com/origin-help/graph-template-basics/)。

C 主線優先順序：
1. Worksheet / X-Y 欄位角色、單位、欄位公式與可追溯衍生資料；原始 bytes 不可變。
2. Plot Details：Page → Layer → Curve → Axis 分層屬性、線型/點符號、字體、圖例、格線、參考線、尺寸、樣式；直接選取與精確編輯。
3. 多圖層、聯動座標、多 Y 軸、局部放大 inset、疊圖與圖面排列；既有 XY/Smith/Polar 行為不可退化。
4. 科學分析：線性/非線性擬合、插值、統計、平滑、峰值、FFT；每種運算保留參數、單位、有效範圍與獨立參考測試，不覆寫原始量測。
5. 可重用模板、批量繪圖、向量出版品質匯出、實際大資料與跨瀏覽器效能驗收。

以上是目標而非已完成聲明。每輪完成一個核心功能切片（資料模型/運算、UI、測試及保存重開），而非只增加報告、診斷或匯出選項。維持 80% 核心、15% 驗證、5% 必要維護的優先方向，非工時統計。不得降低原有精度、資料完整性、校正與 Visio 回歸門檻。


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
| G05 | Compatibility | 現行格式 roundtrip 與功能/資料不退化；舊格式遷移非發布必要條件，保留中的相容程式仍須安全驗收 |
| G06 | Browser/Desktop | 真實 origin/安裝執行、下載/重新開啟、跨重載、UI 互動、Firefox/WebKit/Chromium 及宣告支援平台 |
| G07 | Security | 不可信檔案、ZIP/XML 解壓與異常 token、XSS/SVG、CSV 注入、路徑權限、依賴與資源耗盡測試 |
| G08 | Performance | 固定機器與資料集下記錄解析、繪圖、匯出、操作延遲、p95、峰值記憶體；基準及上限壓力、長時間及取消/失敗 |
| G09 | RF bench | 實際 VNA/ADS 或獨立等效工程資料；量測校正驗證件、誤差診斷；按模組適用條件驗收 |
| G10 | Release | 所宣告支援範圍 G01–G09 適用項全數通過；無未結案 P0 資料或正確性風險；可回復與離線安裝交付 |

數值測試不採全域通用容差。初始建議：非病態的合成複數基本算術可先採 `abs(error) ≤ 1e-12 + 1e-9*abs(expected)`，矩陣、校正、相位、實測資料另依條件數、解析精度與量測不確定度定義。無效點、單位/方向、位元組、schema、雜湊與 ID 屬離散性質，須精確比對。效能目標先固定基準機器、1k/100k/1M 點代表資料、1/2/16 埠及單/多圖；不得將某個百萬點 SVG 測試擴大聲稱所有 16 埠百萬點可支援，超限應可預期拒絕。每輪執行所有已登錄效能案例；同 runner 獨立建置前版與現版，保留相同 fixture、版本、設定、原始樣本、median、p95、峰值 RSS、輸出 bytes、digest 與差值。初始診斷警戒 median > max(2ms,20%)、p95 > max(5ms,35%)、RSS > max(16MiB,20%)；需重測排除 runner 噪音，再訂各功能預算及可信重大退化的發布閘門。7 個樣本的 nearest-rank p95 為最大值，非可靠尾端分布估計；不得宣稱產品 SLO 已達成。

### 9.3 現有測試入口的必要修正

`npm test` 為乾淨 TS 編譯及 `node --test tests/unit/*.test.cjs`。S0 已將 `npm run test:e2e` 統一為 30 組已選定回歸腳本（26 legacy + 2 native + 2 storage），支援分組及 `--list`，不因單一失敗忽略後續結果；選定範圍內 FAIL 或 BLOCKED 皆回傳非零。固定 `RF_BASELINE_HTML` 指向 `008b10d173a5c4f822aac70b0db510dc347c0fa2` 的乾淨 worktree 建置；runner 驗證 checkout commit、tracked 修改與檔案位置，不等同證明被忽略的 HTML 是最新建置，仍須重建。README 說明 `RF_PLAYWRIGHT`、`RF_CHROMIUM`、分組與平台限制。release HTML 在 Git 只見 `.gitkeep`，須先建置。CI 已固定 Node 22.16.0、Playwright 1.57.0、Pillow 12.0.0、openpyxl 3.1.5、NumPy 2.3.5、scikit-rf 2.0.0 並重建基準；完整 transitive lock、Firefox/WebKit 及跨平台 Python 腳本仍待驗收。

使用 `set_content` 或測試 hash bridge 的結果只算對應互動測試，不算真實 origin 或原生 SHA-256/持久化驗收。現有 `storage.py` 覆蓋 localhost 原檔保存、reload、讀回及下載相等，不等於完整快照交易、配額與崩潰復原。

## 10. 現行實作、驗收證據與缺口

**已驗收工程基準（限定 SOLT 範圍）：** `1143a781c4d3b9551cdd4ce6b8aeae83109e2217`，[CI #228](https://github.com/swz0103/RFstudio/actions/runs/49115423828) core/browser/web-package 成功；正式計量資格未通過，deploy-preview 未通過。實測範圍：獨立 S1P 反射標準件與已表徵 Thru、明示零 isolation 假設、50 Ω 實阻抗、exact subset；382 頻點，100 組原始 Thru 重複量測合計 38200 頻點，獨立波模型最大複數 S 差異 1.2339969803820105e-15、係數差異 7.108895957933346e-16；同實體 Thru 重複量測最大差異 0.004798498611806932，不是獨立 DUT 精度。Web manifest → 本機成熟引擎 → SnP 通過，來源 hash 拒絕、驗證失敗禁止 SnP，RI/CSV 回歸通過。使用該 CI 的 local calibration / web / public SOLT artifacts（需私有 repo 權限）。本基準不涵蓋實測 isolation、獨立完整雙埠 DUT、其他阻抗與所有校正件組合；不得宣稱正式計量合格。較新 HEAD 的冗餘標準件與新增診斷仍需自己的回歸證據，不能沿用舊版 PASS。後續工程基準見下表；新功能只接受其自身 CI 證據。

| 校正工程交付基準 | 已驗收範圍 | 限制 |
|---|---|---|
| 單線 TRL [#235](https://github.com/swz0103/RFstudio/actions/runs/49117982487) `9c0c5a8e1c9847bf0fba033621612d06bca069bd` | 26 點 MPI 實測、獨立成熟函式庫數值一致；全頻候選相位及選帶驗證 | 未獨立表徵絕對 Line Zc，不能宣稱完整物理精度 |
| NIST/TUG mTRL [#244](https://github.com/swz0103/RFstudio/actions/runs/49122632492) `d90b1025884377b0fe728c3da0a0bec6283e62c3` | MPI 各750點函式庫一致；NIST C0 TEM、50Ω、520點實體衰減器 S21 皆在公開參考區間，最大偏差 0.007507 dB；Web、本機求解及驗證失敗拒絕 | 其他複數 S 與 Zc 僅數值一致；無完整計量資格 |
| SOL [#250](https://github.com/swz0103/RFstudio/actions/runs/49123870961) `e8337fe6cb7b15e0461a176f29d142fd36ba4c35` | 382點原始量測、81點獨立表徵 Mismatch 精確交集最大複數 S11 偏差 0.0030067877892844606；20點選帶；Web 直接精確子集與本機求解；缺參考頻點拒絕完整驗證輸出 | 其餘頻點僅數值一致，不等於完整物理驗收 |
| LRL [#255](https://github.com/swz0103/RFstudio/actions/runs/49125611469) `574c888ce4d89ee378f7dab79b149f7590d6bc87` | 26點 MPI held-out line 與成熟函式庫一致；NIST 3–10 GHz 71點 C0/相位 gate/匯出流程、最小相位裕度 28.8723°、函式庫差 0 | **物理精度未達 NIST 公開參考區間：0/71，最大偏差 0.0410152 dB。** 僅可交付限定軟體流程，不能宣稱校正物理精度通過；配對排查中 |
| Cal Kit [#260](https://github.com/swz0103/RFstudio/actions/runs/49126074184) `f5a9e7bb46032e1cb80a8013b113b7120b1d6da3` | TRF 預設不變；56組固定/聯合/去嵌入初始化聯合各25/27/28通過；14組低頻 Minimax 10通過，對照11通過；Web 工作檔與報告匯入回歸通過 | Minimax 不提升通過率，僅實驗選項；不能以擬合殘差推論參數唯一性。保留 Data-based 優先，固定參數須獨立物理依據，禁止放寬 0.01 測試門檻或使用 DUT 選模型 |

上述固定版本皆已確認 core/browser/web-package 成功；formal-calibration-qualification 未通過、deploy-preview 未通過，不改變 G09。下一工程優先：LRL 實體偏差根因、Cal Kit 參數耦合與實際 DUT 校正影響；不以新功能數量或函式庫一致性掩蓋物理限制。


本節只保存仍有效的契約、最近可確認的證據及未完成事項，不保存每輪流水帳。實作存在不等於產品驗收；最新狀態必須查對應 HEAD 的 CI。舊版 10.1–10.28 的完整開發紀錄、決策、失敗及歷史證據由 [整理前的固定版本](https://github.com/swz0103/RFstudio/blob/db03ee68991a94fd32b28672fea617729b39b732/docs/RF_STUDIO_SPEC.md#10-基準狀態與待解決問題截至指定-commit) 保存。

| 模組 | 現行源碼能力 | 未完成或未完整驗收 |
|---|---|---|
| F01 Data Plot | 1–16 埠及數值表格匯入、XY/Smith/Polar、雙軸、樣式、marker、曲線運算、多圖、CSV/SVG/PNG/ZIP | 明示量綱、鏈式衍生、完整圖例/模板、列印、真實大檔與跨瀏覽器；任意主值/展相交點暫拒絕，RF/表格混用須拒絕 |
| F02 RF Analysis | 工程 V2、展相/群延遲、S/Z/Y/ABCD、K/Δ/μ/μ′、matched GT/MAG/MSG 掃頻及持久 XY、單頻 Source/Load Smith 穩定區 | 任意終端掃頻 UI、全頻穩定判決、持久多頻穩定圓疊圖與獨立公開座標驗證；小訊號結果非大訊號穩定保證 |
| F03 Calibration | SOL、Full Two-port SOLT（公開 4400 點 test-only composite、非一般完整雙向實測）、PCB Pairing / Termination、C0–C3/L0–L3/Load R/X、Offset Delay/Loss/Z0 bounded search、PNA Entry Table、可攜 JSON restore；CI 49018004873 通過 | Offset 可辨識性與模型失配、持久 session/RFS integration、超定求解、一般雙向非理想實測、Full Four-port Calibration、TRL、Multiline TRL、實機驗證 |
| F04 De-embedding | 全頻 Web Cascade、Known-fixture De-embedding、S1P/S2P/S4P Verification、SnP/CSV/JSON、10k 點實測 operands 與 derived composite 獨立驗證 | 自動 2xThru/IEEE370、參考面追溯與持久化、效能 |
| F05 RF Tools | 基礎 RF 數學函式及分析投影 | 獨立完整工程工具介面及功能驗收 |
| F06 Circuit Drawing | 已實作 | 124 種元件（含 GaN、MMIC、CMOS）、自動接線與跳線、多頁、PNG/SVG/PDF、隨專案保存（專案格式 6，較舊版本無法開啟）；不含電路模擬 |
| F07 Workspace | 來源所有權、交易、Undo/Redo、JSON/binary 專案、IndexedDB v3 手動 checkpoint/CAS/上一版復原 | 配額/blocked/崩潰完整故障注入、跨平台、衍生來源追溯、舊 adapter 清理、整體記憶體預算 |
| F08 Platform | 原生 TS 單檔 HTML、localhost 開發預覽、私人 Cloudflare Pages CI | Windows Desktop、Firefox/WebKit、實機、正式安裝與發布驗收 |

### 10.1 現行數值與繪圖契約

- 新匯入預設 engineering V2；保留中的 V1 只能明示使用，不能默默改寫既有 descriptor。使用者確認無舊資料需遷移，V0.49 相容不再為發布必要條件；逐步清理而不犧牲現行測試、來源完整性與 roundtrip。舊基準 HTML 仍被建置讀取 logo 及驗證雜湊。
- 原始 bytes、索引、順序、有效遮罩、同版同設定 CSV/SVG/binary 重複匯出須 byte-exact。跨工具 Float64 結果採可解釋的獨立數值門檻。曲線 SVG 四位小數；保留端到端 0.0051 SVG units，另以實際全精度 CSV 獨立投影驗收 0.00005+1e-10 SVG units。這不是 RF 誤差標準。近常數 engineering V2 自動線性 Y 非零跨度下限 1e-8×max(1,|lo|,|hi|)，群延遲使用獨立秒量綱顯示政策；均不修改原始值。
- 舊 Alpha 0.30 SVG/PNG 不要求 byte-exact，明示精度變更；現行重開/重匯出須精確一致。現有合成 3200/3201/10001/40001/100000/1000000 點核心測試驗證峰值、凹口、缺值、順序與降採樣；不等於百萬點瀏覽器支援。公開 fixture >3200 點降採樣、雙 Y/log、穩定圓、完整真實大資料與跨瀏覽器驗收仍須擴增。
- Web SOL 恰三組已知及實測標準，同正實 Z0、實測與 DUT 完全相同嚴格遞增頻率、1–50000 點；明示 exact-subset 時已知標準可使用原始較密網格，逐點精確對應、不插值；本機成熟求解器可接受多組已知反射標準；rcond/殘差與近奇異拒絕，任何失敗保留 index/frequency/diagnostic，不補值。校正後 S1P 任何無效點拒絕；數值比較 CSV 缺值留空及 correction_valid 0/1，完整文字診斷由診斷 CSV 保存。常數 Open C、Short L、被動 R+jX、matched offset 單程 delay/loss 非完整商用 kit；不參與求解的 DUT/verify standard 必須獨立驗證。資料快取以原始 SHA 作來源識別，不偽造衍生資料 hash。暫態 SOL 係數只保留一組，以六個唯讀標準來源物件身分及已知網格政策比對；更換標準角色、移除或替換任一標準快照即清除；DUT、無關來源匯入、別名及匯出格式變更可重用。每次工作區 refresh 以六個選取物件身分校驗，即使 ID/標籤不變。此改善及 exact-subset 已於 #250 回歸。首次求解仍同步核心，無持久 session 或跨重開復用。

- 十二項 SOLT 初始核心：forward=port 1 驅動、reverse=port 2 驅動；每向 directivity/source match/reflection tracking/load match/transmission tracking/isolation，isolation 必須明示（可為零），共同正實 Z0 power-wave 矩陣。已知非理想 Thru 由 SOL 還原 loaded reflection，再求雙向 load match 與 transmission tracking；要求已知完整 S 矩陣及相同參考面、雙向非零傳輸，不假定互易或無損。理想 flush Thru 明確限定 S11=S22=0、S21=S12=1；兩埠 SOL 已先求解，不適用任意 PCB Thru。近奇異、追蹤過小及重新嵌入殘差拒絕；64 點 75Ω 合成三路交叉驗證通過，非實測。參考 [TwelveTerm 定義與公式](https://scikit-rf-official.readthedocs.io/en/v2.0.0/_modules/skrf/calibration/calibration.html)。

### 10.2 可重現驗收入口與證據

校正多來源驗收：每種模型至少採兩個不同來源的技術定義、獨立算法及第三方工具交叉比對；理想、非理想、合成真值、實測獨立 DUT 分開記錄。不能把同一函式的多個 wrapper 或相同資料多次執行視為獨立來源。既有 scikit-rf 2.0.0 保留；新增 NumPy SVD Möbius 一埠求解與獨立入射/反射波線性方程 B=SA 十二項 oracle（tests/reference/calibration_wave_reference.py），不呼叫 scikit-rf calibration 或產品核心；公開 SOL 401 點、合成 64 點已知非理想 Thru 及獨立 DUT 分別比對。技術依據：[Copper Mountain 十二項模型](https://www.mwrf.com/technologies/test-measurement/article/21277729/copper-mountain-technologies-what-is-the-12-term-vna-calibration-model)、[libvna E12 模型](https://libvna.readthedocs.io/latest/cal-model.html)、[Anritsu SOLT/SOLR](https://dl.cdn-anritsu.com/en-us/test-measurement/ohs/10450-00040AE/Calibration_and_Measurement/MG_Ch03_Cal_SOLT_SOLR.08.1.html)。文件參考不等於執行第三方工具；libvna 0.2.5 E12/UE14 已接入 CI-only solver（不輸入產品求出的係數，實際以反射標準與 Thru 測量重新求解），401 點公開 SOL 與 64 點合成雙埠理想/已知非理想 Thru 均待本輪 CI；METAS/LibreVNA 實際交叉執行、第二套獨立來源與真實 SOLT 資料驗收持續擴增。CI 49006051345 browser 三路通過：401 點 SOL 與 scikit-rf/NumPy/libvna 最大差 3.875e-15/3.865e-15/2.307e-15；64 點理想/已知非理想 Thru libvna 最大差 8.951e-16。不得將一致性當作 VNA 不確定度。

| 證據 | 確認範圍與限制 |
|---|---|
| [CI 49000756159](https://github.com/swz0103/RFstudio/actions/runs/49000756159) | 266/266 Node、30/30 browser，10 公開資料（2482 頻點、22338 曲線樣本）；舊兩位 SVG 最大誤差 0.005032；部署成功。非現行四位精度結果 |
| [CI 49002757794](https://github.com/swz0103/RFstudio/actions/runs/49002757794) | 四位精度修正 273/273 core；不由 core 推論完整瀏覽器或部署 |
| [CI 49003680307](https://github.com/swz0103/RFstudio/actions/runs/49003680307) | 276/276 core；入口依賴打包：main 97/102 modules、420038 module bytes；worker 5/102、16804 module bytes。這是容量而非速度證據 |
| [CI 49004308556](https://github.com/swz0103/RFstudio/actions/runs/49004308556) | core/browser/web-package 成功、30/30 browser；10 公開繪圖最大獨立座標誤差 1.08589e-4，CSV 投影最大 4.99929e-5 SVG units；SOL 401 點、500–750 GHz，最大與 scikit-rf 複數差 3.87477e-15，nominal deviation 0.497292 並非演算法誤差；部署 gate 未通過 |
| [CI 49004715755](https://github.com/swz0103/RFstudio/actions/runs/49004715755) | 278/278 core；54 核心與 32 工作區效能案例，4 組警戒。50k SOL 一次性 518.31ms、solve 471.65ms、apply 44.90ms；核心非 Web 端到端數據；30/30 browser 與 web-package 通過，部署 gate 失敗 |

公開資料入口：tests/e2e/public_rf_reference.py、public_plot_reference.py、public_one_port_reference.py。固定 scikit-rf upstream bae3832d6b31a3da8bb7320656670517dcc2edc6、每檔 blob SHA/SHA256、NumPy/scikit-rf 版本及數值門檻；實際 Chromium 原始檔匯入、逐點矩陣/投影/校正比較、結果匯出/重開。SOL tier1 8 檔，未參與求解的 Delay Short DUT 與獨立 OnePort，nominal deviation 不是演算法誤差。保留合成已知真值及反例，公開資料不可替代它們。查明授權、不重散布無必要檔案、不可上傳私有量測。

持續補測：S1P–S16P、RI/MA/DB、50/75Ω、不同頻率單位、主動/被動/非互易、Touchstone V1/V2、CSV/TSV/XLSX、非均勻/無效/極端網格；優先查證公開高解析 AWR Ideal_4port_xformer_hi_res.s4p（10036 點）、MSL P1-MSL_Thru_100-P2.s2p、ADS capacitor_q.s2p、resonator_72mm.s2p、IEEE370 s2xthru.s2p/fdf.s2p 的版本與授權。真實 browser 10001/40001/100000 點、完整 CSV、峰值/缺口、匯出/重開、故障注入，不以核心壓力測試代替。

校正文獻與公開資料：NIST [Accuracy of Lumped-element Calibrations for Four-sampler VNAs (1998)](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=20227) 支持三個已知非理想反射標準與標準模型誤差評估；[Developing Models for Type N Coaxial VNA Calibration Kits](https://www.nist.gov/publications/developing-models-type-n-coaxial-vna-calibration-kits-within-nist-microwave-uncertainty) 提供物理模型及不確定度框架；[Multiline TRL Revealed](https://www.nist.gov/publications/multiline-trl-revealed) 與 [An Optimal Multiline TRL Calibration Algorithm](https://www.nist.gov/publications/optimal-multiline-trl-calibration-algorithm) 為 TRL 後續依據。只以實際可取得全文/公式及資料支援算法，不將論文引用視作數值通過。

- Web SOLT 僅支援 Full Two-port，理想或已知 S2P 標準、Isolation 零假設或實測；同一批原始快照產生三種匯出，不覆寫來源，診斷含原始來源 ID 與十二項係數，S2P 無效頻點拒絕，數值 CSV 缺值留空。暫態操作不保存 session；CI 49007275290 通過 286/286 core、30/30 browser 與部署；4,400 點 Web S2P 重新讀取及重複匯出 byte-exact，最大 scikit-rf 差 3.534e-15。
- PCB Calibration Standards：Pair Reflect Standards 將兩個已知 S1P 在相同 grid/Z0 組為 diagonal S2P（S12/S21=0 是 disconnected model 假設，不是 isolation 量測）；Terminated Reflection 依 Γin=Spp+Spq*Sqp*ΓL/(1−Sqq*ΓL)，Port 1/2 明示、被動終端、近奇異拒絕；不做 De-embedding 或從未校正資料推回真值。兩者輸出具來源標記的 SnP，可重匯入作 Known Standard。待本輪 CI。
- SOLT 全頻段核心使用三組雙埠獨立反射標準、已知及實測 Thru、明示 isolation 模式、獨立 DUT，1–50000 點，同網格/Z0；逐點 12 項及校正矩陣、殘差/診斷，不填值。不提供反向推算或量測架構選單。
- 新增 [NanoVNA V2 四埠 splitter 公開原始量測](https://github.com/scikit-rf/scikit-rf/blob/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/metrology/NanoVNA_V2_4port-splitter.ipynb)：固定六個原始 S2P blob hash，Short/Open/Match/Thru 與獨立 DUT 1/2 兩方向，以 upstream 明示理想標準及零 isolation 假設，實際 parser→全頻 SOLT→scikit-rf TwoPortOnePath 與 NumPy 波方程逐點比對，輸出 before/after CSV、校正 S2P 與 JSON artifact。CI 49006618895 browser 已通過 4,400/4,400 點，Sij 17,600 個複數比對，scikit-rf 最大 3.534e-15、獨立波方程 3.474e-15、重新嵌入最大 6.753e-16；非一般四接收器非理想 SOLT 實測。歷史 Web 驗收 CI 49007275290 通過。現行測試僅在 Python fixture preprocessing 由公開資料組出五份完整矩陣（非獨立雙向量測），不保留產品單向模式；新版待 CI。
- [Hatab SRM 公開資料](https://github.com/ZiadHatab/srm-calibration/tree/0141813e80e4376f3129e9cd9efb169f536cc944) 含 40 GHz 同軸原始重複量測、製造商已知反射與 Thru、獨立 mismatch/offset short 及 microstrip TRL 標準；須依原文 switch-term 與參考面規約核對，勿將 SOLR/TRL 資料直接假作傳統十二項 SOLT。下一步獨立來源實測及完整校正 workflow。

VNA Cal Kit Parameter Extraction（C01/C04，優先於 TRL）：目標 Agilent E8362C PNA，2.92 female、原始工作頻帶上限 6 GHz；通用 2-port 與 4-port 規劃。4-port 有 4 個 OSL sets 與 6 個 possible Thru pairs；這是量測規劃，不是完整 multiport error correction。產品僅保留 Full Two-port 與真正 4-port calibration 開發；移除舊單向模式及核心。模型依 [Keysight Standards](https://helpfiles.keysight.com/csg/pxivna/S3_Cals/Calibration_Standards.htm)、[AN 1287-11](https://www.keysight.com/us/en/assets/7018-01375/application-notes/5989-4840.pdf)、[scikit-rf 2.0 coefficient model](https://scikit-rf-official.readthedocs.io/en/v2.0.0/examples/metrology/SOLT%20Calibration%20Standards%20Creation.html)。本輪 Web 選 Known S1P/S2P、確認 Reference Plane、fit range、order 0–3、fixed reflection offset（Delay ps/Loss GΩ/s/Z0 Ω），QR 萃取 C0–C3 或 L0–L3（SI F/Hz^n 或 H/Hz^n）、Load Real/Imag Ω；Thru 使用同一 RLCG forward model、phase-slope alternative seed 與 damped least-squares 局部擬合三參數（最多256擬合點，全頻逐點驗證），保留 complex residual CSV，未達使用者容差禁止參數 JSON。不得宣稱 raw uncalibrated SnP 可唯一萃取；Delay/寄生辨識、局部解、PCB 不符合 skin-effect model、實際 E8362C firmware 顯示倍率、獨立 verification standard、第三方數值與實機驗收仍須確認。現階段不直接寫入 VNA。PNA 表格倍率依 [Keysight 85033D User's Guide Table A-4](https://www.keysight.com/sc/en/assets/9018-40335/user-manuals/9018-40335.pdf#page=48)：C0/C1/C2/C3 分別 ×10^-15/-27/-36/-45；L0/L1/L2/L3 ×10^-12/-24/-33/-42，SI 值與 PNA Entry Value 並列、JSON 同時保留；實際 E8362C firmware UI/機器仍需核對，不宣稱直接匯入。待 CI。新增獨立 scikit-rf DistributedCircuit 121 點各 O/S/L/T 合成驗證與 Hatab/METAS 四份已知同軸標準（50 MHz–6 GHz 試擬合、明示非製造商 offset trial）；重建複數 S 與 residual，公開模型不合格不偽造參數或放寬容差。CI 49009720175 已通過 484 點合成與 244 點公開 METAS fit / independent reconstruction；公開 Max |ΔS| O/S/L/T=0.003447/0.005166/0.004589/0.004541（0.01 trial tolerance）；整體 browser 後段 PCB download 未通過。真實 PCB 與 VNA firmware 驗收待完成。本輪增加 fitted model SnP export，僅接受 fit 合格且限原 fitting grid，供重新匯入比較，不覆寫原檔。新增共享 chart renderer 的 Magnitude、Smith、Complex Residual 即時 Fit Plot（Thru 可選四個 Sij；Smith 用於反射解讀），四份 METAS 已知標準新增實際 Chromium 選檔/fit/plot/JSON/SnP 重新讀取驗收與計時，待本輪 CI。Thru optimizer v1 未通過既定合成殘差門檻，v2 damped least-squares 重新建立效能基準，要求 benchmark 本身 accepted；不可拿錯誤結果的時間當有效基準。PCB Pair Browser Test 下載事件逾時，診斷顯示已產生資料但下載未觀察到；下載 anchor 置於 inert workspace 外，重測待 CI，根因尚未確認。

新增 transient Cal Kit Assignment Workspace：2-port 7 slots、4-port 18 possible slots，分別保留 accepted fit summary 與 source SHA、Entry Value、fit error、頻帶；共同 Reference Z0、Common Band 交集、source 移除清理；JSON 標記 draft/complete assignment，不宣稱完整儀器校正或原生 Cal Kit import。Browser 公開 OSLT fit 後配置 7 slots 與重讀 JSON 驗收待 CI。持久化、獨立 verification、4-port correction 仍待開發。

新增 F04 Web Two-port Network Operations：完整 1–50000 點 Cascade、known-fixture De-embedding（orientation L→R）、distinct-source Verification Standard Comparison（S1P/S2P/S4P，非 multiport calibration）；共用既有 normalized-chain core，exact grid/real Z0，無效點保留 CSV、拒絕 SnP，verification residual 不是物理 SnP、非 uncertainty certificate。新公開 MSL Thru200 與 Stepped140 各10k點（同2018 Anritsu measurement series），另重用 Thru100；scikit-rf 生成 composite 明示為 derived，Browser cascade/deembed/verification 與獨立參考待 CI。CSV serializer 屬 project/connection-export，Analysis 不依賴 format；CI 49014620626 捕捉初版分層錯誤，已移除反向依賴，不放寬 gate。新增六組 benchmark；修正 SOLT 50k 超出 cache budget 時 benchmark 不先多算一次。CI 49013089882 已驗證實測 PCB 80k complex Sij browser exact、termination 1.862e-16，四個 PCB fit max 0.580541/0.320306/0.189221/0.175310 全部拒絕 (0.01)。METAS browser 獨立 cascade near match cancellation 2.298e-14，固定模型重建採 dimensionless S absolute scale 1e-12 + 1e-12|ref|（仍比既有 1e-10 independent gate 嚴格），明示調整，不更動 fit acceptance 或 byte-exact gate。

A 新增 bounded Reflection Offset Search（Delay/Loss 明示範圍，固定 Z0，129 distributed samples coarse/refine、最多4 distinct delay full-grid finalists，按 full-grid max/RMS 選候選，仍用原 fit tolerance，非全域最佳/唯一參數識別）。UI 顯示 finalist residual 與更新候選 offset，未達門檻不允許模型/參數匯出。E reflection fit 重用 offset line（原每點計算兩次，現一次），不改 mathematical output；需 paired benchmark 檢查時間和 RSS。Browser download anchor 下一個 task 移除、URL 10s revoke（原1s），補失敗診斷；不能宣稱已修復。CI 49014801601 core302/302，10k real measured operands cascade error4.743e-16、deembed1.103e-14、reembed2.421e-15、CSV/S2P exact；後段 METAS repeat download timeout 未部署。

F 新增兩份 R&S ZVZ429 manufacturer-characterized verification S1P（Mismatch serial101170、Offset Short serial101183；Git blob pinned 52d0f63/0620702，0–40GHz 各163點，45MHz–6GHz各26點），公開來源 Hatab srm-calibration rev0141813。此為 characterized reference files，非 raw VNA measurement。已讀取全部326點，S11 dB ranges −23.11925..−19.23683 / −0.201883..0，phase slope trial delays 35.2055 / 49.9251 ps（非標準真值）。新增 independent scikit-rf reconstruction、bounded search residual gate、Chromium actual import/search/CSV test；CI 待驗，不宣稱 fit acceptance。

A 新增 PNA Entry Table CSV（draft/complete、slot、SHA-256、common band、fit residual、entry/display/SI，不是儀器原生匯入）；Offset Search 保留 bounded seed 作 full-grid finalist，不因抽樣排名排除 baseline，JSON 參數增加 search evidence。F 新增兩份 2018 Anritsu corrected measured PCB P2 Short/Load 各10k點、1MHz–10GHz，P2 Short 49點 |S|>1；既有 corpus 由5擴至7檔/70k frequency points/100k complex Sij，新增 O/S/L 全三組 pair exact 與 browser roundtrip，待 CI。

A Offset Z0 bounded search: reference Z0 remains SnP metadata; Offset Z0 optional fixed or explicit min/max (default35–75Ω), 5 Z0 coarse samples and local refinement alongside delay/loss, full-grid finalists include seed and best tested boundary candidates; accepted tested Z0 range is NOT uncertainty or uniqueness. Zero-delay non-identifiability test and independent 60Ω transmission-line / 50Ω reference test; R&S offset search reference now includes Z0 bounds. PNA CSV test corrected to match quoted string cells, not serializer output change. CI pending.

A portable Cal Kit Assignment JSON Restore：先匯入原始 SnP，以 SHA-256 找 source，嚴格 slot/field/SI/reference band 驗證，固定係數重新重建全頻殘差（不是重新 optimizer），重新評估原 tolerance，全部有效才取代 matching 2/4-port set；不信任 saved acceptance/metrics、無原檔拒絕、256KiB limit。尚非 RFS project/IndexedDB persistence。F 本輪新增 2017-03-21 CPWG100/CPWG200 兩份 corrected measured two-port data（實際 Port_13；量測儀器未明），各10000點/1MHz–10GHz、50Ω reference，S21 min −3.52828/−5.69662 dB；新增 product fit 0.1–6GHz、independent DistributedCircuit model 與 Chromium CSV 全點驗證，正負結果皆保留，待 CI。

Browser export 追加明示 native anchor fallback，保留 latest Blob link，使用者可直接點擊；前次 URL 延遲10s撤銷（短期可能多 Blob，不是無上限長期 cache）。METAS browser case 各 Standard 獨立 page，每件同頁仍 repeat byte-exact、CSV/SnP exact；最後用實際匯出 slot JSON test-combine、fresh page restore/full 7 assignments/CSV export 驗收。不宣稱既有間歇性多下載根因已證實。

A/B Offset search v2：固定 seed Z0 的完整搜尋保留為候選（同 bounds、完整頻點）；聯合搜尋另增加 sampled minimax refinement，最終以全頻 Max |ΔS| 排名，保證不劣於固定候選（存在有效解時），不宣稱全域唯一解。診斷 JSON 可在 FAIL 時匯出，非儀器參數。E coarse score-only 不建構 rows，完整 finalists 保留全部資料；新契約 benchmark v2 另建基準，不混用舊 digest。F 新增 MSL100/200 2017 corrected measured Port_13 各10k點、1MHz–10GHz、50Ω，擴大 CPWG/ML S 獨立模型與 browser 驗收；CI 待驗。已部署基準 CI 49018004873：306/306 core、30/30 browser、124 perf cases、XY10k / S2P100k admit 重測警戒，Offset Short fixed max0.005970→bounded v1 max0.014631；本輪修正需實測驗收。

### 10.3 效能、交付與下一個工作切片

CI 49011887388：296/296 core；repeat resolve 10k 3.546→0.0669 ms、100k 27.178→0.1295 ms（快取命中，非 DOM/paint），完整 binary pack S2P100k 16.29→10.76、S4P100k 32.72→24.82、S16P10k 65.77→31.99 ms；cold resolveRender 尚無大幅改善。新增單 entry SOLT Result Cache，僅不可變 admitted network snapshots 完全相同且 ≤10k rows 重用三種匯出；不同 DUT/standards/isolation 不重用，來源移除清除，保留完整 row/index/invalid/診斷與 export bytes；大於上限重新計算；不同 DUT coefficient reuse 待開發。新增 paired repeat benchmark 與 4,400 點 historical public browser cache hit 驗收，待 CI。

F Real-data Validation：本輪 pinned `tests/fixtures/public-pcb-msl.json` 記錄 2018-02-19 Anritsu MS46524B、1 MHz–10 GHz、10k 點/檔、IFBW1kHz、0dBm、無 smoothing/averaging 的五個 corrected PCB MSL SnP（非未校正 SOLT raw）。已由 GitHub connector 讀取完整 50k frequency samples / 80k complex Sij；P1 Open 20、P1 Short 91 點 |S11|>1，保留原始值。新增 product CLI SnP roundtrip、cache projection、pair、terminated reflection（scikit-rf connect）、各 OSLT fit（NumPy phase slope trial offsets，scikit-rf forward reconstruction，允許真實模型不合格而禁止假稱 accepted）、Chromium S sweep 全點 exact，輸出 real-pcb-msl-report.json。新 CI 待驗，不宣稱產品已完成此 dataset 驗收。每輪 F 優先新的、可追溯 measured dataset；記錄原始來源/commit/hash/量測條件/資料類型/頻率/ports/Z0/參考面限制/功能/獨立參考/逐點誤差/失敗；合成與 EM 資料分列，不當成實測。舊資料持續 regression，新的來源不得只挑通過者。

本輪效能優化：immutable admitted ParsedView 專用 bounded LRU projection cache（500k points / 128 entries；weak identity，不持有整個 network、不接受 mutable input），style/marker/zoom/overview 重複投影重用全解析度數據，按 kind/mode/param/projection version 分隔，cache hit 不複製點；新增 resolve-repeat 10k/100k 同 runner 前後 benchmark；cold projection 改直接 indexed loop，數值與 index 不變。RFSBIN01 打包由 private owned snapshot 直接 hash + Blob，plain source 在 await 前 copy，不再經 public bytes copy + Blob.arrayBuffer，仍逐檔 SHA-256。原始資料、byte format 與安全契約不變。本機 Node 22.16.0 獨立路徑 benchmark 5/25/60 MiB 中位時間 13.41→7.86、65.23→37.48、232.97→118.30 ms（−41.4/42.5/49.2%，各16樣本、byte-exact）；不是完整 archive/UI。新增 tests/benchmark/benchmark-raw-blob.cjs，CI 另產 raw-blob-comparison.json，使用同 runner 前後 actual built source API；前版無 helper 則重現原 stage。plain source 的 metadata/bytes 在首個 await 前 ownSource，避免外部並行修改。Cal Kit workspace 不在無來源變更時重建表格。新 CI 待驗。Cal Kit 跨 Node/Chromium 的 2.48e-16 差異不能用 byte-equality 當數學判斷；採明示 1e-14+1e-12|ref| 跨引擎固定參數 model 重建誤差，同 browser repeat SnP byte-exact、CSV-to-SnP 數值 exact。CI 49012242665 Thru 不同引擎 optimizer 各自求得的最終 S11/S22 差最大 1.131e-13（near-zero 相對誤差 6.65e-11）；改驗 browser 輸出參數的獨立 scikit-rf forward model，保留 1e-14+1e-12|ref| gate、獨立 fit residual 與同 browser exact，不把不同 optimizer 參數的 cross-engine bit identity 當作物理模型驗證。PCB pairing browser failure 持續調查；獨立 context 保留真實下載與重新讀取，非跳過測試。

效能入口 tests/benchmark/benchmark-regression.cjs、benchmark-workspace.cjs、benchmark-parser.cjs、benchmark-curves.cjs。CI 同 runner 前後獨立建置、逐功能輸出 JSON artifact；core benchmark 不等於 DOM/paint/互動速度，workspace RSS 也不是單功能 heap。新功能新增基準；未測範圍（真實瀏覽器 import/render/PNG/儲存、表格解析、Undo/Redo、穩定圓、去嵌入、桌面、長時間記憶體）持續補齊。相同契約 digest 不符硬失敗；有意規約變更必須獨立驗證及明示。診斷門檻不等於已確認重大效能退化，核心警戒案例自動反向順序重測並保留兩組原始樣本及結果，工作區警戒亦在反向順序重跑同一 harness 並保留兩組結果；重測後修正或阻擋驗收。

固定私人站 https://rfstudio.pages.dev/ 已有歷史部署成功證據；不是每次提交都已上線。僅 core/browser/web-package/deploy-preview 實際成功且仍為 HEAD 才宣告部署；Access 不得關閉，不公開私人程式或使用者資料。UI 美化暫緩。近期主功能：SOL 可重用求解及驗證、SOLT → PCB → TRL；同步繪圖缺口、資料安全、效能與乾淨度，不因單線修正停滯主功能。

### 10.4 C07/C09 現行實作切片與 TRL Cal Kit 設計契約

C09 calibrated-line-ends Single/Two-Line point/sweep、velocity interval unique branch、Zc/γ/RLGC/εeff、Web CSV/9 metrics 已實作；68,120 行波合成及2,412 NumPy RLGC independent cases 通過前版 CI 步驟；公開 MSL/CPWG C09 本身仍未驗收。C07 TRL Propagation（common error boxes / resolved switch terms）、Switch Terms terminate/unterminate、known reflect、identical unknown reflect zero thru 已實作並通過 4d7f5db 單元測試階段；完整 CI/部署未確認。非零 thru 對稱半線參考平面轉移切片與設計器待新 CI。非一般 unequal-launch LRL，非噪聲容忍完整 mTRL。校正結果自然 line reference，不得把未知 Zc 宣告成絕對50Ω；需獨立阻抗 anchor/renormalization。完整 sweep、UI、reference comparison、真實 DUT、coefficient cache 仍待完成。

C10 TRL Cal Kit Designer & Extractor：明示 Thru/Line 實際長度、εeff 或獨立 γ、Reflect approximate phase/type、reference plane、system vs line Z0、Offset Delay ps、Offset Loss GΩ/s、Offset Z0 Ω、valid band。常數 εeff 的設計估算使用第一 20–160° band，合併多線覆蓋與缺口；非實際量測有效頻帶。Offset Loss 須擬合儀器模型而非直接填 S21 dB。只允許已校正端面或獨立 anchor 的 Zc，不能由未知 fixture ratio 取得絕對阻抗。PNA 通用欄位與 TRL 必要物理條件分開，E8362C 韌體欄位待真機確認。輸出可追溯參數表，不直接寫入 VNA；多線設計不等於 multiline solver。所有未通過項不得宣稱完成。

C07 public TRL reference gate: pinned scikit-rf revision bae3832d6b31a3da8bb7320656670517dcc2edc6, 14 public files in trl_data and multiline_trl_data, Git blob + SHA256, switch-term independent comparison, single-line DUT comparison and per-frequency refusal/mismatch report. Branch hints from reference are explicitly oracle-assisted; no blind extraction or physical gamma claim. Ideal-model refusal and mismatch are NOT_VALIDATED, not successful calibration. Diagnostic evidence CI must retain; full real-data qualification remains open. Literature: Engen/Hoer 1979; Marks 1991; [DeGroot/Jargon/Marks 2002](https://www.nist.gov/publications/multiline-trl-revealed); [Hatab et al. 2022](https://doi.org/10.1109/ARFTG52954.2022.9844064); [uncertainty](https://arxiv.org/abs/2206.10209); [reference impedance](https://doi.org/10.1109/OJIM.2023.3315349); [TUG measured datasets](https://github.com/ZiadHatab/uncertainty-multiline-trl-calibration), [verification](https://github.com/ZiadHatab/verification-multiline-trl-calibration). Next: genuinely independent NIST/TUG multiline reference, actual measured noise and uncertainty, physical length metadata, browser import/export. C07 finite thru and sweep unit stages passed; CSV/S2P export unit stage passed at 6edf116, full deployment not confirmed.

C10 Web design estimate: explicit εeff, thru and up to64 line lengths, band gaps, delay/first-band table and provenance CSV; input changes invalidate prior result. Not VNA native import or measured calibration. C07 public evidence CI49064904652: 647 traditional +201+201 multiline single-line attempts, all 1049 refused by determinant gate; switch-term independent max abs 4.003e-16, 2.483e-16, 3.377e-16 respectively. TRL real-data qualification FAIL, not solved by successful diagnostic job. Investigate noisy reciprocal model and independent reference rather than silently relaxing gate. 71b405b shares propagation/eigenbasis/reflect coefficient, unit stage passed; timing/digest pending. 

C07 determinant gate unchanged; typed rejection exposes residual and solve condition; public TRL reports per-frequency values and min/median/p95/max determinant distribution for model investigation. C10 Web adds covered intervals. Network inspector reuses valid stability boundary for row and SVG (2→1 calls per port; actual latency unmeasured). Tree audit at 160b5a4: 296 tracked blobs, one docs specification; no deletion without reference proof.

C07 experimental reciprocal determinant projection (diagnostic propagation only): R/sqrt(det R) preserves eigenvectors, estimates reciprocal eigenvalues under scalar nonreciprocity. Not a general measurement noise model, not a calibrated DUT, not a TUG implementation. Strict solver unchanged; 603 synthetic scalar-chain perturbation cases and public reference projected transmission comparison pending CI. Literature checked [NIST Multical](https://www.nist.gov/publications/multiline-trl-revealed), [TUG weighted eigenproblem](https://github.com/ZiadHatab/multiline-trl-calibration), [uncertainty](https://arxiv.org/abs/2301.09126). E fixed-size matrix product avoids nested map allocation in TRL; existing 10k paired benchmark digest gate retained, measured acceleration pending. No new dependencies.

C07 caller-scoped prepared unknown-reflect coefficient solution: one frequency, unchanged setup, zero thru; no global identity cache, no persistent coefficients or cross-grid reuse. Apply multiple DUT matrices independently, clone returned gamma/reflect values; 201×5 synthetic DUT cases, exact equality with one-shot, mutation isolation. Paired 10k×5 benchmark retains old one-shot fallback and SHA digest gate, actual median/p95/RSS pending. Projection unit stage and NumPy stage passed CI49066421073; public projection result pending. Strict real-data qualification remains FAIL. 

C07 frequency-major batch 1–16 DUTs: strict identical grid/reference, distinct thru/line/DUT sources, prepared finite-thru solution shared per frequency, per-DUT failure isolation, no persistent coefficient allocation across frequencies. Single-DUT API delegates to batch. New batch regression pending CI. Historical actual CI49065756269 TRL 10k median 1765.239→1500.514 ms (-15.00%), p95 1788.743→1519.388 ms (-15.06%), RSS155568→156820 KiB (+0.80%), identical digest; deploy preflight failed. Prepared 1005-case unit stage passed CI49066591323; latest repeat-DUT performance pending. Strict public TRL qualification remains failed.

C07 Web research panel: select five committed sources, explicitly attest resolved switch/isolation and reflect plane, exact grid; 128-point cooperative yield with stale cancellation, natural reference S21 magnitude, diagnostic CSV only, no qualified S2P. C09 stops superseded sweeps at next cooperative yield rather than wasting remaining work. Public CI49066591323: projected propagation accepted 82/647,70/201,58/201; max line complex errors 0.003343,0.007905,0.010601; strict DUT 0/1049. Determinant median 0.005378,0.004768,0.005309. Projection is not qualification. CI49066144342 TRL10k median 1472.667→1482.135 ms (+0.64%), identical digest; do not claim speedup for this pair. Literature: [NIST optimal noisy mTRL](https://www.nist.gov/publications/optimal-multiline-trl-calibration-algorithm), [TUG dataset](https://repository.tugraz.at/records/gvzyw-1ea97), [Anritsu weighted lines](https://dl.cdn-anritsu.com/en-us/test-measurement/ohs/10450-00040AE/Calibration_and_Measurement/MG_Ch07_mTRL.12.2.html). Batch unit stage passed CI49066980453. Browser research panel not yet E2E-qualified; dataset download pending.

E acceptance: prioritize high-impact bottlenecks; target >=30% median reduction per major targeted case and >=50% stretch, p95 and RSS independently report, exact unchanged-contract digest and all numerical gates mandatory. Small improvements not completion; no fabricated target attainment. Bounded complex division [2^-250,2^250] fast Cartesian path with original robust extreme fallback; local Node22.16 microbenchmark 100k operations, 9 paired runs median 96.857→5.617ms, digest exact and 100k wide-range equality; full CI pending. C07 Web measured forward/reverse S1P switch-term selection; no qualified S2P. F TU Graz raw MPI first-tier corpus pinned fb73c1c, 8 files, original example_2.py metadata, held-out 5250um line excluded from NIST reference solve, switch correction comparison, reference-only evidence not RF Studio mTRL qualification. NIST DOI 10.1109/MWSYM.2003.1210494 and TU Graz DOI 10.1109/TIM.2023.3296123 research. CI pending.

C07 strict propagation reuses normalized thru chain and line/thru matrix solve in prepared coefficient basis, preserving existing numerical order and gates. Diagnostic CSV explicitly records measured reference and uncharacterized natural line reference; output plane enum validated at export. New native Chromium TRL research test covers measured switches, singular row, CSV, stale result; registered all inventory 32. E actual CI49066591323 repeat-DUT 10k×5 median 10862.039→4468.445ms (-58.86%), p95 10916.794→4554.063ms (-58.28%), RSS253880→257440KiB (+1.40%), digest equal; overall core cancelled after completed case. Move high-impact benchmarks first, persist partial evidence, extend core timeout 15→30min without skipping coverage; new speedup pending. TUG public CI49067940160 step passed, logs not yet retrievable (404), no claimed reference result until read. Strict measured TRL remains unqualified.

C07 experimental pairwise multi-line propagation: 3–16 ordered line lengths, projected pair estimates, heuristic length/separation/rcond weights, >=2 accepted pairs spanning >=3 lines, report all rejections and weighted spread; correlated pairs, not covariance-optimal NIST or TUG 4×4 solver; no DUT correction. References [NIST Multical](https://www.nist.gov/publications/multiline-trl-revealed), [TUG weighted eigenproblem](https://tugraz.elsevierpure.com/en/publications/improving-the-reliability-of-the-multiline-trl-calibration-algori/), [uncertainty](https://arxiv.org/abs/2301.09126). E prepared LU snapshots normalized matrix and policy, preserves per-RHS residual and condition gates, reused by TRL left/right correction; 1005 exact prepared-vs-single tests and 201×6 pair tests pending. F actual MPI CI49067940160: 5250 switch comparisons max error 3.511e-16, 750 holdout reference points; NOT RF Studio mTRL qualification. Added seven pinned Cascade second-tier files, held-out 5250um, independent velocity bounds and NIST gamma comparison. New data execution pending. No new dependencies.

C07 experimental multiline sweep: distinct source IDs, 3–16 lengths, exact reference and grid, switch correction, 1M pair budget, streamed per-frequency diagnostics. Prepared projected pair evaluator snapshots single-frequency matrices; caches successful chain conversion and LU per short line, preserves original pair order and residual gates. 201×15 exact comparisons and 3 sweep rows added. E paired 1000×28 pair benchmark against parent, no speedup claimed before measurement. F MPI raw first-tier independent 750-point NIST gamma comparison added with physical velocity bounds 1e8–2e8; diagnostic only, held-out DUT reference remains unqualified. NIST MultiCal and TUG weighted eigenproblem reviewed; heuristic estimator is not either full algorithm. CI49068602451 unit stage passed. Cascade and full performance pending. No new dependencies.

C SOLT frequency-major batch 1–16 DUTs: solve standards once/frequency, independent result ownership and invalid rows, exact-grid existing guards; single API delegates. E 10k×5 SOLT paired benchmark; actual CI49067940160 complex fast path deembed 50k 3803.227→1581.476ms (-58.42%), 10k -55.65%, single TRL -48.72%, repeat TRL -51.71%, SOLT 50k -3.52% (not target), unchanged digests; deployment failed. F Cascade CI49068602451 estimated 750/750, gamma median 1.7617/m max61.6879/m; research only. Added tier2 ten pinned files, all ten triplets and two withheld physical standards each, independent scikit-rf and wave SVD. Raw coax SRM corpus identified for next expansion (doi:10.1109/TIM.2024.3350124), not yet executed. No new dependencies. 

F raw coax corpus pinned SRM rev0141813e: 11 zip archives (raw directional S-parameters, mean of actual repeated measurements), 6 characterized standard files; exact common-grid only, no interpolation, separate port driven reflections, two independent SOL verification standards mismatch/offset short; known nonideal thru 12-term solve and held-out repeat of same thru vs independent wave model. Isolation explicitly zero assumption; not independent full two-port DUT or SRM implementation. Per-frequency failures and nominal deviation preserved. Browser/core CI timeout 40 min to accommodate added verification, no test bypass. Data execution pending; paper DOI 10.1109/TIM.2024.3350124. 

C Cal Kit prepared reflection fit: immutable measured-grid snapshot and reorthogonalized polynomial QR basis reused across offset candidates. Full complex model/residual and candidate order retained, returned row values copied to prevent mutation of prepared state; existing API delegates. E uses existing paired kit-offset benchmarks and exact digest, no measured gain claimed yet. F six characterized coax files across 0.1–6,6–18,18–40,0.1–40 GHz, alternate frequency holdouts, orders 0–3 for open/short, independent DistributedCircuit reconstruction; report all model failures, not independent hardware or absolute uncertainty. Latest actual CI49068841151 MPI 750/750 gamma median .841356/m max52.876239/m; Cascade 750/750 median1.761723/m max61.687945/m, research only. Prepared LU CI49068602451 repeat TRL median -15.87%, p95 -37.12%, RSS +11.25%, digest same; not 30% target. Prior SOLT batch unit stage passed CI49069304023; raw coax numeric report pending. No new dependencies.

E full-grid offset finalists use compact residual evaluation; only winner materializes curve, verifies identical max/rms/acceptance; fixed baseline preserved. Added paired 10k cubic short bounded-Z0 benchmark. F actual tier2 CI49069223965: all 8020/8020 solver frequency comparisons accepted across 20 holdouts, Browser job success; model deviation not qualification. Coax CI49069304023 public reference step succeeded, final raw numerical log not yet available. Latest full CI pending. No new dependencies.

F actual CI49069304023 coax 382/382 SOL, 382/382 SOLT same-thru repeat; SOL reference max2.5103e-14, wave SOLT max1.0991e-15, physical deviations thru .002665, mismatch .003301, offset short .017186; zero isolation assumption. E actual CI49069223965 SOLT repeat DUT 10k×5 median 1441.802→509.455ms (-64.67%), p95 -64.92%, RSS -3.85%, same digest, synthetic workload only for timing. New matrix residual streaming eliminates temporary matrix and preserves norm arithmetic, timing pending. NIST CalNet DOI 10.18434/mds2-3404 v1.0.0 14 measured reference S2P, original archive/member SHA-256 recorded, external independent pin pending; not raw calibration. Numerical parser and Z/Y comparison on published original data pending. NIST traceability https://www.nist.gov/publications/establishing-traceability-solt-calibration-kits; NPL calibration comparison https://eprintspublications.npl.co.uk/8840/. Formal qualification is blocked by design pending independent physical evidence, not by synthetic case counts.

C Cal Kit optional local full-grid minimax refinement: preserve original training winner, 6 bounded coordinate passes, <=36 candidate trials and <=1M additional point evaluations, no holdout-based candidate selection. Default unchanged, explicit research checkbox and diagnostic export; physical uniqueness not established. F same six external characterized coax standards, same 60 band/order cases, even/odd actual frequency split, independent reconstruction, baseline vs refined holdout errors and regressions recorded separately; model fit only, not calibration accuracy or independent hardware. Keysight official coefficient and data-based definitions https://helpfiles.keysight.com/csg/m9485a/s3_cals/calibration_standards.htm and accuracy https://helpfiles.keysight.com/csg/e5055a/S3_Cals/Accurate.htm. NIST official metadata confirms 14 real reference S2P https://catalog.data.gov/dataset/test-scattering-parameter-calibration-data-for-on-wafer-measurements-from-10-mhz-to-110-gh ; archive validation pending. CI49070158760 core unit success, complete qualification pending. E refinement bounded but optional extra computation, not a speed improvement. No dependency added. Previous 21/60 fixed model cases accepted, 39 rejected; new comparison pending.

C SOLT separate physical S1P reflect pairs: exact common grid and positive real reference, independent driven port measurements, no generated off-diagonal observations or artificial S2P file. Known characterization may be shared across ports only by explicit selection. Same guarded frequency-major 12-term core and per-DUT isolation. Core API only; Web selection/cache/export provenance integration remains pending. F actual NIST CI49070158760 14 measured reference files, 177800 frequencies, 355600 Z/Y conversions, zero mismatch/refusal, archive SHA256 7bd942ca23ff2910a17414dd291c6a3288473661f35f62e91a753140d4ac11b7 now pinned to first acquisition (not publisher-signed); qualification gate failed as intended. Actual raw coax script now compares separate-S1P sweep against existing independent wave solver for 382 exact-grid real points, pending CI; same-thru repeat not independent DUT. Keysight data-based standard definition https://helpfiles.keysight.com/csg/m9485a/s3_cals/calibration_standards.htm ; NIST CalNet https://www.nist.gov/programs-projects/calnet. E actual CI49069742099 cubic 10k median -3.95%, RSS -12.94%; bounded Z0 50k median -23.61%, p95 -22.80%, RSS -11.89%; offset 10k median +11.54%, P95 +19.78%; all digests equal; not 30% goal. Separate reflect path directly samples S1P without constructing matrices, no timing claim. No new dependencies. Refinement real-data results pending.

F CI49070542293 experimental refinement failed independent reconstruction at 1/121 samples, absolute 1.99471431e-9, relative 2.00466815e-7; no tolerance relaxation or correctness claim. Persist all case-level and per-frequency mismatch evidence before nonzero exit; reference mismatch cannot pass model acceptance. Separate experimental CI step after baseline public corpus so a failed refinement does not prevent other measurement evidence. Holdout comparison uses identical NumPy norm and labels changes within 1e-12 as unchanged solely for improvement counting, not qualification. Refined solver still unqualified, root cause pending.

C Separate S1P SOLT web input: six measured and six characterized S1P selectors, explicit port and short/load/open order, known-only mode (ideal disabled), S2P thru/DUT/isolation, same core; typed source filtering, provenance JSON in diagnostic CSV/S2P, bounded immutable single-result cache segregated by input mode and all source identities. Comparison CSV retains existing schema. F actual CI49071005963 382/382 raw coax separate-S1P sweep, independent wave max1.0990647e-15, same physical thru repeat with zero isolation assumption, not independent DUT. F CI49071050711 refinement 39/60 accepted, 20 model rejected, one reference mismatch max1.9947143e-9; 56 holdout improved, 0 regressed, 4 unchanged. Experimental CI remains failed, no tolerance relaxation. NIST pinned rerun 177800 frequencies zero refusal/mismatch. E same CI SOLT 50k median -1.24%, 10k -1.57%, repeat +.23%, RSS repeat +7.70%, digest exact; not target. UI/cache validation pending. No new dependencies.

F separate S1P browser E2E uses the pinned actual raw coax repeat means and exact common frequency subset, serializes driven channels losslessly (derived representation, not independent new raw data), imports characterized S1P and measured thru/holdout S2P; verifies browser S2P with core already cross-checked against independent wave solver, provenance, duplicate driven source refusal, byte-identical repeated export and cache invalidation. Records actual first/repeat browser latency, no speedup claimed before run. Physical DUT qualification unchanged. CI pending.

C/F CI49072453796 artifact 16658219729 reviewed: Match(f)_101170.s1p, 6–18 GHz, 12.5 GHz lossless 40ps offset (exact half-wave), Zoff=50.3125Ω, load 49.924212934726526−j0.9914370936833473Ω. Independent 70-digit mpmath terminated-line impedance evaluates Γ=−0.000659936579519690829−j0.009928438264866046915; RF Studio absolute error 4.8981e-18 vs scikit-rf 1.9947143e-9. Added independent normalized ABCD voltage/current reconstruction for every actual case, unchanged rtol=1e-8/atol=1e-10. Original scikit mismatch preserved as oracle singularity only if exact lossless half-wave load identity and ABCD both agree; all other mismatches fail. Physical fit error unchanged .011400327 > .01. Browser previous HTML artifact 16658467584 local Chromium set_content reproduced native option.disabled=true while Playwright is_disabled()=false; fix test to assert actual DOM disabled and mode transitions, no full E2E claim. Local file navigation blocked by administrator; actual CI import/export pending. Tighten explicit valid modes in Web readiness and run. E XY downsample replaces per-bucket Set/sort with exact unique monotonic indices, preserves extrema/ties/gaps and object identities; local copied-function Node microbenchmark 11 alternating runs, 100 invocations/run: 10k .304994→.063711ms (-79.11%), 100k 1.059208→.639920ms (-39.59%); synthetic software workload only, whole SVG CI pending. Latest prior CI 334/334 core, 103 performance cases, two warnings XY10k +87.53% median, S sweep10k +89.34% p95. No new dependencies, no physical accuracy gate relaxation.

C Data-based known standard exact-subset: Separate S1P SOLT only, explicit opt-in, original characterized S1P and Thru S2P may have a larger strictly increasing grid (<=200k source points, <=50k DUT), exact frequency equality only; every measured standard/isolation/DUT remains same grid, reference Z0 unchanged, missing frequency refuses, no interpolation or generated measurements. Source index mapping reused per distinct original network, immutable cache segregates grid policy, export original SHA IDs and point counts. F existing public raw coax browser now additionally imports four original characterized files unmodified, exact mode refuses mismatched grid, subset compares byte-level numeric values to previously validated measured common-grid correction, provenance and cache policy tested; new CI pending, not independent DUT. Actual CI49084343662: 335/335 core, Browser/public/refinement/package/deploy success; formal physical qualification failed as intended. Separate browser 382/382 exact core output, first export153.000ms/repeat39.619ms (single observation, not controlled benchmark). Cal Kit 39/60 accepted, 21 model rejected, zero unresolved reference mismatch, one scikit oracle singularity, max ABCD 7.514e-15, 56 holdout improved/0 regressed. E full XY10k median -4.37%, p95 -39.26%, RSS -.95%; 100k median -9.96%, p95 +9.71%, RSS +1.39%, exact digests, below 30% target. No new dependencies, no accuracy threshold change.

C Data-based Cal Kit portable manifest v1 for separate S1P SOLT: seven ordered roles, SHA256 references only, explicit exact/exact-subset and user reference-plane note, positive common real Z0, fully valid original observations and exact grid intersection. No source bytes, error terms or measurements embedded. Save requires original selected characterized sources; restore resolves all seven, recalculates metadata and validates every selector before atomic update; leaves measurement/DUT/isolation selections unchanged and invalidates cache. Reference-plane note is user attestation not verified physical plane. Export provenance includes note; no native vendor format or RFS persistence yet. F actual CI49085327966 336/336 core, browser/public/refinement/package/deploy success, formal qualification blocked; original four METAS-characterized files directly calibrated 382/382 raw coax repeat points, exact subset difference zero, original SHA IDs retained, exact policy refused mismatched grids and cache policy invalidated. New browser manifest save/tamper rejection/restore and real output equality tests pending. E same CI SOLT 10k median -.35%, 50k -.66%, repeated -1.19%, XY10k +57.74% median (+1.69ms) despite unchanged renderer, XY100k +3.65%, all shown digests identical; do not dismiss variability, no new large improvement claimed. No new dependencies or relaxed physical gate.

A/C Multiline experimental common eigenspace core: pair-consensus gamma, normalized chain ratios relative to shortest line, complex least squares traceless J, common eigenbasis, two identical measured reflects resolve scale/sign, explicit signed reflect offset and finite-thru output plane, natural line reference only. Retain all line/ratio residuals and refusal diagnostics. This is not covariance-weighted NIST MultiCal or TUG Takagi, no accuracy or uncertainty qualification; no Web integration yet. Existing strict TRL unchanged. F NIST DOI 10.18434/mds2-2970 reference script integrated in public CI; original pinned external line/reflect/switch/attenuator observations, no holdout used for fit, inactive-port switch ordering fixed, natural line reference comparison against NISTMultilineTRL, per-frequency S/gamma/dB residuals/refusals. Published 50-ohm systematic interval stays separate; no product renormalization or physical acceptance claimed. Literature NIST Multiline TRL Revealed https://www.nist.gov/publications/multiline-trl-revealed and Hatab et al DOI 10.1109/ARFTG52954.2022.9844064. Actual CI49087126618 core 337/337, browser and preview deploy pass, formal qualification blocked; portable kit 436 common points, 382/382 restored raw calibration, zero difference, manifest byte exact, tamper refused. E XY 10k median -17.10%, p95 +43.68%, RSS +3.11%; 100k -21.83%, p95 -8.88%, RSS -2.53%, identical digests, no new renderer change and no causal speed claim. New research product results pending CI.

F joint multiline research additionally executes pinned TU Graz MPI raw first-tier and Cascade second-tier corpora with five actual calibration lines, independent held-out 5250um line, absolute lengths 200/450/900/1800/3500um, upstream signed reflect offset -100um MPI / 0 Cascade, original switch convention, natural line reference comparison to independently solved NISTMultilineTRL. Historical relative-length reference reports remain unchanged; new reports separately store physical plane convention and all per-frequency residuals/refusals. Explicit zero isolation assumption recorded for NIST/MPI/Cascade, not verified isolation; new core accumulation commits only complete line contributions. No result or accuracy claim before actual CI. No dependencies added.

F qualification ledger now hashes and lists the three actual joint research reports independently, records absent/zero-estimate reports and refusal counts, preserves UNQUALIFIED status; no physical gate change or fabricated pass. Experimental DUT solver exists but is not formal NIST/TUG calibration or validated physical accuracy. 

A/B/C optional all-pair trace research: use actual branch-resolved pair ratios, reciprocal-projected measured traces, bounded complex Gauss-Newton (8 iterations, backtracking; passive alpha, independent velocity bounds and beta shift <= pi/(4 span)), all-pair joint traceless matrix fit. Shortest-anchor remains default and is run independently; no DUT/reference error used to select or tune candidates. Reuse chains and LU by shorter index; preserve pair refusal and trace objective diagnostics; no covariance/accuracy claim. F actual CI49089833464 337/337 core, browser and preview deploy pass, formal qualification blocked. 2020/2020 research DUT estimates, no refusal, natural line reference comparison: NIST max/median complex S .00992680/.00253462, max/median S21 delta .00403830/.00100256 dB; MPI .04057753/.00866011, .03108237/.00135947 dB; Cascade .02983985/.01175540, .03978938/.00446492 dB. Gamma max errors .07781383/52.87624/61.68795 per m respectively. New alternative runs same 3 independent measured holdouts separately, no qualification threshold relaxation. E latest XY100k initial +32.35% median, retry +.37%, not reproduced, equal digest; 10k +42.05% median, p95 -42.56%. New all-pair method has additional work, not claimed acceleration. No new dependencies.

E joint research now reuses the already computed raw chain ratios and condition estimates from propagation, including pairs whose branch was refused after a successful raw solve; retained only for current frequency and copied before exposure. Existing non-retaining propagation remains default. Same math, no tolerance change; added 1k×8-line shortest/all-pair benchmark with full diagnostic/result digest against parent, plus software cache isolation regression only. Actual measured holdouts remain the only calibration evidence. Full timing, measured outputs and CI pending. No new dependencies.

## 演算法文獻與實測證據契約

每一演算法須記錄原始論文 DOI／數學方程／程式模組／適用條件與不可識別量／獨立實作／實測來源固定版本與雜湊／未參與求解的 DUT／逐頻誤差及拒絕點。不可用自行生成數據當校正精度證明。新候選不得因理論合理或訓練 residual 降低直接取代舊版；實測退化必須保留，模型不確定度不足仍未取得正式物理資格。

- Engen & Hoer (1979), https://doi.org/10.1109/TMTT.1979.1129778 — TRL error boxes, nominal reflect phase and line-defined reference impedance; strict TRL not arbitrary absolute 50 ohm.
- Marks (1991), https://doi.org/10.1109/22.85388; DeGroot/Jargon/Marks (2002), https://www.nist.gov/publications/multiline-trl-revealed — redundant lines and MultiCal branch/weighting; pair consensus and all-pair trace are RF Studio research approximations, NOT MultiCal.
- Williams/Wang/Arz (2003), https://doi.org/10.1109/MWSYM.2003.1210494 — iterative optimal algorithm under measurement noise; motivation only, not implemented.
- Hatab/Gadringer/Bösch (2022), https://doi.org/10.1109/ARFTG52954.2022.9844064; (2023), https://doi.org/10.1109/TIM.2023.3296123 — single weighted eigenproblem and covariance propagation; pinned BSD author TUG implementation as second independent oracle, not vendored into product. Uncertainty propagation not implemented.
- Speciale (1981), https://doi.org/10.1109/MWSYM.1981.1129979 — projective matrix transform, independently derived wave-domain DUT correction in trl-multiline-research.ts. Tm=L D R; [a1m,b1m]^T=W^-1 L [a1,b1]^T; [b2,a2]^T=R W [b2m,a2m]^T. Form A and B from actual waves under two measured excitations, solve S A=B by transpose solve. No DUT S21 division, original chain default retained; actual measured same-frequency wave/chain comparison and independent reference required before adoption. Exact zero transmission software boundary tests cannot establish physical accuracy.
- Hatab et al. (2023), https://doi.org/10.1109/OJIM.2023.3315349 — stepped impedance consistency validation; independent absolute impedance anchor still required.
- NIST TN 2255 (2023), https://doi.org/10.6028/NIST.TN.2255 and dataset https://doi.org/10.18434/mds2-2970 — traceable physical line models/uncertainty; independent 20 dB attenuator, natural reference comparisons only.

F actual CI49091107248: All-pair trace 2020/2020, but max complex S errors NIST .010630814 vs .009926797, MPI .047557207 vs .040577527, Cascade .045721929 vs .029839851; all three regressed. MPI gamma max 47.98207555 vs 52.87623871, Cascade 54.67335594 vs 61.68794518; lower gamma error is insufficient to adopt candidate. Default remains shortest-anchor. New second reference and wave comparisons pending. Published TUG API reflect offsets referenced to thru midpoint; matched-comparison conversion offset_mid=offset_ends-L0/2, no DUT alignment. Original TU Graz examples specify midpoint -100um MPI / 0 Cascade; current historical absolute-end input -100um/0 differs by 100um in sign hint, retained for like-for-like comparison and to be audited separately before physical qualification. No tolerance relaxation or new package dependencies.

F separate author-plane tests use MPI midpoint -100um -> ends 0, Cascade midpoint 0 -> ends +100um, historical offset comparison retained. Both NIST and published TUG references run on identical calibration lines, DUT excluded. All wave outputs/refusals and reference errors retained before separate fail-closed evidence completeness check; eight reports, no qualification gate relaxation. Default chain diagnostic contract unchanged to preserve benchmark digest. New results pending CI.

E actual CI49091244448 338/338 core, Browser success, formal qualification blocked. Retained-ratio optimization regression: shortest 358.222675→414.448912ms (+15.70% median), P95 399.168422→575.429136ms (+44.16%), RSS +1.99%, retry investigate-repeated; all-pair 422.828065→434.858903ms (+2.85%), P95 -7.24%, RSS +4.58%. Digests exact. Revert retained-ratio product path and its unused helper/test to proven pre-cache implementation while retaining full performance benchmark, measured-data comparisons, wave correction and literature evidence contract. Replace cache isolation test with zero-transmission software boundary regression, never physical accuracy evidence. CI49092012433 benchmark failed because added default diagnostic changed output digest; previous commit restores unchanged default diagnostic shape, not bypassing digest. Revert efficacy pending actual CI. No claimed new acceleration.

### 既有數值核心再審查（全量盤點，逐項重驗未完成）

| 演算法族 | 原始理論或標準 | 已有外部實測證據 | 缺口 |
|---|---|---|---|
| Complex / Matrix LU | Higham, Accuracy and Stability of Numerical Algorithms, 2nd ed., SIAM 2002; DOI 10.1137/1.9780898718027 | NIST CalNet measured Z/Y indirectly exercises LU | extreme conditioning software checks only; no universal error bound |
| S/Z/Y and reflection impedance | Kurokawa 1965 DOI 10.1109/TMTT.1965.1125964; Marks/Williams 1992 DOI 10.6028/jres.097.024 | CalNet 177800 frequencies / 355600 comparisons | measured multiport >2 and non-common/complex reference not qualified |
| ABCD / cascade / deembedding | Marks/Williams 1992 §3.5; connected-wave equations | MSL measured operands, derived composite only | independent assembled fixture+DUT absent; near-zero transmission chain restrictions |
| K, delta, mu, mu-prime, MAG/MSG/GT and stability boundaries | Rollett 1962 DOI 10.1109/TCT.1962.1086854; Edwards/Sinsky 1992 DOI 10.1109/22.179894 | new BFU520 measured deembedded S (5V,9.99mA), 140–220GHz active WinCal measurements pinned | new CI pending; loaded GT is numerical evaluation, not physically measured gain; no out-of-band stability claim |
| Phase / unwrap / group delay | Keysight https://helpfiles.keysight.com/csg/m9485a/tutorials/group_delay6_5.htm and https://helpfiles.keysight.com/csg/C_Series_FieldFox_WebHelp/Chapter_5_NA_(Network_Analyzer)_Mode.htm | new same active device measured phase, NumPy nonuniform derivative | phase aliasing if true adjacent step >180deg, aperture differs from VNA; do not infer absolute delay from undersampled data |
| Uniform line Zc / gamma / RLGC | Marks/Williams 1992 §2–3, uniform line telegrapher model | corrected CPWG/MSL model fits only | direct line characterization has no independent absolute line Zc proof; strict symmetry/reciprocity gate; audit passive RLGC consistency and physical plane |
| SOL / SOLT / switch terms | three-term Mobius and conventional 12-term; Engen/Hoer; Marks 1997 Formulations of the Basic VNA Error Model including Switch Terms | raw coax 382 points, tier2 8020 comparisons, switch 5250 | independent full two-port DUT, isolation and uncertainty missing |
| Cal Kit polynomial / offset / PCB standards | Keysight calibration standard definitions; distributed line model | 60 cases 39 accepted/21 rejected; original characterized exact-grid sources | not independent hardware, model identifiability/uncertainty; native vendor compatibility |
| TRL / mTRL / line design | literature contract above | 2020 research DUT points; all-pair regressed | absolute impedance anchor, published solver and independent physical accuracy |
| Curve arithmetic / interpolation / plotting | linear interpolation, local phase convention, Smith bilinear transform | existing measured plotting regression | visual correctness only, no RF calibration proof; full real-data chart audit pending |
| Full four-port / 2xThru | not implemented complete | none | formal development and independent physical evidence required |

New measured-active analysis test imports pinned original 140–220 GHz WinCal file and S-only unchanged nine-field BFU520 measurements (noise records excluded explicitly, original and derived SHA-256 retained). Independent scikit-rf K, MAG/MSG, ABCD; NumPy determinant, mu/mu-prime, boundary, loaded GT, group delay. Per-frequency mismatches/refusals retained; fail on mismatch or zero accepted metric. No claim of physical loaded gain, stability across unmeasured frequencies or calibration accuracy. CI pending. No new dependencies.

C/D inventory coverage: 56 actual tracked RF-core/analysis/calibration/chart TypeScript modules mapped into 13 evidence families (including numerical and presentation adapters) in tests/fixtures/algorithm-evidence-inventory.json. CI rejects unclassified/deleted/duplicate source modules or absent rationale/status/gap. This is coverage governance, not a claim that every function has been re-derived or physically qualified. External evidence absent is explicitly recorded. Existing CI49092434902 completed public RF and published multiline evidence/wave equivalence steps successfully; latest active analysis and inventory CI pending. No new dependencies.

A Multiline DUT research sweep and Web panel: 3–16 physical lines, exact common grid, explicit isolated reflect S1P, signed offset from physical ends, switch terms and isolation state, shortest-anchor wave correction only, 10k points/1M pair budget, per-frequency refusals and full provenance CSV, natural reference (no S2P). Any input/source change invalidates attestation/result. Existing single-line attestation also invalidates on settings changes. Literature basis and limitations unchanged; prior CI49092434902 published dual oracle/wave equivalence all eight reports passed, formal physical qualification blocked. CI49093161586 inventory passed, public stage failed due to repeat kit automatic download timeout; test explicit current fallback link without stale bytes, new CI pending. No new dependencies.

F MPI author-plane external measured holdout now also exercises actual Web 5-line 750-point import, explicit switch-resolved/isolation and reference conditions, corrected CSV provenance and per-frequency comparison to already dual-oracle-compared wave core, stale attestation/output invalidation. Inputs are derived exact representations of actual switch-resolved observations and reflect diagonals, not new independent raw measurements. New Browser acceptance pending; no S2P with unknown natural reference. Literature NIST Multiline TRL Revealed and Hatab 2022 DOI 10.1109/ARFTG52954.2022.9844064 rechecked; published weighting is single 4x4 eigenproblem, product remains experimental approximation, not equivalent. 

A common-real reference renormalization: Marks/Williams 1992 DOI 10.6028/jres.097.024 section 3 reference impedance transformation, independently derived from V=sqrt(R)(a+b), I=(a-b)/sqrt(R), r=(Rnew-Rold)/(Rnew+Rold), Snew=(S-rI)(I-rS)^-1; solve commuting polynomials, no S->Z singularity or explicit inverse. Complex, unequal port, frequency-dependent natural reference not supported. Multiline Web conditional research S2P export requires user-attested independent constant real natural line reference, evidence text, target positive real Z0 and all valid rows; provenance marks UNQUALIFIED and user attestation not verified, never infer from measured VNA Z0. Changes clear attestation. F actual CI49093760222 public RF passed, MPI Web 750/750 max core difference 6.1103e-15, stale attestation cleared; measured active RF 838 points x7 metrics all accepted (5866 comparisons), no mismatches/refusals. New measured active renormalization comparison 25/50/75/100 ohms to scikit-rf and conditional MPI browser export comparison (explicit numerical assumption only, not physical reference evidence) pending. B Browser compat suite failed project JSON download despite export status; validate fresh fallback link, no stale bytes. Prior deploy not successful; no precision gates relaxed. No new dependencies.

A generic RF Analysis common-real renormalization sweep for imported S1P–S16P with known file reference, target positive real Z0, existing 200k-cell cap, diagnostic CSV and complete valid Touchstone with source SHA and old/new references, no source modification or calibration claim. Uses same literature-derived core as mTRL conditional export. F adds actual 801-point 140–220GHz active measured Web export and reparse against scikit-rf 75ohm reference transform; pending CI. UI input changes validate target, invalid samples retained in CSV and reject Touchstone. No dependencies or physical gate changes.

B CI49094820394 failed strict compile TS7006 in generic renormalization export because generator next value includes any return type. Use explicit SweepSample after done check; no numeric or evidence threshold change. Subsequent public evidence/refinement steps were not executed or lacked NumPy because build failed, not independent numeric failures. Revalidation pending.

A limited 2xThru equal-oriented fixture extraction/deembedding: Higham Functions of Matrices (2008) DOI 10.1137/1.9780898717778.ch6, Cayley-Hamilton H=(T+sqrt(det T) I)/sqrt(tr T+2 sqrt(det T)), sign from anchored measured transmission phase/2 under user-attested delay bound; determinant near +1, explicit symmetry/reciprocity tolerance, singular root refusal, exact grid and self-cascade residual. Same fixture oriented twice, NOT generic mirrored launches or IEEE 370 NZC/ZC. IEEE 370-2020 https://standards.ieee.org/ieee/370/6165/ and Ellison/Smith/Agili 2020 DOI 10.1002/mop.32098 motivate full time-gated separate fixtures, not implemented. Web extract optional measured FDF, per-point diagnostics, fixture/DUT S2P only all valid, source IDs/assumptions, research-only, stale settings invalidated. F pinned actual 2018 corrected PCB 100/200mm lines, 100mm not used in fit; SciPy sqrtm/scikit-rf independent matrix reconstruction plus measured half discrepancy, preserve refusal points. Different connectors/reference physical assembly mean this is not independently measured identical fixture or FDF qualification. Upstream IEEE example se_2xthru/se_fdf explicitly synthetic per notebook; excluded from accuracy evidence. CI pending. No new dependencies.

F actual 100/200mm measured PCB equal-half comparison now includes browser import of original 200mm, per-frequency CSV comparison including refusal status, invalid-point S2P gating, optional valid fixture export/reparse and attestation invalidation. Independent SciPy matrix square root selects determinant sign via calibration matrix only; measured 100mm holdout not used in root choice. Correct Higham chapter DOI to 10.1137/1.9780898717778.ch6. B previous repair CI49095512146 current 338/338 units passed, perf comparison failed only because parent 708ee91 had TS7006 (no valid paired timing), not a measured slowdown. New 2xThru CI49095654674 current build/unit passed, public results pending. No new dependencies.

A/E04 known-fixture four-port numerical core: ports 1,2 left and 3,4 right in matching order; common positive real power-wave reference, exact sample frequencies, explicit orientation. Independently derived block-wave relation [bL;aL]=T[aR;bR]; T22=S21^-1, T21=-T22*S22, T12=S11*T22, T11=S12-S11*T22*S22. Direct forward cascade solves internal feedback (I-L22*R11)X rather than requiring invertible transmission; fixture removal solves L*T=M then D*R=T with complex LU, checks roundtrip and direct re-embedding. Literature: generalized known-fixture multiport de-embedding DOI 10.1002/mmce.23336; independent reference API https://scikit-rf.readthedocs.io/en/latest/api/generated/skrf.network.s2t.html. No automatic port permutation, mixed-mode, extraction from 2xThru, full four-port calibration, UI or Desktop integration. Software boundary tests cover singular transmission/feedback, malformed shapes and nonfinite inputs; NOT physical or accuracy evidence. F candidate real four-port corpus: IEEE P802.3ck public measured traditional/cabled/orthogonal backplane and measured cable contributions https://www.ieee802.org/3/ck/public/tools/; exact archive/member SHA and port ordering not yet verified, no comparison claimed. Independent assembled fixture+DUT and physical holdout still required. CI for new code/tests pending; no new dependencies or relaxed existing gates.

F actual CI49095965207: equal-oriented 100/200mm measured PCB 10000/10000 estimated; max SciPy difference 7.236995966e-14, self cascade 1.243257746e-13, browser-core 5.721958498e-16; measured separate 100mm max difference 1.268240189, median .988712089. This large physical discrepancy is retained and is NOT qualification of the identical fixture model. Core job passed including paired benchmark; public measurement and published multiline checks passed. Browser overall failed on download in fixed Alpha30 baseline, so formal qualification/web-package/deploy skipped. No claim of successful deployment.

A four-port Web connection integration: same source selectors, S2P/S4P exact-grid cascade and known-fixture removal; explicit user confirmation of already reordered 1,2 left/3,4 right, no implicit permutation. 200000 complex-cell cap (12500 S4P points); preserve all 16 complex matrix components, invalid points prohibit Touchstone, diagnostics include transmission condition, export filename reflects ports. Selection/mode changes clear confirmation and stale async result. No physical qualification. Previous CI49097470711 core passed, browser regression failed, deploy skipped. F new pinned TE Connectivity Whisper 27in Megtron6 measured file from savob/statopt-python commit 1cf410350d1c57b4a785bbcade99bc0e51e074a6, blob ee8327b857fae150a91c11d6045de20b6c8d7348, original header explicitly Measured and side A ports 1,3; exact permutation [1,3,2,4] in independent scikit-rf comparison, not implicit product behavior. Original raw bytes/hash, all frequencies and per-frequency refusal/error retained. Repeated measured operand cascade is computed not an independently measured assembled device; not deembedding physical accuracy evidence. New CI pending, no new dependencies. Full independent S4P fixture/DUT and actual browser roundtrip still required.

A four-port port permutation and equal-real-reference mixed mode: explicit new-to-old permutation, polarity L+/L-/R+/R-, U orthonormal, Smm=U Sse U^T, order dL,dR,cL,cR, modal reference [2Z0,2Z0,Z0/2,Z0/2]. Bockelman/Eisenstadt 1995 DOI 10.1109/22.392911. Web explicit confirmation, stale output cancellation, all 16 complex terms CSV with both modal references and original source SHA, separately reordered single-ended S4P with exact grid and refusal gating; no modal S4P as common Z0, no generalized unequal/complex modal impedance. F actual CI49098544487 measured TE 4001/4001 transfer/cascade estimates, max transfer difference 2.696034399e-10, max legacy chain cascade disagreement 2.709346104e-6 (FAILED). New independent full 4x4 internal wave equations and scikit-rf direct connect (not chain product) preserve every legacy disagreement with unchanged rtol=1e-8/atol=1e-10; new scikit-rf se2gmm comparison on the same original measured file. No oracle attribution before successful independent comparison. Core failed old unsupported-S4P assertion, updated software contract to require S4P result and reject mixed port counts while preserving S1P refusal. New CI pending, no physical qualification, no new dependencies. Web roundtrip and independent physical DUT still missing.

A Time-domain foundation: bounded radix-2 complex FFT/IFFT (Cooley/Tukey DOI 10.1090/S0025-5718-1965-0178586-1), Keysight AN 5989-5723, uniform affine grid, exact measured trace and mask, explicit outside-band zero padding to next power of two (3–50000 original samples; 65536 FFT maximum), signed time axis Δt=1/(N Δf), period 1/Δf. Rectangular or symmetric Hann window without amplitude compensation; complex baseband envelope only, NOT lowpass TDR impedance or DC extrapolation. Rectangular frequency window required for non-wrapping raised-cosine/rectangular pass gate, FFT then original measured-bin crop, no division by window or claims of recovering unmeasured spectrum. Web source-bound trace selection, magnitude plot, impulse CSV and gated single-trace frequency CSV with original values/source SHA; no S-parameter replacement/Touchstone, no distance inference. Gate bounds and invalid samples fail closed. F actual external TE measured S4P and corrected PCB S2P data, both reflection/transmission traces, rectangular/Hann, NumPy FFT and SciPy window oracle; deterministic gate fractions fixed before evaluation, no generated measurement accuracy evidence. Actual Chromium import/plot/CSV on measured TE file also compares every row and invalidates prior window outputs. Software boundary tests independent from measured evidence. CI pending, no numerical results or physical TDR/IEEE 370 qualification yet. No new dependencies.

A Lowpass time-domain: common positive real power-wave references, harmonic uniform grid including DC or explicit user-supplied real DC only for exactly one missing bin; no silent extrapolation, no interpolation, input count 3–32768 subject to FFT limit 65536. Hermitian spectrum with Nyquist outside measured band, rectangular or DC-unity raised cosine taper, centered real discrete impulse and trapezoidal cumulative step. File DC imaginary roundoff recorded and projected only within 1e-14*max(1,abs(real DC)); otherwise refuse. Reflection-only apparent Z=Z0*(1+rho)/(1-rho), valid -1<=rho<1, null invalid/overflow or transmission; not local characteristic impedance or loss-aware TDR peeling. Keysight https://helpfiles.keysight.com/csg/e5063a/measurement/time_domain_analysis/transformation_to_time_domain.htm and https://helpfiles.keysight.com/csg/N1930xB/Analyzing/Analyzing_Data_in_the_Time_Domain.html ; scikit-rf step_response. Web impulse/step/apparent impedance chart and CSV including DC provenance/residual, original source SHA, no source modification. F original TE 4001-point DC-inclusive measured backplane, independent NumPy irfft/SciPy cumulative_trapezoid, all reflection/transmission window cases and Chromium reflection export, fixed tolerances; no independent time-domain measurement or IEEE 370 qualification. Other measured PCB without DC remains bandpass only absent explicit independent DC. Software boundary tests not physical evidence. Previous CI49099180645 and CI49099509247 still pending when inspected, no passing claim. No new dependencies.

P0 SOLT/TRL 並行：CI49099509247 真實紀錄，同軸 SRM SOLT 382/382 重複 Thru 數值比較 max 1.099064721e-15，已校正同件 Thru 偏差 max 0.002664684；獨立 full two-port DUT 尚缺；公開單線 TRL strict 647+201+201=1049 點全部拒絕，determinant residual 非零（strict 1e-8 不變）。固定 Alpha30 baseline browser download 仍失敗，不能宣稱發佈。
A SOLT measured isolation 僅取雙端匹配量測 S21/S12，其他反射 mask 不妨礙求解；禁止 DUT/Thru/其他反射標準重用，明示 paired Load-Load 合法例外（Keysight https://helpfiles.keysight.com/csg/m9485a/s3_cals/accurate.htm 與 scikit-rf SOLT example）。新增 Web 獨立 DUT characterized reference S2P 同網格、共同實 Z0、顯式正 tolerance，所有 calibration sources 與 DUT 禁重用；逐頻複數比較、PASS/FAIL/invalid、最大誤差及 SHA CSV，並防止設定改變後舊非同步結果匯出。比較 tolerance 非 uncertainty，source ID distinct 不等於物理獨立性。
A TRL 新增明示 opt-in measured eight-term QR solver（Engen/Hoer 1979 DOI 10.1109/TMTT.1979.1129778；Marks 1997 switch terms；Eul/Schiek 1991 generalized self-calibration）。由 normalized V/I chain ratio 的實測 eigenvalues/eigenvectors 選唯一相位分支、求相同 reflect 的複數根；不強制實測行列式為1、不投影、不改 strict gate。以 M(T3 S+T4)=T1 S+T2 建立七個線性分式誤差參數，複數雙重 reorthogonalized MGS QR + 條件 LU，10 個實際標準方程（Thru/Line 各四，isolated Reflect 兩個反射），無 normal equation 或虛構 reflect cross channels。新 solver 明示 standard-fit residual tolerance（不是精度資格），記錄 determinant residual、fit rcond、7 複數係數、拒絕、負 loss 估值不截斷。既有 strict 仍預設、無自動 fallback。Web 選 solver/tolerance，結果/參考 attestation 失效，finite thru plane 與自然 line Z0 明確。單線 S2P 輸出須獨立常數實自然阻抗使用者證據、顯式 target、全頻 valid；共用 renormalization，標示 UNQUALIFIED，不把 VNA Z0 當 line Zc。F 公開14檔既有實測 QR 比較保留舊 strict 失敗，oracle-assisted branch 單獨標註；另使用 TU Graz MPI 200/3500um calibration lines 與 5250um 獨立物理 holdout、1–6GHz、1e8–2e8 m/s 預先指定 phase bounds，scikit-rf 同 isolated reflect representation 比較；不可用 DUT 調參。新 CI 尚未完成、尚無物理資格；下一輪先讀實際 QR 與 SOLT 驗證結果、修失敗、補真正雙埠 SOLT holdout 與校正 UI。

P0 落地切片：CI49099754223 時域實測與 browser 匯出成功，core 通過，整體 browser 仍固定 Alpha30 download 失敗。檢查 baseline 原始 browser-export.ts 無新版 fallback DOM，compat harness 先讀不存在的 link 而可能未觸發下載；修正為有 DOM 才讀 fallback，原始基準與實際 download/parity 不變。CI49100587850 效能 parent 為中間未完整提交 5722ca3（缺 soltVerificationCsv），不是實測效能退化；明示完整切片前可建置基準4954b93，不跳過同 runner 比較。本輪 atomic tree/commit/ref，避免不完整中間 commit。
A SOLT independent reference 驗證新增 explicit exact-overlap，整個來源網格驗證、逐 DUT 原始點保留 uncompared、compared/valid/passed、全頻 PASS 只在全部原始點合格；無 exact overlap 拒絕，不插值。不同 source 不代表物理獨立，仍須同參考平面/實體 DUT/不確定度。A TRL paired raw S2P reflect 明示一份相同 Reflect 雙埠 source（兩側相同實體反射標準、thru midpoint），以完整 raw switch correction 後取兩 diagonal，不猜測缺失反射；measured isolation matched-port S2P 僅取有效 S21/S12 且來源獨立，在 raw directional coordinates 先減 additive isolation 再 switch untermination；禁止對 already-resolved switch 狀態再次減 isolation。依 Marks 1997 NIST https://www.nist.gov/publications/formlations-basic-vector-network-analyzer-error-model-including-switch-terms 與 scikit-rf EightTerm apply_cal https://scikit-rf-official.readthedocs.io/en/latest/_modules/skrf/calibration/calibration.html ；顯式 zero assumption 或 resolved 仍允許，不宣稱完整 leakage model。A TRL 選定 closed frequency band 必須位於實測範圍內且至少一點，保留原始 index、全頻 source SHA 和 requested band，禁止自動刪除區內 invalid；所有選定點有效且獨立 natural real Z0 attestation 才 S2P。舊版 full grid/export 契約保留。F 原始 TU Graz MPI 4 個 S2P + 固定 switch 量測精確抽取兩 S1P，實際 Chromium 原始檔匯入、paired reflect、1–6GHz 實測點、逐頻 CSV/source SHA/原 index/數值與 core 比對，若全數有效才獨立 scikit-rf 50→75Ω 數學匯出比較（明示測試假設非 line Zc 證據），設定變更禁止舊匯出。新增驗收待 CI，不視為物理資格；下一輪讀 QR 數值與修正 browser baseline、擴增原始完整雙向 SOLT DUT。

P0 本輪落地：CI49100785239 公開真實 TRL strict 0/1049 accepted；measured QR isolated 1035/1049 accepted，722 mismatched、14 refused、313 within 1e-6；三組 max DUT |ΔS| 0.00733483851/0.01097425422/1.77763077919，NOT_VALIDATED。既有 public RF step success 只代表診斷執行成功，不能代表物理或數值精度資格。A 原始 paired reflect 實測改用 12 個 full wave-equation observations（不以零替代 S12/S21），separate S1P 仍 10 個觀測；記錄 reflect cross residual。抽出獨立 fitTrlEightTerm，使用 oracle 已求得 Line/Reflect 的固定理想值做 QR 診斷，分離 self-standard estimation 與 linear error fit；oracle-only 不做產品 fallback，不證明獨立校正。保留三套結果 isolated/paired/fixed ideals 每點拒絕與 mismatch，維持原有 1e-6 判準。
A SOLT paired characterized full two-port data-based kit 明示 exact-subset 同 separate 模式，原始 known 網格完整檢查、不插值、cache key 含策略，所有實測 DUT 網格仍須完全相同。A SOLT/TRL 共用 comparison CSV 核心（packages/project/calibration-verification.ts；不屬求解器），TRL 需明示常數實自然 Z0 與 target、相同物理 plane 證據、reference distinct from all roles，保留原始 index、invalid/uncompared、全頻 vs overlap pass。F 原始 SRM 同軸重複 Thru 和 TU Graz MPI heldout 實測使用 NumPy wave/scikit-rf 生成數學參考（不是新合成量測、不是獨立物理 characterization）驗證實際 browser compare CSV 與拒絕條件，保留完整 1e-6 對比；尚待 CI。公開候選 https://zenodo.org/records/22031558 為 SOLR，不直接用於 SOLT 資格；NPL TQE14 DOI 10.47120/npl.TQE14 已校正結果統計、未確認可用原始 SOLT standards，不能替代 physical holdout。完整 Web deployment/physical SOLT and TRL qualification 仍未通過，不改 main 或放寬 gate。

P0 文獻與演算法契約：SOL 3-term bilinear m=d+tΓ/(1-sΓ)；scikit-rf OnePort independent linear system；SOLT Kruppa/Sodomsky 1971 DOI 10.1109/TMTT.1971.1127466，12-term forward/reverse；NIST Ginley 2017 Establishing Traceability for SOLT Calibration Kits（模型與不確定度可追溯）；TRL/LRL Engen/Hoer 1979 DOI 10.1109/TMTT.1979.1129778、Eul/Schiek 1991 DOI 10.1109/22.76439 generalized self-calibration、Marks 1997 switch terms；Keysight TRL Calibration 建議相對電氣長度 20–160°，90° 附近最佳，並非一個通用物理精度 gate。LRL 非零短線長與長線同截面、相同 propagation/Zc、reflect 平面及 reference plane shift 必須明示，不得將任意 fixture 當 Line。mTRL Marks 1991 DOI 10.1109/22.85388（NIST）、Hatab/Gadringer/Bösch 2022 DOI 10.1109/ARFTG52954.2022.9844064（TUG single weighted 4x4 eigenproblem）；DeGroot/Jargon/Marks 2002 Multiline TRL Revealed（NIST MultiCal 實作細節）；現有 shortest-anchor/all-pair trace 研究近似不能冒稱正式 NIST/TUG。先驗證 SOL/SOLT 既有公式與實測，並行正式 TRL/LRL、mTRL，後續 overdetermined SOL/多 Thru、uncertainty 不替代標準流程。
A 根據使用者授權的歷史 on-wafer MATLAB 解析方法與上述公開理論，新增 prepareClassicalTrl 獨立 wave T ratio / eigenvector / identical reflect / two error boxes；不保存私有路徑、原 MATLAB 或量測檔。以 physical phase bound 選分支，legacy root magnitude order 只記 diagnostic；QR 不替代 classical，無自動 fallback、無 determinant projection；DUT 直接由 corrected incident/outgoing waves 求解，不除以 DUT S21。標準件需有效雙埠 transmission，reflect sign/conditioning/standard residual 有明示限制，仍僅核心實驗路徑，未接 Web。F 公開原始量測同一 oracle-assisted branch 比較新增 classical 分類，原本 isolated/paired/fixed-ideals 保留，1e-6 gate 不變；unit 零傳輸僅軟體契約。CI49101777833/49102056001 paired QR 1035/1049 accepted, 1033 within 1e-6, 2 mismatches, 14 refused，最大誤差 0.00733653456；TU Graz 1–6GHz independent physical phase bounds & heldout 26/26, max ΔS 8.32317735e-15 versus scikit-rf at natural midpoint reference，非 absolute Zc/physical uncertainty。新 classical 結果待 CI。舊版 browser regression 仍失敗，尚無 deployment/正式校正資格。

P0 使用者規則（全面成熟方法）：優先直接採用 scikit-rf 2.0.0 OnePort / SOLT / TRL / NISTMultilineTRL / TUGMultilineTRL（LRL 由 NIST 非零短線雙線校正）；SciPy 1.17.0 least_squares(method='trf',jac='3-point',x_scale='jac')；NumPy 2.3.5。原有 TS 自寫近似/候選搜尋不是成熟函式庫實作，不以研究結果取代正式。新增 tools/requirements-calibration.txt、tools/calibration_engine.py、tools/characterize_cal_kit.py：本機離線 Python backend，不經網路服務、不上傳量測，不安裝至 Web static package。JSON manifest 明示量測角色與已知標準、原始 SHA、同正實 Z0、完全相同實測頻率網格；已知 SOL/SOLT 可 explicit exact-subset；separate S1P SOLT 使用 scikit-rf two_port_reflect documented isolated representation（不把結構零當實測傳輸）；可 redundant standards/thru。TRL/LRL/mTRL 明示 raw switch / isolation state、實體線長或明示等效 midpoint、reflect offset/sign、獨立 er_est、獨立常數實 natural Zc 及 target、reference-plane evidence，不擅自當50Ω。輸出逐頻 RI、error coefficients、valid、library version、warnings、provenance；所有結果 finite 才 S1P/S2P，非物理資格。
Cal Kit 優先獨立已校正 Data-based SnP（Keysight https://helpfiles.keysight.com/csg/e5055a/S3_Cals/Accurate.htm；NIST Ginley 2017 Establishing Traceability for SOLT Calibration Kits）。Keysight 5989-4840 model C0…C3 / L0…L3、complex load、offset delay ps/loss GΩ/s at 1GHz/Zoff，scikit-rf DistributedCircuit + connect，SciPy TRF 全複數 S residual 擬合；反射 offset 必須明示獨立資訊，Thru 必須物理上下界。Even training / odd heldout，不是 independent physical holdout；全部原始頻點檢查，記錄 solver success、Jacobian singular values/rank/rcond、active bound、train/holdout/max/RMS。數值 rank/condition gate 不是量測 uncertainty，不以低殘差推論唯一參數。匯入 kit-fit.json 至 Web 需原始 source SHA、已知標準/plane 確認、exact grid/index、實測 RI 與全模型複數重建一致、重算 max/train/holdout；refused 報告不可升級，metadata 為使用者提供而非簽章；原本 fit/search 僅工程診斷。保留 Data-based Cal Kit 為 preferred，對不符合 model 的 PCB/wafer 標準不強迫套用同軸模型。F pinned measured TU Graz NIST/TUG/LRL、SRM SOL/SOLT repeat、單線 TRL virtual midpoint、6 個 characterized METAS standards across four bands SciPy vs existing TS model；實際 Web report import、拒絕、tampered source tests。新 CI 尚未完成。既有 classical 實測 CI49102850370 899 accepted, 899 mismatched,150 refused（1e-6），NOT_VALIDATED，不接預設 Web，paired QR 1033 within gate/1049；本輪修正 browser TRL 舊狀態字串（保留奇異點、CSV、畫圖、stale assertions），尚待整體發布驗收。原始 MATLAB/私有資料未上傳。
本機使用（repo root，Python 3.11+）：python -m pip install -r tools/requirements-calibration.txt；python tools/calibration_engine.py manifest.json new-output-directory；python tools/characterize_cal_kit.py kit-manifest.json new-kit-output。校正 manifest keys 見 tools/calibration_engine.py，kit manifest 例如 {"kind":"open","source":"known-open.s1p","characterization_evidence":"independent calibrated source","reference_plane_evidence":"connector plane","band_hz":[1e8,6e9],"max_abs_s_error":0.01,"offset_ps_loss_gohm_s_z0":[19,0.5,50],"fixed_offset_evidence":"independent offset evidence","order":3}（示意格式，數值非使用者量測或建議校正值）。Thru 使用明示 thru_bounds [[minDelay,minLoss,minZ0],[maxDelay,maxLoss,maxZ0]]；保留原始量測不覆寫。Web native execution 尚未整合（目前本機工具與 Web 報告匯入），正式校正資格仍需獨立實體量測與不確定度。

P0 落地：CI49104023215 browser 全套成功（含固定 Alpha30 regression），formal qualification 因獨立物理證據未齊而正確失敗；core 當時尚在進行。已讀實測 log：scikit-rf 直接 TRL 26 points delta 0，native NIST/TUG/LRL 各750 points delta 0；SciPy characterized kit 60 cases 26 pass/34 rejected/0 model comparison mismatch；固定 offset legacy 21/60 pass。不可把 library wrapper parity 或頻率 holdout 宣稱物理精度。A Web SOL、SOLT、TRL/LRL、NIST/TUG mTRL、Cal Kit 均可匯出本機工作 JSON（原始 basename+SHA-256、顯式模型/參考平面/已知標準證據、無原始量測資料）；Windows 安全 basename 防衝突，native Python manifest-relative path 和原始 bytes hash before parse，既有手寫路徑契約保留。TRL/LRL band 明示原始 index、全 measured grid 核對後裁切；mTRL 完整 paired S2P 或 separate S1P，後者不可套 measured leakage（結構性 zeros 非量測）。scikit-rf 2.0.0 native TRL 只接受等效零長 Thru/midpoint；LRL/NIST/TUG 用實體長度、最短線兩端，reflect offset 依各 library convention 明示。不要在未獨立確認 Zc 時標示 50Ω 為物理值。SOLT/TRL 可明示 independent DUT verification（同 target Z0、plane/characterization evidence、exact/full or exact overlap、distinct hash），完整 selected grid PASS 才寫出 SnP；invalid/uncompared/failed 全部留 calibration.json/verification.csv。其他 methods 支援同 native config；Web 按鈕尚未全面接入 verification。Cal Kit 使用 SciPy TRF，固定獨立 offset 或 Thru 物理 bounds，未達 gate 拒絕。Native RI 17 digits 暫存 round-trip frequency/S/Z0 完全一致才 publish（失敗無 corrected file）。新增 PowerShell launcher（Python3.12 pinned dependencies，明示 InstallDependencies 才安裝，計算本機離線），CI 產生 local engine artifact，guide 僅操作說明並非新增 spec。F pinned coax、MPI、METAS characterized 實測瀏覽器 JSON export -> subprocess (CWD 不同) -> actual SnP、library parity/manifest SHA 拒絕、verification gate、兩個 mTRL paired mode 驗收；未使用合成量測證精度，最新完整 CI 待確認，Windows launcher 尚未在 Windows runner 驗收。前3個改動 core clean install/unit step 成功。下一輪優先查完整實測 CI、修正所有新 failures，驗證 Windows 安裝/操作及成熟 kit 拒絕的物理模型原因。正式物理資格 gate 保持原樣。

最新使用者優先序：暫停安裝、Windows 封裝、部署、美化；先確保原始 SnP 輸入至所有正確數值。CI49105224149 browser/public 全套成功，實際 Web-to-native SOL/SOLT 各382點、TRL/LRL 各26點 max library delta 0，LRL 75Ω 轉換一致；SOLT 同一 Thru repeat 非物理獨立 DUT；NIST/TUG 引擎各750點 delta0，成熟 Cal Kit 26/60 pass、34 rejected。A native NIST mTRL/LRL 新增 documented TEM/G=0 已知 C0 per meter reference mode，直接採 scikit-rf 2.0.0 NISTMultilineTRL(c0=...,z0_ref=...)；與獨立常數實 Zc 模式互斥，不假設 50Ω 為 line Zc。新增逐頻 gamma、複數有效介電常數、複數特徵阻抗資料（C0 mode only），不可辨識或非有限拒絕。F NIST DOI 10.18434/mds2-2970 / TN2255 原始 pinned measured lines, reflect, switch, independent 20dB attenuator；原始 table exact common frequency/RI 序列化（非合成數據），用成熟 engine 計算，所有複數 S、全部誤差係數、gamma、er_eff、Zc 對 direct scikit-rf；S21 dB 對 NIST Figure 15 已發布 systematic bounds。舊直接 NIST baseline 520/520，native 路徑新 CI 待確認；不可聲稱完整 S 矩陣或 uncertainty certification。SOL/SOLT/TRL/NIST/TUG/LRL 全部 native report 逐項 coefficient parity，mTRL gamma parity、全部原始點 finite 才驗收。原始 Cal Kit 34 組拒絕維持，不放寬誤差，優先確認模型是否適用/參數可辨識，Data-based 原始已校正 SnP 仍優先。下一輪只處理數值精度與原始資料驗收，不新增安裝部署工作。

P0 數值優先（暫緩安裝、部署/UI 美化）。CI49104023215 已驗證 native SOL 各382點、SOLT 382點 library parity 0、independent wave max 9.091804728e-16（同件 Thru repeat），TRL 26點 library parity 0，native LRL/NIST/TUG 各750點 library parity 0，Cal Kit 60 cases 26 pass/34 rejected/0 model reconstruction mismatch。最新 NIST attenuation 與完整係數比較 CI49105913469 尚在執行，不提前宣稱通過。A/F Cal Kit 新增 SciPy TRF 相同 initial/bounds/solver 的 odd frequency partition refit（原 even fit 完全不改，不用 holdout 選模型或調參）；報告原/alternate instrument SI 係數及 scaled variables 差異、cross validation、model delta、rank/rcond/active bounds、最弱 Jacobian singular vector 與 rejection reasons（convergence/rank/condition/full-grid complex error）。所有參數明示 NOT_INDEPENDENTLY_VALIDATED；frequency split sensitivity 不等於 parameter uncertainty 或 physical characterization。60 組原始 METAS characterized source 同一門檻保留拒絕，新增 kit-parameter-stability.json 統計。F SOL 每埠 3-term、SOLT forward/reverse 12-term 直接對照獨立 NumPy Mobius SVD/wave_fit_thru；保留 scikit-rf wrapper parity 但不把兩次同 library 當 independent solver。原始同軸 Thru 各實測 repeat 循環配對（不同 acquisition、固定預定順序、不根據 DUT 誤差挑組合），每組單獨校正、每頻 12-term 及全複數 S 與 wave 參考比較，逐頻同件實物偏差保留，不冒稱獨立物理 DUT。F 1e8–6e9 實測校正件的 predeclared 固定 trial offset/三階模型（未獨立識別物理 offset，不視為真值），僅符合原 gate 才使用模型校正；和 characterized data-based SOL 對同批實測 mismatch/offset-short 各埠逐頻獨立物理 reference exact intersection 比較，保留 raw/data-based/model 複數及誤差；若四模型均合格則比較 SOLT 同件 Thru repeat，未合格不補值、不自動切換。輸出 kit-downstream-calibration-impact.json，真實校正效果而非只看 model residual。Keysight 5989-4840 data-based/calibration coefficient model：模型不適用時保留原始 characterized SnP；不能自行假設固定 Offset 或由小 residual 推斷唯一物理參數。

P0 Cal Kit 改善（不只增加報告）：原60 cases 26 pass/34 reject，fixed trial offset (19/40ps or zero, loss 0.5, offset Z0 50) 非獨立已知，不能以其失敗一概否定標準模型。依 Keysight 5989-4840、scikit-rf 2.0.0 SOLT Calibration Standards Creation（https://scikit-rf-official.readthedocs.io/en/v2.0.0/examples/metrology/SOLT%20Calibration%20Standards%20Creation.html；offset delay 與末端 reactance 難分離）保留原模型與 SciPy TRF，新增 explicit reflection_offset_fit：三項 Offset 各自物理 bounds，等上下界代表固定，與終端 C/L/R/X 同時擬合；縮放 variables、完整 Jacobian rank/rcond、相同原複數 error gate，無自動 fallback、無選擇較小 holdout 結果、無物理唯一解宣稱。Web 可明示選 joint 與 bounds evidence（不要求安裝或部署），預設固定模式不變。F 56 cases 同一公開 characterized 五反射件、原四頻帶及階數，固定 vs joint 比較，trial bounds 非獨立物理幾何，50Ω trial 固定；不使用 DUT 或 holdout 調參；逐 case 失敗原因/完整參數/原始 SHA，保留救回與退步，CI 新測試前置。實際原始 MISMATCH 25 points (0.1–6GHz，R&S ZVZ429 serial101170，固定 Git blob 52d0f63...) 在本輪獨立 SciPy TRF 計算：零 offset max |ΔS|0.0959534193、固定 lossless 50Ω offset + free delay max0.00147603586、holdout0.000956697523，delay35.23705099ps、R59.77816259Ω、X0.12765063Ω、Jacobian rank3/3。這些是明示 lossless model fit，不是獨立物理真值。原始 Match 6–18GHz 和18–40GHz 常數反射的數學誤差下限0.01504369/0.03557197，Mismatch 0.1–6/6–18/18–40GHz 下限0.08554034/0.08918470/0.10339484（兩點複數距離的一半），證明舊 zero-delay model 不可能達0.01。正式 scikit-rf DistributedCircuit lossless mode 同例 regression 固定門檻，匯入報告重建需核對 joint bounds/free parameter count。未取得完整56-case數值結果前不宣稱34組已解決。CI49105913469 最新已驗證 NIST 520/520 attenuation within published systematic intervals，最大 S21 0.007506783dB，其他完整複數 S 與係數 library delta 0，仍非完整 physical uncertainty。暫停安裝部署。

P0 Cal Kit 精度：避免原 Load 初始 R=Zref、X=0 導致 Γ=0、Offset Delay 對初始響應失去敏感度。成熟 scikit-rf network inverse + connect + Network.z/y 先移除明示 initial offset，使用 training-only 的終端 Z/Y（Open/Short 由 reactance 取 scaled polynomial least-squares initial，Load 用平均 Z）提供 SciPy TRF 初值，仍保持原本 published forward model、physical bounds、全複數 residual、rank/rcond 和0.01 gate，不自創 solver；initialization 明示可選，Web 工作檔與既有 manifest 保留 explicit-default，deembed-training 明示選用直到完整比較確認，不先改正式預設。反向 partition 使用自身的初始值，不洩漏 primary holdout；病態 inverse / nonfinite 拒絕。F 56 cases fixed / bounded-joint / seeded-joint 三組原始實測，同門檻保留退步與失敗，不自動選最小 holdout 結果。既有 CI49107071941 core unit 成功，browser public step 尚未完成，log 暫不可取，未宣稱新 fit 已通過。依 Anritsu SOLT/SOLR Definitions https://dl.cdn-anritsu.com/en-us/test-measurement/ohs/10450-00040AE/Calibration_and_Measurement/MG_Ch03_Cal_SOLT_SOLR.08.1.html，Load 可用含寄生電抗傳輸線模型或獨立 characterized S1P，不能把常數 R/X 強行用於所有 broadband loads；後續只在確定拓撲與物理條件時另加模型，不假裝是 Keysight coefficient field。F qualification ledger 加入成熟引擎逐項 evidence（SOL/SOLT independent wave coefficients、repeat acquisitions、priority-band TRL、NIST physical S21 interval、mature kit fixed/joint/partition/downstream），保留既有 module 狀態及 formal release gate，分開數值、實物 interval、物理資格，禁止從舊研究 solver 結果替代成熟引擎證據。

P0 TRL 無固定 GHz 上限。使用原始 WinCal RAW_DATA Anritsu MS4647B MPI 0.2–150 GHz、750 points、固定 Git blob，四種 relative line length 250/700/1600/3300um，各完整原始網格（3000 method-points），heldout 5250um 不參與校正；同一 natural midpoint 與 NIST mTRL 交叉比較及 scikit-rf TRL 直接結果比較，不以 DUT 或 oracle 調相位/選最好的線；逐點記錄所有拒絕、原始 DUT/TRL corrected/NIST multiline reference 完整複數 S、原始 index、距離180°整數倍相位及實際差異；full-band-examples.csv 全點與 0.2/1/6/10/30/60/100/150 GHz 固定例示頻率（僅精確原始點，保留失敗，不挑最佳數據）。Native TRL 增加 solved line phase separation 診斷及 optional minimum_line_phase_margin_deg（明示 user gate、非頻率限制、20°僅建議，無物理 precision guarantee）。完整測試未通過前不宣稱寬頻校正精度。F evidence ledger 引用 full-band report，formal physical gate 不變。公開 IC sources：ADI https://www.analog.com/en/resources/simulation-models/s-parameters.html 、Qorvo https://www.qorvo.com/products/amplifiers/rf-power-transistors 多為已校正產品 S，不能當原始 TRL 驗證。NIST CHIPS CalNet DOI10.18434/mds2-3404 10MHz–110GHz 已有 characterized reference inventory；NIST mds2-3031 220–325GHz HBT microstrip/GCPW calibrated uncertainty/figure dataset，未確認完整 raw standards+DUT，不作 raw qualification。保留 Cal Kit P0；CI49107071941 core/browser 成功，fixed 25/56，joint 27/56，rescued7/regressed5/still rejected24；targeted lossless mismatch max0.001476035858 confirmed；不可自動選最小 holdout。

### Cal Kit 拒絕原因與下游實測再驗證

固定版本 NumPy 2.3.5/SciPy 1.17.0/scikit-rf 2.0.0、Playwright 1.57.0 的 Windows 隔離環境重跑原始 pinned SRM corpus。56 組固定/聯合/訓練初值聯合比較為 25/27/28 通過；聯合相對固定救回7、退步5，訓練初值再救回1、無新增退步。不能依 holdout 選最小誤差或自動切換模型。Offset Short 0.1–6 GHz 二階 fixed max 0.0108939973，joint 0.00130225871，但 delay 達50ps上界，並非已知物理真值。

`RF_KIT_DOWNSTREAM_MODE` 明示 fixed/bounded-joint/seeded-joint，預設 fixed，新增的下游比較保留獨立輸出避免覆寫基準。0.1–6GHz、各埠13個精確交集實測點：Mismatch p1/p2 原始 SnP 校正最大複數誤差0.00142599544/0.00139626801，固定係數0.00503347877/0.00521304398；Offset Short p1/p2 原始 SnP為0.00303164483/0.00289628807，固定係數0.00742837629/0.00813095253。seeded-joint Open residual 0.00135305165 雖小於0.01，但 scaled Jacobian 病態，整套模型不套用，model誤差保留null，不能填成零或假稱改善。這是不同實體反射驗證件與 characterized reference 的偏差，沒有完整不確定度或獨立雙埠DUT資格。

Native SOL/SOLT 加入實際反射求解矩陣逐頻SVD rank/rcond診斷，必須滿足數值rank floor；可明示更嚴 minimum_reflection_rcond。加入 fitted standards 的 measured-domain forward reconstruction，可明示 max_standard_residual；這是 in-sample residual，不是獨立驗證。無效頻點不得發布完整 corrected SnP。三項新增邊界測試通過；原始382點 SOL/SOLT 全部與獨立wave求解一致，十二項係數最大差約4.58e-16、校正S最大差9.10e-16；750點NIST/TUG/LRL library parity亦通過。完整物理資格門檻維持未結案。

### PCB 校正元件頻帶操作

Cal Kit 選取已匯入 SnP 元件後，以原始頻率首末點自動填入 GHz 擬合範圍並顯示原始點數；每個 source SHA + standard kind 在本次頁面工作階段保留各自選定頻帶。這不是自動判定物理有效頻帶，也不替使用者挑最佳頻帶。擬合及成熟引擎工作檔匯出前檢查範圍不超出原始資料且包含實際樣本；最少求解樣本數沿用各算法檢查。係數 JSON 增加 bandValidation，記錄 sourceCoverage、requestedFitBandHz、實際接受樣本首末範圍 modelValidBandHz、誤差/門檻及未建立的獨立物理驗證狀態；不得外推，接受係數不代表整段連續頻率已量測驗證。元件頻帶選擇目前為 session 記憶，係數與既有 assignment 匯出另保存結果頻帶。

驗證：既有352項Node測試、另新增2項不等間隔/越界/空頻段測試通過；Chrome `tests/e2e/kit_band.py` 實際匯入兩個不同頻帶S1P、切換各自設定、擬合、下載JSON核對驗證欄位及越界後禁止匯出通過。此合成fixture僅驗證操作與資料契約，不作校正精度證據。

### Cal Kit 套件頻帶完整性

KitWorkspace.validateBand 對明示校正頻帶逐一回報 missing-standard / outside-component-band；所有必要角色都涵蓋才 covered，不等於物理校正資格。Web assignment 表顯示每個元件有效擬合頻帶，並列出共同頻帶內缺少的角色。CSV 在既有欄位後附加 component_min_Hz/component_max_Hz/fit_tolerance/fit_points/physical_qualification。JSON restore 在重算 residual 前再次確認模型頻帶位於原始SnP內；assignment拒絕非有限/非正門檻與負誤差。既有分段元件頻帶及人工DUT驗證要求不變。新增套件頻帶與缺漏測試；校正相關6項及Chrome頻帶操作回歸通過。尚未完成校正session完整專案持久化、實體不確定度及獨立雙埠DUT物理資格。

## 11. 依賴導向的開發順序

**2026-12-13 使用者指定 P0：SOLT 與 TRL 並行交付，優先於其他 A 功能。** 不等待一方完成才推進另一方。首要實際使用情境為 PCB/VNA 常用至 6 GHz，但不把 6 GHz 當成支援頻帶上限。SOLT：完整雙埠十二項，已知非理想反射/Thru、雙向獨立原始量測、明示 isolation、標準件與 Cal Kit 模型、獨立 DUT；TRL：單線完整可操作校正、reflect 條件、switch terms、line phase/branch、自然參考阻抗與平面、獨立阻抗正規化、有效頻帶、獨立 DUT；Multiline TRL 正式文獻求解與實測同步推進，不以研究近似冒充正式算法。兩線均需 Web 工作流程、原始 SHA、逐頻狀態、係數/校正結果 SnP（已知正規化條件）、診斷及驗證報告、重複匯出與回歸。校正精度須來自外部真實量測與獨立求解/實體 holdout；正式資格另需溯源及不確定度，不放寬 gate、不以合成證精度。IEEE 370、TDR、四埠擴充、RF Tools、Circuit、Desktop 非必要新增切片延後，僅修阻塞兩線或安全、回歸問題；兩項均達成明確條件下可使用的驗收後再恢復其他 A 擴充。B–F 維持必要品質驗收。這是優先順序變更，不是已完成聲明。

| 階段 | 交付與需求 | 可開始下一階段的條件 |
|---|---|---|
| S0 基準與規格 | 收斂文件、乾淨建置、統一測試入口、固定 V0.49 和 Alpha 0.30 基準；修正 status 與發佈說明 | G01/G05 基礎驗證可重現，未通過項明示；規格與基準已固定 |
| S1 資料與交易 | A01–A03、D01–D06；命令層、不可變來源、staging/rollback、Web 儲存、可攜備份 | G02/G04/P0 通過，不把既有 UI 或科學繪圖當重寫犧牲品 |
| S2 科學繪圖完備 | P01–P12；來源、marker、圖例、模板、互動、匯出、V0.49 差異；相位共用契約的必要切片 | G03/G05/G06 適用項；Smith 格線與工程資料不退化 |
| S3 RF 核心與分析 | RF-01–RF-05、F02/F05；S/Z/Y/ABCD、相位、頻率對齊、穩定度、基本 RF 工具 | G03 獨立 fixture、病態診斷、量綱契約通過 |
| S4 校正 | C01–C10：SOL → 12-term SOLT → PCB 標準與報告 → TRL → Multiline TRL | G03/G09；獨立 DUT 和真實量測驗證；型號專用功能另驗 |
| S5 去嵌入 | E01/E02、fixture 級聯及逆問題、校正與 de-embedding 輸出 | G03/G09，已知 fixture/DUT 復原與不良條件拒絕 |
| S6 正式 UI / 平台 | UI01–UI03/PL01；共用設計系統、React/Vite 遷移決策、Tauri Windows、電路繪製 | G06/G07/G08；實際安裝與工作區往返 |
| S7 正式發佈 | 支援矩陣、資安、效能、實測、離線交付、相容與備份 | G10，所有宣告支援功能符合各自門檻 |

S1/S2/S3 可在明確介面下平行安排不相依的切片；相位與數值契約需在相關圖表功能之前先完成。UI 設計系統與頁面原型可以早期並行，但不以視覺重寫取代 P0。桌面技術驗證可提前，不應複製未穩定核心。依賴尚未通過者只能做隔離原型，不得標示正式功能已完成。

## 12. 文件與檔案品質管理

README 為入口與可重現操作指引；本文件為唯一現行產品/工程規格。Git/CI 保存歷史、測試及決策證據；不另外維護逐輪流水帳、重複規格或過時待辦。每輪更新對應需求與第 10 節現況，區分已實作、已驗收、受阻、未完成。說明公式、單位、前置條件、容量、失敗行為、驗證命令、基準 SHA 和適用版本；程式註解解釋「為何」、契約及非直觀限制，不複述程式或保留無效 TODO。檢查 README、docs、註解、測試說明、CLI/help、介面提示與實際程式/CI 一致；清除過時指示、矛盾狀態、重複內容、失效連結，刪除前保留未結案要求與必要可追溯證據。無用途文件或程式須查入口、靜態/動態/type-only 引用、build、CI、fixtures 與測試覆蓋後才刪；不刪使用者資料、不重寫 Git 歷史、不移除有效驗收。歷史紀錄由上節固定連結取得。

每輪以 A 新功能、B 既有功能優化、C 架構與品質覆盤、D 檔案與文件乾淨度、E 效能、F Real-data Validation 六線分別記錄實際變更、驗收、未完成與下一步。以最小合理改動及證據為準，不為湊數重構。

## 13. 外部工程參考

- [IBIS Open Forum — Specifications](https://www.ibis.org/specs/)：Touchstone 版本與正式規格入口；目前程式的部分 2.0 支援不能等同完整 2.x 支援。
- [scikit-rf — Calibration](https://scikit-rf.readthedocs.io/en/latest/skrf/calibration/index.html)、[OnePort](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.OnePort.html)、[TwelveTerm](https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.TwelveTerm.html)：校正模型與獨立參考驗證入口。
- [MDN — Using IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)、[Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)：交易、儲存配額、來源及資料回復限制。
