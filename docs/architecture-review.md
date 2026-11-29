# Architecture review pass

Date: 2026-11-29
Status: completed after functional freeze; no behavior was changed.

A visual portfolio report was generated at `/private/var/folders/62/lq64tx1173zbb5wlrbwfbqs80000gn/T/opencode/architecture-review-20261129.html` and opened locally. It uses the codebase-design vocabulary: module, interface, depth, seam, adapter, leverage, locality, and the deletion test.

## Candidate: Three responsibilities in one browser adapter

- **Strength:** Worth exploring
- **Problem:** Sanitize, collect, and flatten mapping share one browser-only module.
- **Solution:** Do not split; document the three contracts as one adapter interface.
- **Deletion test / decision:** Deletion test fails: splitting would move complexity into app.js without leverage.

## Frozen decision

The eight review rounds passed before this pass. No refactor was applied in the architecture pass, so the recorded review evidence still describes the shipped code.
