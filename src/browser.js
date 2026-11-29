/**
 * Browser helpers for Slotweave.
 *
 * Declarative shadow DOM is not preserved by DOMParser, so the preview uses a
 * string-level defense-in-depth filter and relies on the iframe sandbox + CSP
 * as the real isolation boundary.
 */

export function sanitizeHtml(raw) {
  let html = String(raw || '');
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  html = html.replace(/<script\b[^>]*\/?>/gi, '');
  html = html.replace(/<(iframe|object|embed|base|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  html = html.replace(/<(iframe|object|embed|base|form)\b[^>]*\/?>/gi, '');
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '');
  html = html.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/<link\b[^>]*rel\s*=\s*["']?[^>]*stylesheet[^>]*>/gi, '');
  html = html.replace(/<img\b[^>]*src\s*=\s*["']?(?:https?:)?\/\/[^>]*>/gi, '');

  // Closed roots cannot be inspected. For this tool, present them as open with
  // a marker comment so the diagnostic can still name the condition.
  html = html.replace(/<template\b([^>]*)\bshadowrootmode\s*=\s*["']closed["']([^>]*)>/gi,
    (_match, before, after) => `<template${before}shadowrootmode="open"${after}><!-- slotweave:closed-root -->`);

  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data:; frame-src \'none\'; connect-src \'none\'; script-src \'none\'">';
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (match) => `${match}${csp}`);
  else html = csp + html;
  return html;
}

function idFor(node, hostId, index) {
  if (!node) return `${hostId}:unknown-${index}`;
  if (node.id) return node.id;
  const existing = node.getAttribute?.('data-sw-id');
  if (existing) return existing;
  const id = `${hostId}:${node.nodeName.toLowerCase()}-${index}`;
  node.setAttribute?.('data-sw-id', id);
  return id;
}

function fallbackText(slot) {
  const nodes = [...(slot.childNodes || [])].filter((node) => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE);
  return nodes.map((node) => node.textContent || '').join('').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/**
 * Convert the live shadow trees in an iframe document into plain descriptors.
 */
export function collectModel(doc) {
  const hosts = [];
  const elements = [...doc.querySelectorAll('*')];
  let hostIndex = 0;

  for (const element of elements) {
    const root = element.shadowRoot;
    if (!root) continue;
    hostIndex += 1;
    const hostId = element.id || `host-${hostIndex}`;
    if (!element.id) element.id = hostId;
    const closed = [...root.childNodes].some((node) => node.nodeType === Node.COMMENT_NODE && /slotweave:closed-root/.test(node.nodeData || node.textContent || ''));

    const lightChildren = [...element.children].map((child, index) => ({
      id: idFor(child, hostId, index),
      tag: child.tagName,
      slot: child.getAttribute('slot') || '',
      text: (child.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100),
    }));

    const slots = [...root.querySelectorAll('slot')].map((slot, index) => {
      const id = idFor(slot, hostId, `slot-${index}`);
      const assigned = slot.assignedElements().map((node, i) => idFor(node, hostId, `assigned-${index}-${i}`));
      const flattened = slot.assignedNodes({ flatten: true }).filter((node) => node.nodeType === Node.ELEMENT_NODE).map((node, i) => {
        const nodeId = idFor(node, hostId, `flat-${index}-${i}`);
        return node.nodeName === 'SLOT' ? `slot:${nodeId}` : nodeId;
      });
      return {
        id,
        name: slot.name || '',
        fallback: fallbackText(slot),
        assigned,
        flattened,
        assignedFromHost: false,
      };
    });

    hosts.push({
      id: hostId,
      tag: element.tagName,
      mode: closed ? 'closed' : 'open',
      manualSlotAssignment: element.slotAssignment === 'manual',
      lightChildren,
      slots,
    });
  }

  return { hosts };
}
