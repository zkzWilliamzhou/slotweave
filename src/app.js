import { SAMPLES, analyzeSlotModel, buildReport, getSample } from './engine.js';
import { collectModel, sanitizeHtml } from './browser.js';

const els = {
  sample: document.querySelector('#sample-select'),
  description: document.querySelector('#sample-description'),
  input: document.querySelector('#html-input'),
  inspect: document.querySelector('#inspect-button'),
  emptyInspect: document.querySelector('#empty-inspect'),
  reset: document.querySelector('#reset-button'),
  copy: document.querySelector('#copy-report'),
  stats: document.querySelector('#stats'),
  status: document.querySelector('#status'),
  hostList: document.querySelector('#host-list'),
  frame: document.querySelector('#preview-frame'),
  diagnostics: document.querySelector('#diagnostics-list'),
  count: document.querySelector('#diagnostic-count'),
  filters: [...document.querySelectorAll('.filter')],
  method: document.querySelector('#method-button'),
  dialog: document.querySelector('#method-dialog'),
  closeDialog: document.querySelector('#close-method'),
};

const state = {
  sampleId: SAMPLES[0].id,
  analysis: null,
  report: '',
  filter: 'all',
  lastFocused: null,
};

function setStatus(text, kind = '') {
  els.status.textContent = text;
  els.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function loadSample(id, { focus = false } = {}) {
  const sample = getSample(id);
  state.sampleId = sample.id;
  els.sample.value = sample.id;
  els.input.value = sample.html;
  els.description.textContent = sample.description;
  if (focus) {
    els.input.focus();
    els.input.setSelectionRange(0, 0);
  }
}

function renderStats(analysis) {
  const issues = analysis.counts.error + analysis.counts.warning;
  const values = [
    [String(analysis.hosts.length), 'hosts'],
    [String(analysis.slots), 'slots'],
    [String(analysis.assignments), 'assigned'],
    [String(issues), 'issues'],
  ];
  els.stats.innerHTML = '';
  for (const [value, label] of values) {
    const span = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = value;
    span.append(strong, document.createTextNode(` ${label}`));
    els.stats.append(span);
  }
}

function chip(text, kind = '') {
  const span = document.createElement('span');
  span.className = `chip${kind ? ` ${kind}` : ''}`;
  span.textContent = text;
  return span;
}

function nodeCard({ title, slotLabel, text, meta, kind = '' }) {
  const node = document.createElement('div');
  node.className = `node${kind ? ` ${kind}` : ''}`;
  const line = document.createElement('div');
  line.className = 'node-line';
  const name = document.createElement('span');
  name.className = 'node-name';
  name.textContent = title;
  line.append(name);
  if (slotLabel !== undefined) {
    const slot = document.createElement('span');
    slot.className = `node-slot${kind === 'orphan' ? ' orphan' : ''}`;
    slot.textContent = slotLabel;
    line.append(slot);
  }
  if (meta) {
    const metaEl = document.createElement('span');
    metaEl.className = 'node-meta';
    metaEl.textContent = meta;
    line.append(metaEl);
  }
  node.append(line);
  if (text) {
    const textEl = document.createElement('span');
    textEl.className = 'node-text';
    textEl.textContent = text;
    textEl.title = text;
    node.append(textEl);
  }
  return node;
}

function renderHosts(analysis) {
  els.hostList.innerHTML = '';
  if (!analysis.hosts.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-stage';
    const h = document.createElement('h3');
    h.textContent = 'No open shadow roots';
    const p = document.createElement('p');
    p.textContent = 'Add a declarative shadow root with <template shadowrootmode="open"> and inspect again.';
    els.hostList.append(empty);
    empty.append(h, p);
    return;
  }

  for (const host of analysis.hosts) {
    const card = document.createElement('article');
    card.className = 'host-card';
    const header = document.createElement('header');
    header.className = 'host-header';
    const title = document.createElement('div');
    title.className = 'host-title';
    const tag = document.createElement('strong');
    tag.textContent = `<${host.tag.toLowerCase()}>`;
    const id = document.createElement('span');
    id.textContent = `#${host.id}`;
    title.append(tag, id);
    const mode = document.createElement('span');
    mode.className = `mode-badge${host.mode === 'closed' ? ' closed' : ''}`;
    mode.textContent = `${host.mode} root${host.manualSlotAssignment ? ' · manual' : ''}`;
    header.append(title, mode);

    const grid = document.createElement('div');
    grid.className = 'map-grid';
    const lightColumn = document.createElement('div');
    lightColumn.className = 'map-column';
    const lightHeading = document.createElement('h4');
    lightHeading.textContent = `Light DOM · ${host.lightChildren.length}`;
    const lightList = document.createElement('div');
    lightList.className = 'node-list';
    for (const child of host.lightChildren) {
      const orphan = analysis.diagnostics.some((item) => item.child === child.id && ['UNMATCHED_SLOT', 'ORPHAN_LIGHT_CHILD'].includes(item.code));
      lightList.append(nodeCard({
        title: `<${child.tag.toLowerCase()}>`,
        slotLabel: child.slot ? `slot="${child.slot}"` : 'no slot attr',
        text: child.text,
        kind: orphan ? 'orphan' : '',
      }));
    }
    if (!host.lightChildren.length) {
      const none = document.createElement('div');
      none.className = 'no-items';
      none.textContent = 'No light children.';
      lightList.append(none);
    }
    lightColumn.append(lightHeading, lightList);

    const thread = document.createElement('div');
    thread.className = 'thread';
    thread.setAttribute('aria-hidden', 'true');
    thread.textContent = '⇢';

    const slotColumn = document.createElement('div');
    slotColumn.className = 'map-column';
    const slotHeading = document.createElement('h4');
    slotHeading.textContent = `Shadow slots · ${host.slots.length}`;
    const slotList = document.createElement('div');
    slotList.className = 'node-list';
    for (const slot of host.slots) {
      const assigned = slot.assigned || [];
      const fallback = String(slot.fallback || '').trim();
      const nested = (slot.flattened || []).length > assigned.length;
      const cardNode = nodeCard({
        title: `<slot name="${slot.name || ''}">`,
        slotLabel: undefined,
        text: assigned.length ? '' : (fallback || 'renders nothing'),
        kind: !assigned.length ? (fallback ? 'fallback' : 'orphan') : '',
      });
      const meta = document.createElement('span');
      meta.className = 'node-meta';
      if (assigned.length) {
        meta.append(chip(`${assigned.length} assigned`));
        for (const childId of assigned) {
          const child = host.lightChildren.find((item) => item.id === childId);
          meta.append(chip(child ? `<${child.tag.toLowerCase()}>` : childId));
        }
      } else if (fallback) {
        meta.append(chip('fallback', 'fallback'));
      } else {
        meta.append(chip('empty', 'empty'));
      }
      if (nested) meta.append(chip('flattened', 'nested'));
      cardNode.append(meta);
      slotList.append(cardNode);
    }
    if (!host.slots.length) {
      const none = document.createElement('div');
      none.className = 'no-items';
      none.textContent = host.mode === 'closed'
        ? 'Closed root: the browser hides its contents.'
        : 'No slots in this shadow root.';
      slotList.append(none);
    }
    slotColumn.append(slotHeading, slotList);

    grid.append(lightColumn, thread, slotColumn);
    card.append(header, grid);
    els.hostList.append(card);
  }
}

function renderDiagnostics() {
  const all = state.analysis?.diagnostics || [];
  const filtered = state.filter === 'all' ? all : all.filter((item) => item.severity === state.filter);
  els.count.textContent = String(all.length);
  els.diagnostics.innerHTML = '';
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-diagnostics';
    const p = document.createElement('p');
    p.textContent = all.length ? `No ${state.filter} findings.` : 'No findings. Every light child has a slot destination.';
    empty.append(p);
    els.diagnostics.append(empty);
    return;
  }
  for (const item of filtered) {
    const card = document.createElement('div');
    card.className = `diagnostic ${item.severity}`;
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'body';
    const meta = document.createElement('div');
    meta.className = 'meta';
    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = item.code;
    const severity = document.createElement('span');
    severity.className = 'severity';
    severity.textContent = item.severity;
    meta.append(code, severity);
    const title = document.createElement('h3');
    title.textContent = item.title || item.code;
    const message = document.createElement('p');
    message.textContent = item.message || item.help || '';
    body.append(meta, title, message);
    card.append(bar, body);
    els.diagnostics.append(card);
  }
}

