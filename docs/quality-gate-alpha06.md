# Alpha 0.6 quality gate

Status: development alpha, not production release.

## Evidence
- Baseline Alpha 0.5: 22 passing Node tests.
- Alpha 0.6: 32 passing Node tests, TypeScript strict compilation.
- Alpha 0.5 browser regression re-run against Alpha 0.6: passed after specifying the exact settings summary (second summary added in Alpha 0.6).
- New browser flow: wheel zoom, undo/redo, pan, rectangle zoom, reset, intersection, delta, marker editing/undo, real CSV/PNG download, PNG IHDR 1800×1040, 384 px width, no page exceptions.
- Test caught PNG intrinsic SVG sizing problem; fixed with explicit dimensions and reran successfully.
- Browser navigation to intercepted secure origin still returned ERR_BLOCKED_BY_ADMINISTRATOR. Do not mark IndexedDB as verified; SHA-256 is bridged only in tests when native crypto is unavailable.

## Acceptance policy
1. Strict TypeScript compilation, all previously passing unit tests and affected browser regressions pass before packaging.
2. Numerical operations are pure modules, tested separately with known values and invalid data. No extrapolation or silent division-by-zero.
3. Original files stay separate from editing history; imported project is verified before use. History is session-local and resets on import.
4. Tests must inspect actual downloaded bytes where feasible; screenshots alone are not acceptance evidence.
5. Keep V0.49 baseline and earlier artifacts intact. Report incomplete features and test limitations explicitly.

## Known limitations and deferred work
- This is not a comprehensive static/security audit; existing parser/storage/UI limitations remain. No guarantee of bug-free software.
- Main UI still has substantial compact legacy code; React/Vite/Tauri migration and formal visual parity outstanding.
- Pan updates at gesture end; no tested pinch gesture or circular viewport zoom.
- Arithmetic core has no derived-curve UI or saved provenance yet. Intersection requires strictly increasing finite X, matching display labels and axis; labels do not establish physical units. Results operate on piecewise-linear source data, not displayed log geometry.
- PNG uses fixed 2× dimensions, not adjustable DPI. Batch export, full appearance settings, persistent storage, all V0.49 migration remain incomplete.
- Large-data performance improvements are structural; no new timed million-point benchmark this release. No claim that every earlier browser test was rerun.
