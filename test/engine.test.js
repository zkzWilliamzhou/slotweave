import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES, analyzeSlotModel, buildReport, getSample } from '../src/engine.js';

const model = (id) => getSample(id).model;
const codes = (analysis) => analysis.diagnostics.map((item) => item.code);

test('card component has two slots and three assignments with no issues', () => {
  const analysis = analyzeSlotModel(model('card'));
  assert.equal(analysis.hosts.length, 1);
  assert.equal(analysis.slots, 2);
  assert.equal(analysis.assignments, 3);
  assert.equal(analysis.counts.error + analysis.counts.warning, 0);
  assert.equal(analysis.edges.length, 3);
});

test('nested sample analyzes two hosts independently', () => {
  const analysis = analyzeSlotModel(model('nested'));
  assert.equal(analysis.hosts.length, 2);
  assert.equal(analysis.slots, 4);
  assert.equal(analysis.assignments, 4);
  assert.equal(analysis.counts.error, 0);
});

test('orphan sample reports duplicate slot names', () => {
  const analysis = analyzeSlotModel(model('orphan'));
  assert.ok(codes(analysis).includes('DUPLICATE_SLOT_NAME'));
});

test('orphan sample reports an unmatched slot and a likely typo', () => {
  const analysis = analyzeSlotModel(model('orphan'));
  assert.ok(codes(analysis).includes('UNMATCHED_SLOT'));
  assert.ok(codes(analysis).includes('SLOT_NAME_TYPO'));
  const typo = analysis.diagnostics.find((item) => item.code === 'SLOT_NAME_TYPO');
  assert.match(typo.message, /ttile/);
});

test('orphan sample reports children with no default slot', () => {
  const analysis = analyzeSlotModel(model('orphan'));
  assert.ok(codes(analysis).includes('ORPHAN_LIGHT_CHILD'));
  assert.ok(analysis.edges.some((edge) => edge.kind === 'unmatched'));
});

test('closed root is reported without pretending it was inspected', () => {
  const analysis = analyzeSlotModel(model('closed'));
  assert.ok(codes(analysis).includes('CLOSED_ROOT_UNINSPECTABLE'));
  assert.equal(analysis.slots, 0);
});

test('fallback and empty slots are distinguished', () => {
  const analysis = analyzeSlotModel(model('empty'));
  assert.ok(codes(analysis).includes('FALLBACK_USED'));
  assert.ok(codes(analysis).includes('EMPTY_SLOT'));
});

test('multiple default slots are reported', () => {
  const analysis = analyzeSlotModel({
    hosts: [{
      id: 'h', tag: 'x-a', mode: 'open',
      lightChildren: [{ id: 'c', tag: 'P', slot: '', text: 'x' }],
      slots: [{ name: '', fallback: '', assigned: [], flattened: [] }, { name: '', fallback: '', assigned: [], flattened: [] }],
    }],
  });
  assert.ok(codes(analysis).includes('MULTIPLE_DEFAULT_SLOTS'));
});

test('a shadow root with no slot reports unplaceable light children', () => {
  const analysis = analyzeSlotModel({
    hosts: [{
      id: 'h', tag: 'x-a', mode: 'open',
      lightChildren: [{ id: 'c', tag: 'P', slot: '', text: 'x' }],
      slots: [],
    }],
  });
  assert.ok(codes(analysis).includes('NO_SLOT_TARGET'));
  assert.ok(codes(analysis).includes('ORPHAN_LIGHT_CHILD'));
});

test('flattened tree longer than direct assignment is reported', () => {
  const analysis = analyzeSlotModel({
    hosts: [{
      id: 'h', tag: 'x-a', mode: 'open',
      lightChildren: [{ id: 'c', tag: 'SPAN', slot: 'x', text: 'x' }],
      slots: [{ name: 'x', fallback: '', assigned: ['c'], flattened: ['c', 'c', 'c'] }],
    }],
  });
  assert.ok(codes(analysis).includes('FLATTEN_MISMATCH'));
});

test('manual slot assignment is reported', () => {
  const analysis = analyzeSlotModel({
    hosts: [{
      id: 'h', tag: 'x-a', mode: 'open', manualSlotAssignment: true,
      lightChildren: [], slots: [{ name: 'x', fallback: '', assigned: [], flattened: [] }],
    }],
  });
  assert.ok(codes(analysis).includes('MANUAL_ASSIGNMENT'));
});

test('unattached declarative templates are reported', () => {
  const analysis = analyzeSlotModel({
    hosts: [{ id: 'h', tag: 'x-a', mode: 'unknown', unattachedTemplate: true, lightChildren: [], slots: [] }],
  });
  assert.ok(codes(analysis).includes('SHADOW_HOST_WITHOUT_ROOT'));
});

test('empty model is handled without throwing', () => {
  const analysis = analyzeSlotModel({ hosts: [] });
  assert.equal(analysis.hosts.length, 0);
  assert.equal(analysis.slots, 0);
  assert.ok(codes(analysis).includes('HOST_COUNT'));
});

test('diagnostics are de-duplicated by code, host, slot, child, and message', () => {
  const analysis = analyzeSlotModel(model('orphan'));
  const keys = analysis.diagnostics.map((item) => [item.code, item.host, item.slot, item.child, item.message].join('|'));
  assert.equal(keys.length, new Set(keys).size);
});

test('report includes hosts, slots, assignments, and rule codes', () => {
  const analysis = analyzeSlotModel(model('nested'));
  const report = buildReport(analysis);
  assert.match(report, /# Slotweave assignment report/);
  assert.match(report, /Hosts: 2/);
  assert.match(report, /Slots: 4/);
  assert.doesNotMatch(report, /undefined/);
});

test('every sample exposes markup and a matching model', () => {
  assert.equal(SAMPLES.length, 5);
  for (const sample of SAMPLES) {
    assert.match(sample.html, /<!doctype html>/);
    assert.ok(Array.isArray(sample.model.hosts));
    assert.ok(sample.description.length > 20);
  }
});