function setFrame(html) {
  const loaded = new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    els.frame.addEventListener('load', done, { once: true });
    setTimeout(done, 1500);
  });
  els.frame.srcdoc = sanitizeHtml(html);
  return loaded;
}

async function inspect() {
  try {
    setStatus('Rendering the composed document…', 'busy');
    const loaded = setFrame(els.input.value);
    await loaded;
    const doc = els.frame.contentDocument;
    if (!doc) throw new Error('The preview frame is not available.');
    const model = collectModel(doc);
    const analysis = analyzeSlotModel(model);
    state.analysis = analysis;
    state.report = buildReport(analysis);
    renderStats(analysis);
    renderHosts(analysis);
    renderDiagnostics();
    setStatus(`Inspected ${analysis.hosts.length} host${analysis.hosts.length === 1 ? '' : 's'} · ${analysis.assignments} assignment${analysis.assignments === 1 ? '' : 's'}`);
  } catch (error) {
    setStatus(error.message || 'The document could not be inspected.', 'error');
  }
}

function openMethod(event) {
  state.lastFocused = event.currentTarget;
  els.dialog.showModal();
  els.closeDialog.focus();
}

function closeMethod() {
  els.dialog.close();
  state.lastFocused?.focus();
}

function copyReport() {
  if (!state.report) {
    setStatus('Inspect a document before copying a report.', 'error');
    return;
  }
  navigator.clipboard?.writeText(state.report).then(() => {
    setStatus('Report copied as Markdown.');
  }).catch(() => {
    const blob = new Blob([state.report], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'slotweave-report.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Clipboard blocked; downloaded the report.');
  });
}

for (const sample of SAMPLES) {
  const option = document.createElement('option');
  option.value = sample.id;
  option.textContent = sample.name;
  els.sample.append(option);
}

els.sample.addEventListener('change', () => {
  loadSample(els.sample.value);
  inspect();
});
els.input.addEventListener('input', () => {
  state.sampleId = null;
});
els.inspect.addEventListener('click', inspect);
els.emptyInspect.addEventListener('click', inspect);
els.reset.addEventListener('click', () => {
  loadSample(state.sampleId || SAMPLES[0].id);
  inspect();
});
els.copy.addEventListener('click', copyReport);
els.method.addEventListener('click', openMethod);
els.closeDialog.addEventListener('click', closeMethod);
els.dialog.addEventListener('close', () => state.lastFocused?.focus());
els.dialog.addEventListener('click', (event) => {
  if (event.target === els.dialog) closeMethod();
});
for (const filter of els.filters) {
  filter.addEventListener('click', () => {
    state.filter = filter.dataset.filter;
    for (const button of els.filters) {
      const active = button === filter;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    renderDiagnostics();
  });
}
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    inspect();
  }
});

loadSample(SAMPLES[0].id);
inspect();
window.__slotweave = { inspect, state };
