# Round 6 — Performance

Date: 2026-11-29
Commit: 3b591b2
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Measure end-to-end action time and DOM node count: 96 ms, 193 UI DOM nodes; see docs/evidence/measurements.json.
  - Check caps for unbounded work: The model is built from the live shadow tree once per inspection. Cross-project measurement completed inspection in 96 ms with 193 DOM nodes. No recursive UI traversal is performed after the model is built.

Observed:
  - End-to-end action completed in 96 ms with 193 UI nodes.

Defects:
  - No new defect in this lens after the recorded fixes.

Fixes:
  - None required.

Re-test:
  - npm test: 16 pass, 0 fail. npm run test:browser: 19 checks pass.

Residual risk:
  - Large real documents may be slower than the bundled samples; caps keep the UI responsive.
