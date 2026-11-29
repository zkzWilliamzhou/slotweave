# Round 2 — Edge cases

Date: 2026-11-29
Commit: 3b591b2
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Run empty, malformed, truncated, duplicate, nested, oversized, and mixed-script inputs: Empty model, duplicate slot names, multiple default slots, missing targets, typo detection, orphan light children, no-slot roots, flatten mismatches, manual assignment, unattached templates, and closed roots are covered by engine tests.
  - Confirm caps and invalid-input diagnostics are explicit: Capped work is reported as a finding rather than silently truncated; see engine tests and README.

Observed:
  - Edge inputs were accepted, capped, or reported explicitly. No unhandled exception was observed.

Defects:
  - S2: assignedNodes({flatten:true}) includes whitespace text nodes, causing a false FLATTEN_MISMATCH on the correct card sample; flattened nodes are now filtered to elements.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 16 pass, 0 fail. npm run test:browser: 19 checks pass.

Residual risk:
  - Exotic malformed markup may recover differently in a real browser.
