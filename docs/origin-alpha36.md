# Alpha 0.36 (draft) — Origin-style scientific XY plots

This workstream moves the XY plot toward the look and habits of desktop scientific plotting software
(OriginLab Origin). It is an original implementation: no Origin assets, fonts or code are used.

## Look: template 「科學出版（Origin 風格）」

A new appearance preset `origin` in `packages/model/appearance.ts`, selectable in 圖表外觀與模板 → 外觀模板
(XY plots only):

- full rectangular axis frame (box), black axis lines (1.3 px);
- major and minor ticks pointing inward on all four sides (top/right mirror the bottom/left axis;
  with a right Y axis the right side carries that axis' own ticks and labels);
- nice tick values (1-2-5 steps); log axes use whole decades with 2…9 minor ticks, wide log ranges
  skip decades, narrow log ranges (< 1 decade) use 1-2-5 values; decades beyond 10^±2 are labelled 10ⁿ;
- no background grid, black text, Arial/Helvetica (sans) at 14 px; bold axis titles one size larger;
- legend in a thin black-bordered, opaque box at the top right *inside* the frame, sized to its text;
- Origin-like curve colour order for new curves: black, red, blue, green, magenta, olive, navy, violet,
  wine, teal (`packages/model/origin-style.ts`); the first unused colour is chosen.

**Only new XY plots** (新增圖表) get this template: `originPlotSettings()` is stored in the plot when it is
created. Saved projects, plots created by the legacy importers, and plots without the new fields render
exactly as before (unit test pins the classic render byte-for-byte; a comparison of 18 classic/Smith/polar
configurations against the alpha 35 build produced identical SVG). Picking 標準/論文/簡報 and applying
returns a plot to the classic renderer and the classic palette.

## New settings (all persisted, validated, backward compatible)

| Setting | Where stored | UI | Validation |
|---|---|---|---|
| X / 左 Y / 右 Y axis title override | `settings.axisTitles {x?,left?,right?}` | 圖表屬性與註解 → each axis row (`X 軸標題`, `左 Y 軸標題`, `右 Y 軸標題`); blank = automatic | strings ≤ 120 chars, no control chars, only these keys |
| tick direction in/out/both | `appearance.tickDirection` | 圖表外觀與模板 → `刻度方向` (「經典座標軸」 = classic renderer, stores none of the new fields) | enum |
| minor ticks between majors (0–9) | `appearance.minorTicks` | `次刻度數` | integer 0–9 |
| axis frame on/off | `appearance.frame` | `座標軸外框` | boolean |
| bold axis titles | `appearance.titleBold` | `粗體座標軸標題` | boolean |

Axis-title overrides also work on classic plots. Presence of any of the four appearance fields switches the
plot to the scientific axis renderer (`packages/chart/axes.ts`); older projects never contain them.
Appearance template files (`.rfstyle.json`) and the session style library carry the new fields; classic
templates gain no fields.

## Interaction (screen only; export unchanged)

- **Data reader**: hovering inside the plot frame shows a dashed crosshair through the nearest data point
  (screen distance, all visible curves, left/right axes) and a readout box `X = …`, `Y = …`, curve name.
  It is an HTML overlay beside the chart SVG, so the SVG, SVG export and PNG export never contain it.
  Hidden while dragging (pan/box zoom) and when leaving the frame.
- **Double-click** (XY plots):
  - X axis band → opens 圖表屬性與註解 and focuses `X 軸標題`; left/right axis band → `左 Y 軸標題` /
    `右 Y 軸標題` (the right band maps to the left axis on single-axis plots);
  - legend → opens 圖表屬性與註解 and focuses `圖例位置` (the existing "double-click resets a dragged
    legend" behaviour is kept);
  - a curve (within 10 px of a data point) → expands that curve's 「樣式」 fold (`曲線樣式`) and focuses it.
  The format pane scrolls so the opened group sits under its sticky header (tabs), and the opened control
  briefly flashes (`.format-flash`).

## Files

- `packages/chart/axes.ts` (new): `niceStep`, `linearTicks`, `logTicks`, `formatTick`, `renderScientificAxes`.
- `packages/model/origin-style.ts` (new): `originPalette`, `originPlotSettings`, `nextTraceColor`.
- `apps/web/origin-interaction.ts` (new): data reader, hit testing, `openFormatTarget`.
- Small edits: `packages/model/appearance.ts`, `packages/model/plot.ts`, `packages/chart/multi.ts`,
  `apps/web/appearance-controls.ts`, `apps/web/settings-controls.ts`, `apps/web/main.ts` (new-plot settings,
  palette, `data-plot-id`, interaction hook), `apps/web/workspace.css` (layer appended at the end).

## Tests

- `tests/origin.test.cjs` (11 tests): ticks, labels, template validation and template files, classic render
  hash, scientific render (frame/ticks/direction/grid/log labels/legend/titles), axis-title validation,
  palette, style library, binary project round-trip incl. old plots and rejection of invalid fields.
- `tests/e2e/origin-plot.py` (registered in `run_regression.py`, now 33 suites).

## Not done / limitations

- Tick label font is the generic sans family (Arial on Windows); no per-axis font or tick-length settings.
- The scientific legend keeps the existing columns/opacity/background settings; there is no legend title.
- Origin's "Data Reader" keyboard stepping between points and the screen reader tool for arbitrary
  positions are not implemented; the readout snaps to the nearest data point.
- Polar/Smith plots are unchanged.
