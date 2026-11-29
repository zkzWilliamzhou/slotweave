# Round 1 — Functional correctness

Date: 2026-11-29
Commit: 3b591b2
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Load every bundled sample: card component, nested slots, orphan content, closed root, fallbacks.
  - Compare engine output with hand-checked expected results: 16 engine tests pass; see docs/evidence/unit-tests.log.
  - Confirm each visible diagnostic has a rule code, severity, and explanation: 19 browser checks pass; see docs/evidence/browser-slotweave.log.

Observed:
  - Core samples produced the expected structures and findings. 16 unit tests and 19 browser checks passed after the functional fixes below.

Defects:
  - S1: DOMParser silently drops declarative shadow roots, so the first preview design could not inspect anything; switched to a defense-in-depth string filter and direct srcdoc rendering.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 16 pass, 0 fail. npm run test:browser: 19 checks pass.

Residual risk:
  - Print-engine-specific pagination is not reproduced. Confirm with the real printer.
