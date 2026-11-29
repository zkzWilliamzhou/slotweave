# Slotweave architecture

## Data flow

```
HTML with declarative shadow DOM
   │
   ├─ sanitizeHtml() ──────► sandboxed iframe srcdoc
   │                              │
   │                              ▼
   │                       real shadow roots
   │                              │
   │                       collectModel()
   │                              │
   └──────────────────────────────┤
                                  ▼
                        analyzeSlotModel(descriptors)
                                  │
                                  ├─ light → slot edges
                                  ├─ fallback / orphan / typo rules
                                  └─ Markdown report
```

## Modules

### `src/engine.js`

Pure descriptor analysis:

- Shadow host, light child, slot, assignment, and flattened-node descriptors.
- Rules for duplicate names, missing targets, orphans, fallbacks, nested chains, manual assignment, and closed roots.
- A small edit-distance check for likely slot-name typos.
- Stable diagnostic codes and a Markdown report.

The engine never touches a DOM. This makes the rules testable in Node and prevents browser-specific recovery behavior from hiding in the analysis.

### `src/browser.js`

Browser-only bridge:

- `sanitizeHtml()` — a defense-in-depth string filter that removes executable and navigating markup while preserving declarative shadow DOM.
- `collectModel()` — walks real shadow roots, reads `assignedElements()` and `assignedNodes({ flatten: true })`, and returns descriptors.

`DOMParser` cannot preserve declarative shadow roots, so the sanitizer operates on the raw string. Isolation is provided primarily by the iframe sandbox and CSP, not by the string filter.

### `src/app.js`

UI rendering and orchestration. Every dynamic value is inserted with `textContent`.

## Trust boundary

```
Parent app ── sanitized srcdoc ──► iframe
  trusted code                    sandbox="allow-same-origin"
                                  no allow-scripts
                                  CSP default-src 'none'
                                  CSP script-src 'none'
```

`allow-same-origin` is required to read the composed tree. Adding `allow-scripts` would let pasted markup escape the isolation model and must not be done.

## Determinism

- Descriptor IDs are assigned from element IDs where available and stable generated IDs otherwise.
- Flattened nodes are counted as elements only; whitespace text nodes are ignored.
- Diagnostics are sorted by severity and de-duplicated by code, host, slot, child, and message.

## Known limits

- Closed shadow roots are opaque by specification; the tool reports the condition, not the contents.
- Scripts are blocked, so imperative slot assignment is not replayed.
- The tool explains assignment, not CSS styling or layout of the composed result.
