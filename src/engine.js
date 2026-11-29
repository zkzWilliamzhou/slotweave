/**
 * Slotweave engine — shadow DOM slot assignment analysis on plain descriptors.
 *
 * The browser layer converts a real shadow tree into descriptors; this module
 * stays DOM-free so every rule can be tested in Node.
 */

const RULE_CATALOG = {
  HOST_COUNT: { severity: 'info', title: 'Hosts inspected', help: 'Number of shadow hosts in the document.' },
  SLOT_COUNT: { severity: 'info', title: 'Slots inspected', help: 'Number of slot elements found in all readable shadow roots.' },
  ASSIGNMENT_COUNT: { severity: 'info', title: 'Assignments', help: 'Number of light-DOM children assigned to a slot.' },
  DUPLICATE_SLOT_NAME: { severity: 'error', title: 'Duplicate slot name', help: 'Several slots share a name. Light-DOM children are assigned to the first matching slot in tree order.' },
  MULTIPLE_DEFAULT_SLOTS: { severity: 'warning', title: 'Multiple default slots', help: 'More than one unnamed slot exists. The first one receives unassigned children.' },
  UNMATCHED_SLOT: { severity: 'warning', title: 'Child targets a missing slot', help: 'A light-DOM child names a slot that does not exist in the shadow root.' },
  ORPHAN_LIGHT_CHILD: { severity: 'warning', title: 'Light child is not rendered', help: 'The child has no matching slot and no default slot, so it never appears in the composed tree.' },
  NO_SLOT_TARGET: { severity: 'warning', title: 'Shadow root has no slot', help: 'The shadow root contains no slot, so light children cannot be inserted.' },
  EMPTY_SLOT: { severity: 'info', title: 'Slot has no assigned content', help: 'The slot renders its fallback content, if any.' },
  FALLBACK_USED: { severity: 'info', title: 'Fallback content renders', help: 'The slot has no assigned node, so its fallback children are displayed.' },
  FLATTEN_MISMATCH: { severity: 'warning', title: 'Flattened tree differs from assignment', help: 'An assigned node is itself a slot. The flattened tree resolves further than the direct assignment.' },
  NESTED_SLOT: { severity: 'info', title: 'Nested slot chain', help: 'A slot is assigned into another slot. Follow the flattened chain to see the final node.' },
  MANUAL_ASSIGNMENT: { severity: 'info', title: 'Manual slot assignment', help: 'The host uses manual slot assignment; CSS slot rules do not decide the result.' },
  CLOSED_ROOT_UNINSPECTABLE: { severity: 'warning', title: 'Closed shadow root', help: 'JavaScript cannot inspect a closed shadow root. Slotweave can only report that it exists.' },
  SLOT_NAME_TYPO: { severity: 'warning', title: 'Possible slot name typo', help: 'A slot name differs from an unmatched child name by a small edit. Check the spelling.' },
  SHADOW_HOST_WITHOUT_ROOT: { severity: 'warning', title: 'Template is not attached', help: 'A shadowrootmode template was found on a host with no readable shadow root.' },
};

export function diagnostic(code, fields = {}) {
  const rule = RULE_CATALOG[code] || { severity: 'info', title: code, help: '' };
  return {
    code,
    severity: fields.severity || rule.severity,
    title: fields.title || rule.title,
    message: fields.message || rule.help,
    help: rule.help,
    ...fields,
  };
}

function editDistance(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const old = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = old;
    }
  }
  return prev[b.length];
}

/**
 * Analyze a serializable shadow-DOM model.
 *
 * host: {
 *   id, tag, mode: 'open'|'closed'|'unknown',
 *   lightChildren: [{ id, tag, slot, text }],
 *   slots: [{ name, fallback, assigned: [id], flattened: [id], assignedFromHost: bool }],
 *   unattachedTemplate: bool
 * }
 */
