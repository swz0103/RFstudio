# Alpha 0.8 — incremental quality gate

## Scope
Batch SVG/PNG ZIP export; aspect-preserving pixel width, real PNG pHYs DPI metadata, bounded output; conservative V0.49 XY workspace conversion. Existing plot UI and core preserved. The release remains a preview, not a fully accepted R2 product.

## Evidence
- `npm test`: strict TypeScript compilation, 41/41 tests passed (36 existing + 5 new). See test-results-alpha08.txt.
- Browser tests alpha04_content, alpha05, alpha06, alpha07 and alpha08 executed against this build. See browser logs. The alpha08 browser test independently opens downloaded ZIP with Python zipfile, decodes PNG with Pillow, checks size and DPI, opens migrated project and checks marker, tests unsupported legacy mode and mobile width.
- PNG width 1200 → 693 px height on a 900×520 chart; DPI 300 (rounded to pixels/metre); 96 DPI retained for existing quick PNG export. DPI controls physical printing dimensions, not independent resolution enhancement.
- ZIP stored (not compressed); deterministic names, CRC32, filename validation, 100-chart and total byte bounds. PNG 16 million pixel limit and dimension validation. Async batch errors displayed, export control re-enabled.
- Legacy converter reconstructs CSV with row-index column to preserve completely missing rows; scaled X reconstructed separately; original legacy workspace is not overwritten; separate .rfproject download, no automatic replacement of active workspace. Supported XY single/multi-page line charts, axes, curves, exact sample markers, basic styles, reference lines and notes. Reject non-XY curves, scatter plots, unsupported ranges, unresolvable markers. Existing tests use synthetic legacy fixtures reflecting V0.49 format, not a user measurement file. Original hash shown in status, short hash included in generated source names. Original measurement bytes cannot be recovered from legacy parsed tables. Retain original workspace and raw files. Some styles/layout not migrated; warnings shown.

## Not released as complete
Full V0.49 migration (including RF curves, all style attributes and layout), full UI/React/Vite/Tauri migration, custom individual chart styles, permanent IndexedDB, native Android, million-point benchmark, broad security audit and coverage report remain open. Browser runs use content loading and conditional WebCrypto bridge. Native persistence is not verified. No claim of bug-free software.
