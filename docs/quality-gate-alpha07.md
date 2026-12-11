# Alpha 0.7 quality evidence

Baseline: Alpha 0.6, 32/32 unit tests rerun before changes. Alpha 0.7: 36/36 unit tests. Strict TS build successful. Chromium E2E: see browser-results-alpha07.txt and browser regression logs. Alpha04 regression selector changed from ambiguous numeric input to exact marker placeholder because legend controls introduced two more numeric inputs.

## Review findings / corrections
- Division between samples with denominator sign change previously drew a continuous line through a pole: insert a missing point at the zero crossing. This is a sampled operation; near-pole precision and nonlinear interpolation are not certified.
- Derived trace cannot be represented faithfully by an old V2 reader: V3 envelope for projects containing derivations. New reader rejects derivation in V2. Sources remain hashed raw files. Hash validation verifies bytes, not authorship or authenticity of the operation metadata.
- Legacy inspection previously recognized only the V1 single-plot envelope despite V0.49 multi-plot saves: recognize V2 multi-plot envelope and inspect data tables; full migration still pending.
- Legend appearance validated before rendering; tests check rejection of invalid color and column values.

## Release limits
Development preview only. Existing R2 quality requirements remain. No claims of exhaustive test coverage, complete D1–D7 resolution, independent RF mathematics verification, native Android operation, permanent IndexedDB storage, formal React/Vite/Tauri migration, full V0.49 migration, batch export or configurable DPI. Original V0.49 remains the usable baseline.