export function analyzeSlotModel(model) {
  const hosts = Array.isArray(model?.hosts) ? model.hosts : [];
  const diagnostics = [];
  const edges = [];
  let slotCount = 0;
  let assignmentCount = 0;

  diagnostics.push(diagnostic('HOST_COUNT', { message: `${hosts.length} shadow host${hosts.length === 1 ? '' : 's'} found.`, count: hosts.length }));

  for (const host of hosts) {
    const slots = Array.isArray(host.slots) ? host.slots : [];
    const children = Array.isArray(host.lightChildren) ? host.lightChildren : [];
    const names = slots.map((slot) => slot.name || '');
    slotCount += slots.length;

    if (host.mode === 'closed') {
      diagnostics.push(diagnostic('CLOSED_ROOT_UNINSPECTABLE', {
        host: host.id,
        message: `<${host.tag}> uses a closed shadow root; its slots cannot be read.`,
      }));
    }
    if (host.unattachedTemplate) {
      diagnostics.push(diagnostic('SHADOW_HOST_WITHOUT_ROOT', {
        host: host.id,
        message: `<${host.tag}> contains an unattached shadowrootmode template.`,
      }));
    }
    if (host.manualSlotAssignment) {
      diagnostics.push(diagnostic('MANUAL_ASSIGNMENT', {
        host: host.id,
        message: `<${host.tag}> uses manual slot assignment.`,
      }));
    }

    const nameCounts = names.reduce((acc, name) => {
      acc[name] = (acc[name] || 0) + 1;
      return acc;
    }, {});
    for (const [name, count] of Object.entries(nameCounts)) {
      if (count > 1) {
        diagnostics.push(diagnostic('DUPLICATE_SLOT_NAME', {
          host: host.id,
          name,
          message: `<${host.tag}> has ${count} slots named ${name || '(default)'}.`,
        }));
      }
    }
    const defaults = names.filter((name) => !name).length;
    if (defaults > 1) {
      diagnostics.push(diagnostic('MULTIPLE_DEFAULT_SLOTS', {
        host: host.id,
        message: `<${host.tag}> has ${defaults} unnamed slots.`,
      }));
    }
    if (!slots.length && children.length && host.mode === 'open') {
      diagnostics.push(diagnostic('NO_SLOT_TARGET', {
        host: host.id,
        message: `<${host.tag}> has ${children.length} light children but no slot.`,
      }));
    }

    for (const slot of slots) {
      const assigned = Array.isArray(slot.assigned) ? slot.assigned : [];
      const flattened = Array.isArray(slot.flattened) ? slot.flattened : [];
      assignmentCount += assigned.length;
      for (const childId of assigned) {
        edges.push({ from: childId, to: `${host.id}:${slot.name || '(default)'}`, kind: 'assigned' });
      }
      if (!assigned.length) {
        const fallback = String(slot.fallback || '').trim();
        diagnostics.push(diagnostic(fallback ? 'FALLBACK_USED' : 'EMPTY_SLOT', {
          host: host.id,
          slot: slot.name,
          message: `<${host.tag}> slot ${slot.name ? `"${slot.name}"` : '(default)'} renders ${fallback ? 'fallback content' : 'nothing'}.`,
        }));
      }
      if (assigned.length && flattened.length > assigned.length) {
        diagnostics.push(diagnostic('FLATTEN_MISMATCH', {
          host: host.id,
          slot: slot.name,
          message: `<${host.tag}> slot ${slot.name || '(default)'} has ${assigned.length} direct assignment${assigned.length === 1 ? '' : 's'} but ${flattened.length} flattened node${flattened.length === 1 ? '' : 's'}.`,
        }));
      }
      if (assigned.some((childId) => flattened.includes(`slot:${childId}`))) {
        diagnostics.push(diagnostic('NESTED_SLOT', {
          host: host.id,
          slot: slot.name,
          message: `<${host.tag}> slot ${slot.name || '(default)'} forwards into another slot.`,
        }));
      }
    }

    for (const child of children) {
      const target = child.slot || '';
      const hasTarget = names.includes(target);
      if (target && !hasTarget) {
        const near = names
          .filter((name) => name && editDistance(name, target) <= 2)
          .sort((a, b) => editDistance(a, target) - editDistance(b, target))[0];
        if (near) {
          diagnostics.push(diagnostic('SLOT_NAME_TYPO', {
            host: host.id,
            child: child.id,
            message: `<${child.tag}> targets "${target}", which is close to "${near}".`,
          }));
        }
        diagnostics.push(diagnostic('UNMATCHED_SLOT', {
          host: host.id,
          child: child.id,
          slot: target,
          message: `<${child.tag} slot="${target}"> has no matching slot in <${host.tag}>.`,
        }));
        edges.push({ from: child.id, to: `${host.id}:orphan`, kind: 'unmatched' });
      } else if (!target && !names.includes('') && host.mode === 'open') {
        diagnostics.push(diagnostic('ORPHAN_LIGHT_CHILD', {
          host: host.id,
          child: child.id,
          message: `<${child.tag}> has no slot attribute and <${host.tag}> has no default slot.`,
        }));
        edges.push({ from: child.id, to: `${host.id}:orphan`, kind: 'unmatched' });
      }
    }
  }

  diagnostics.push(diagnostic('SLOT_COUNT', { message: `${slotCount} slot${slotCount === 1 ? '' : 's'} found.`, count: slotCount }));
  diagnostics.push(diagnostic('ASSIGNMENT_COUNT', { message: `${assignmentCount} direct assignment${assignmentCount === 1 ? '' : 's'} found.`, count: assignmentCount }));

  const unique = [];
  const seen = new Set();
  for (const item of diagnostics) {
    const key = `${item.code}|${item.host}|${item.slot}|${item.child}|${item.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  unique.sort((a, b) => ({ error: 0, warning: 1, info: 2 }[a.severity] ?? 3) - ({ error: 0, warning: 1, info: 2 }[b.severity] ?? 3));

  return {
    hosts,
    slots: slotCount,
    assignments: assignmentCount,
    edges,
    counts: unique.reduce((acc, item) => {
      acc[item.severity] = (acc[item.severity] || 0) + 1;
      return acc;
    }, { error: 0, warning: 0, info: 0 }),
    diagnostics: unique,
  };
}

export function buildReport(analysis) {
  const lines = [];
  lines.push('# Slotweave assignment report');
  lines.push('');
  lines.push(`Hosts: ${analysis.hosts.length}`);
  lines.push(`Slots: ${analysis.slots}`);
  lines.push(`Direct assignments: ${analysis.assignments}`);
  lines.push('');
  for (const item of analysis.diagnostics) {
    lines.push(`- [${item.severity}] ${item.code}: ${item.message}`);
  }
  lines.push('');
  lines.push('Generated locally by Slotweave. Closed shadow roots cannot be inspected by design.');
  return lines.join('\n');
}

const cardHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Card component</title></head>
<body>
<my-card id="card">
  <template shadowrootmode="open">
    <style>
      :host { display:block; max-width:32rem; border:1px solid #d8d2c6; border-radius:10px; overflow:hidden; background:#fffdf8; font:14px/1.5 system-ui; }
      .head { padding:14px 18px; border-bottom:1px solid #e6dfd4; background:#f4efe6; }
      .body { padding:16px 18px; }
      ::slotted(h2) { margin:0; font:600 20px Georgia,serif; }
    </style>
    <header class="head"><slot name="title">Untitled card</slot></header>
    <div class="body"><slot></slot></div>
  </template>
  <h2 slot="title">Shipping update</h2>
  <p>Your order left the warehouse at 09:40. The predicted delivery window is unchanged.</p>
  <p><a href="#details">View details</a></p>
</my-card>
</body>
</html>`;

const cardModel = {
  hosts: [{
    id: 'card',
    tag: 'my-card',
    mode: 'open',
    lightChildren: [
      { id: 'card:h2', tag: 'H2', slot: 'title', text: 'Shipping update' },
      { id: 'card:p1', tag: 'P', slot: '', text: 'Your order left the warehouse' },
      { id: 'card:p2', tag: 'P', slot: '', text: 'View details' },
    ],
    slots: [
      { name: 'title', fallback: 'Untitled card', assigned: ['card:h2'], flattened: ['card:h2'] },
      { name: '', fallback: '', assigned: ['card:p1', 'card:p2'], flattened: ['card:p1', 'card:p2'] },
    ],
  }],
};

const nestedHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Nested slots</title></head>
<body>
<my-shell id="shell">
  <template shadowrootmode="open">
    <style>:host{display:block;font:14px/1.5 system-ui;max-width:34rem;border:1px solid #ddd;border-radius:10px;padding:16px;background:#fffdf8} header{border-bottom:1px solid #eee;padding-bottom:8px;margin-bottom:10px}</style>
    <header><slot name="heading">Default heading</slot></header>
    <slot></slot>
  </template>
  <my-panel slot="body" id="panel">
    <template shadowrootmode="open">
      <style>:host{display:block;border-left:3px solid #2f6b58;padding-left:12px;margin:8px 0}</style>
      <slot name="panel-title"></slot>
      <slot></slot>
    </template>
    <strong slot="panel-title">Panel title</strong>
    <p>Panel content through two slot layers.</p>
  </my-panel>
  <span slot="heading">Page heading</span>
</my-shell>
</body>
</html>`;

const nestedModel = {
  hosts: [
    {
      id: 'shell',
      tag: 'my-shell',
      mode: 'open',
      lightChildren: [
        { id: 'shell:panel', tag: 'MY-PANEL', slot: 'body', text: '' },
        { id: 'shell:span', tag: 'SPAN', slot: 'heading', text: 'Page heading' },
      ],
      slots: [
        { name: 'heading', fallback: 'Default heading', assigned: ['shell:span'], flattened: ['shell:span'] },
        { name: '', fallback: '', assigned: ['shell:panel'], flattened: ['shell:panel'] },
      ],
    },
    {
      id: 'panel',
      tag: 'my-panel',
      mode: 'open',
      lightChildren: [
        { id: 'panel:strong', tag: 'STRONG', slot: 'panel-title', text: 'Panel title' },
        { id: 'panel:p', tag: 'P', slot: '', text: 'Panel content' },
      ],
      slots: [
        { name: 'panel-title', fallback: '', assigned: ['panel:strong'], flattened: ['panel:strong'] },
        { name: '', fallback: '', assigned: ['panel:p'], flattened: ['panel:p'] },
      ],
    },
  ],
};

const orphanHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Orphan content</title></head>
<body>
<my-widget id="widget">
  <template shadowrootmode="open">
    <style>:host{display:block;font:14px/1.5 system-ui;max-width:32rem;padding:16px;border:1px solid #ddd;background:#fffdf8}.bad{color:#a33}</style>
    <h2><slot name="ttile">Fallback title</slot></h2>
    <slot name="ttile"></slot>
    <p><slot name="footer">No footer provided</slot></p>
  </template>
  <span slot="title">Correctly spelled title</span>
  <p>This paragraph has no default slot to land in.</p>
  <em slot="note">An unmatched note.</em>
</my-widget>
</body>
</html>`;

const orphanModel = {
  hosts: [{
    id: 'widget',
    tag: 'my-widget',
    mode: 'open',
    lightChildren: [
      { id: 'widget:span', tag: 'SPAN', slot: 'title', text: 'Correctly spelled title' },
      { id: 'widget:p', tag: 'P', slot: '', text: 'no default slot' },
      { id: 'widget:em', tag: 'EM', slot: 'note', text: 'unmatched note' },
    ],
    slots: [
      { name: 'ttile', fallback: 'Fallback title', assigned: [], flattened: [] },
      { name: 'ttile', fallback: '', assigned: [], flattened: [] },
      { name: 'footer', fallback: 'No footer provided', assigned: [], flattened: [] },
    ],
  }],
};

const closedHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Closed root</title></head>
<body>
<my-secret id="secret">
  <template shadowrootmode="closed">
    <style>:host{display:block;font:14px/1.5 system-ui;padding:16px;border:1px solid #ddd;background:#fffdf8}</style>
    <slot name="label"></slot>
  </template>
  <b slot="label">Visible content</b>
</my-secret>
</body>
</html>`;

const closedModel = {
  hosts: [{
    id: 'secret',
    tag: 'my-secret',
    mode: 'closed',
    lightChildren: [{ id: 'secret:b', tag: 'B', slot: 'label', text: 'Visible content' }],
    slots: [],
  }],
};

const emptyHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Empty slots</title></head>
<body>
<my-empty id="empty">
  <template shadowrootmode="open">
    <style>:host{display:block;font:14px/1.5 system-ui;padding:16px;border:1px solid #ddd;background:#fffdf8}</style>
    <div><slot name="one">First fallback</slot></div>
    <div><slot name="two"></slot></div>
  </template>
</my-empty>
</body>
</html>`;

const emptyModel = {
  hosts: [{
    id: 'empty',
    tag: 'my-empty',
    mode: 'open',
    lightChildren: [],
    slots: [
      { name: 'one', fallback: 'First fallback', assigned: [], flattened: [] },
      { name: 'two', fallback: '', assigned: [], flattened: [] },
    ],
  }],
};

export const SAMPLES = [
  { id: 'card', name: 'Card component', description: 'A named title slot and a default slot, with all children assigned.', html: cardHtml, model: cardModel },
  { id: 'nested', name: 'Nested slots', description: 'Two nested shadow hosts with a slot forwarded through a child component.', html: nestedHtml, model: nestedModel },
  { id: 'orphan', name: 'Orphan content', description: 'A typo in a slot name, duplicate slots, and children with nowhere to go.', html: orphanHtml, model: orphanModel },
  { id: 'closed', name: 'Closed root', description: 'A declarative closed shadow root that the platform deliberately hides.', html: closedHtml, model: closedModel },
  { id: 'empty', name: 'Fallbacks', description: 'Slots with no assigned content, one with fallback text and one with none.', html: emptyHtml, model: emptyModel },
];

export function getSample(id) {
  return SAMPLES.find((sample) => sample.id === id) || SAMPLES[0];
}
