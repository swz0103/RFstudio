# RF 校正模組（Alpha 0.36 候選）

V0.49 只有「SOLT 校正」「TRL 校正」佔位。此版新增可用的校正頁：左側導覽「RF 校正」或功能區「資料 → RF 校正」開啟。

## 介面（只有四塊）
版面與圖表工作區一致：左側為無框任務窗格（選項＋檔案，欄位採格式窗格的柔和底色），中間示意圖是畫布上的一張白紙頁（深色主題下仍保持白紙），右側為無框結果窗格。

1. **選項**：方法（SOL 單埠／SOLT 雙埠／去嵌入）、標準件（理想／自訂係數）、Z0。
2. **檔案**：每個所需標準件與待測物一個上傳槽（可拖放）；解析成功顯示檔名與綠色勾號，錯誤（埠數不符、解析失敗）顯示警示與提示。槽位隨方法改變；各方法的檔案在切換方法或頁面時保留。
3. **示意圖**：VNA → 同軸線 → 參考面 → 標準件／DUT 的向量 SVG。滑過檔案槽會高亮對應的標準件，點示意圖中的標準件即可上傳該槽，已載入的標準件打勾。
4. **結果**：狀態（尚缺哪些檔、完成、或錯誤原因）、|S| dB 小圖、輸出摘要、「下載 Touchstone」與「加入工作區」。

所有必要檔案齊全即自動計算；選項變更立即重算。「加入工作區」把結果檔交給既有 `#file` 匯入流程（同一 SHA-256 來源模型、可繪圖、可存入專案）。在校正頁使用「常用」功能區上的指令會回到圖表工作區。

## 檔案約定
| 方法 | 槽位 | 格式 |
|---|---|---|
| SOL | Short, Open, Load, 待測物 | `.s1p` |
| SOLT | Short, Open, Load（S11＝埠 1 的標準件、S22＝埠 2 的標準件）, Thru, 待測物, Isolation（選用） | `.s2p` |
| 去嵌入 | 夾具 A（埠 1＝VNA 側）, 夾具 B（埠 1＝DUT 側；單埠量測可省略）, 量測（含夾具） | `.s2p`；量測可為 `.s1p` |

所有檔案頻率格點必須一致（相對誤差 1e-9）；不一致時錯誤訊息會指出檔名、點序與頻率。不做插值。輸出檔名為 `<待測物>_SOL.s1p`、`<待測物>_SOLT.s2p`、`<量測>_deembed.s?p`，格式 `# Hz S RI R <Z0>`，12 位有效數字，註解列記錄方法、標準件與輸入檔名。

## 數學摘要
引擎在 `packages/calibration/`（純函式，無 DOM）：`complex.ts`（複數與部分選主元高斯消去）、`standards.ts`（標準件模型）、`engine.ts`（SOL、SOLT、去嵌入、格點檢查、Touchstone 輸出）。

### 單埠 3 項誤差模型（SOL）
Γm = e00 + e10e01·Γa / (1 − e11·Γa)。改寫為對未知數 (e00, e11, Δe) 的線性式：
e00 + Γa·Γm·e11 − Γa·Δe = Γm，Δe = e00e11 − e10e01。
三個已知標準件得 3×3 複數線性系統，以部分選主元高斯消去解；主元相對矩陣尺度 < 1e-12 時視為條件不良，錯誤訊息指出頻率（例如 Open 與 Short 量測值相同）。修正：Γa = (Γm − e00) / (e11(Γm − e00) + e10e01)。

### 標準件定義
採 Keysight／HP 校正套件多項式慣例：
- Open：C(f) = C0 + C1·f + C2·f² + C3·f³（C0 fF、C1 1e-27 F/Hz、C2 1e-36 F/Hz²、C3 1e-45 F/Hz³），Z = 1/(jωC)。
- Short：L(f) = L0 + L1·f + L2·f² + L3·f³（L0 pH、L1 1e-24 H/Hz、L2 1e-33、L3 1e-42），Z = jωL。
- 偏移：無損、與系統 Z0 匹配的延遲線，Γ·e^(−j2ωτ)。不含偏移損耗與偏移阻抗。
- Load：Γ = 0（理想匹配）。Thru：無損匹配線，S21 = S12 = e^(−jωτ)，τ = 0 為 flush thru。

### 雙埠 12 項（SOLT）
- 正向 Edf, Esf, Erf 由 Short/Open/Load 檔的 S11 以 SOL 求得；反向 Edr, Esr, Err 由 S22 求得。
- 負載匹配：先以單埠項修正 Thru 的 S11m 得參考面上 Γin，再移除 Thru：ELf = (Γin − T11)/(T21T12 + T22(Γin − T11))；ELr 同理。
- 傳輸追蹤：Etf = (S21m − Exf)·D / T21，D = 1 − Esf·T11 − ELf·T22 + Esf·ELf·ΔT；Etr 同理。
- 隔離 Exf, Exr：未提供 Isolation 檔時為 0；提供時取其 S21／S12。
- 修正（Keysight AN 1287-3 形式）：N11 = (S11m−Edf)/Erf 等，D = (1+N11Esf)(1+N22Esr) − N21N12·ELf·ELr，
  S11 = [N11(1+N22Esr) − ELf·N21N12]/D，S21 = N21(1+N22(Esr−ELf))/D，S12 = N12(1+N11(Esf−ELr))/D，S22 = [N22(1+N11Esf) − ELr·N21N12]/D。

### 去嵌入（T 參數）
[b1; a1] = T·[a2; b2]，T = (1/S21)·[[−ΔS, S11], [−S22, 1]]；串接為 T 矩陣相乘。
雙埠：T_DUT = T_A⁻¹ · T_M · T_B⁻¹。單埠：夾具 A 視為 3 項誤差盒（e00 = A11、e11 = A22、e10e01 = A21A12）。
S21、T22 或 det T 趨近於零時回報該頻率條件不良。

### 參考文獻
- Keysight Application Note 1287-3, *Applying Error Correction to Network Analyzer Measurements*（12 項模型與修正式）。
- Keysight Application Note 1287-11 / 5989-4840EN, *Specifying Calibration Standards and Kits*（標準件多項式慣例）。
- D. M. Pozar, *Microwave Engineering*, 4th ed., §4.3–4.4（S、T 參數與串接）。
- R. Marks, "Formulations of the Basic Vector Network Analyzer Error Model including Switch Terms," 50th ARFTG, 1997。

## 測試
- 單元：`tests/calibration.test.cjs`（6 項）— SOL 理想與自訂係數（含偏移延遲）、SOLT 12 項（flush thru；含 thru 延遲、隔離與 Touchstone 往返）、T 參數去嵌入（雙埠與單埠）、以實體誤差盒串接產生資料交叉驗證 SOLT、格點不符／埠數錯誤／條件不良頻率／Z0 驗證。合成資料的還原誤差 ≤ 1e-9。
- 瀏覽器：`tests/e2e/calibration.py`（已登錄 `run_regression.py`）— 上傳測試中產生的合成檔，SOL、SOLT、單埠去嵌入下載結果並比對（≤ 1e-8），格點不符與埠數錯誤的提示，自訂 Thru 延遲，「加入工作區」建立來源，左側導覽與功能區進出頁面。

## 限制
- TRL／LRM、未知 Thru（SOLR）、switch-term 修正、偏移損耗、資料型（data-based）標準件、頻率插值尚未實作。
- 去嵌入的夾具 B 必須以「埠 1＝DUT 側」存檔；若檔案方向相反需先自行交換埠。
