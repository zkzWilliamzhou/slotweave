# Round 3 — Compatibility

Date: 2026-11-29
Commit: 3b591b2
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Check platform APIs and layout in Chrome 158.0.8127.38: Chrome 158.0.8127.38; slot.assignedElements, assignNodes({flatten:true}), assignedSlot, and declarative shadow DOM all available. Layout checked at 1440, 768, and 390 px; no horizontal overflow at 390 px.
  - Check 1440 px, 768 px, and 390 px layouts: Evidence: docs/evidence/slotweave-desktop.png, slotweave-mobile.png; no horizontal overflow at 390 px.

Observed:
  - Chrome rendered all three widths without horizontal overflow. Platform API support was recorded; non-Chromium browsers remain manual.

Defects:
  - S3: closed roots were marked as open with a comment so the tool can report the condition without pretending to read the root.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 16 pass, 0 fail. npm run test:browser: 19 checks pass.

Residual risk:
  - Safari and Firefox were not run locally; manual confirmation is required.
