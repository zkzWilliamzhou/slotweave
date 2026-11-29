# Slotweave

**A shadow DOM slot inspector that shows why a light-DOM node landed in a slot — or nowhere at all.**

Slotweave renders declarative shadow DOM in a sandboxed frame, reads the real slot assignment graph, and draws the relationship between light children, named slots, default slots, fallbacks, and nested slot chains.

![Slotweave assignment map](docs/evidence/slotweave-desktop.png)

## Quick start

```bash
npm install
npm start
# open http://127.0.0.1:4175/
```

No framework, no build step, no account. Plain HTML, CSS, and ES modules.

## Input

Paste a document using declarative shadow DOM:

```html
<my-card>
  <template shadowrootmode="open">
    <header><slot name="title">Untitled</slot></header>
    <slot></slot>
  </template>
  <h2 slot="title">Shipping update</h2>
  <p>Delivered through the default slot.</p>
</my-card>
```

The browser parses the template into a real shadow root. Slotweave reads it with `slot.assignedElements()` and `slot.assignedNodes({ flatten: true })`.

## What it finds

- `DUPLICATE_SLOT_NAME` — several slots share a name; only the first receives children.
- `MULTIPLE_DEFAULT_SLOTS` — more than one unnamed slot; only the first is used.
- `UNMATCHED_SLOT` — a child targets a slot that does not exist.
- `SLOT_NAME_TYPO` — the target name is one or two edits from an existing slot name.
- `ORPHAN_LIGHT_CHILD` — a child has no slot destination and never renders.
- `NO_SLOT_TARGET` — a shadow root has children but no slot.
- `EMPTY_SLOT` / `FALLBACK_USED` — a slot has no assigned content.
- `FLATTEN_MISMATCH` / `NESTED_SLOT` — the flattened tree resolves beyond direct assignment.
- `MANUAL_ASSIGNMENT` — the host uses `slotAssignment = 'manual'`.
- `CLOSED_ROOT_UNINSPECTABLE` — the platform hides a closed shadow root by design.

Info findings report host, slot, and assignment counts.

## Samples

- **Card component** — a correct named slot and default slot.
- **Nested slots** — two shadow hosts with a slot forwarded into a child component.
- **Orphan content** — a typo, duplicate slots, and children with nowhere to go.
- **Closed root** — a declarative closed shadow root the tool cannot read.
- **Fallbacks** — empty slots with and without fallback text.

## Honest limits

- A genuinely closed shadow root cannot be inspected. JavaScript is forbidden from reading it. The tool reports the condition instead of guessing.
- The preview blocks scripts, so imperative slot assignment from application code is not reproduced. Manual assignment is reported when the DOM exposes it.
- The composed preview shows the result, but Slotweave does not evaluate visual styling beyond the slot relationship.
- Declarative shadow DOM requires a browser that implements `<template shadowrootmode>`. Current Chrome, Edge, Safari, and Firefox releases do.

## Security

- The preview iframe uses `sandbox="allow-same-origin"` without `allow-scripts`.
- A CSP blocks scripts, network connections, frames, remote fonts, and remote media.
- A defense-in-depth string filter removes scripts, inline event handlers, meta refresh, forms, remote stylesheets, and remote images before the document is rendered.
- Declarative shadow DOM is preserved because `DOMParser` does not retain shadow roots; the filter operates on the raw markup instead.
- No markup is uploaded. All dynamic UI text uses `textContent`.

## Development

```bash
npm test              # 16 engine tests
npm run test:browser  # Chrome live-shadow-DOM, security, accessibility, responsive checks
```

## License

MIT. See [LICENSE](LICENSE).
