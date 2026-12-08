import test from 'node:test';
import assert from 'node:assert/strict';
import { tailgateSupportMissing } from './addonRules.js';
import { resolveQuotePresets } from './crm.js';

const addons = resolveQuotePresets(null).addons;

test('加了尾門沒選支撐 → 擋下；選了任一項就過', () => {
  const gate = { catalogId: 'qa-tailgate-40', name: '升降尾門（4尺）' };
  assert.match(tailgateSupportMissing([gate], addons), /彈簧鋼板／抗震優力膠／強化支撐彈簧/);
  for (const id of ['qa-spring', 'qa-block', 'qa-leaf']) {
    assert.equal(tailgateSupportMissing([gate, { catalogId: id, name: addons.find((a) => a.id === id).name }], addons), '');
  }
});

test('雙折尾門、自己打的升降尾門也算；油壓缸、腳踏、遙控不算尾門', () => {
  const fold = addons.find((a) => String(a.id).startsWith('qa-tailgate-double-fold-'));
  assert.ok(tailgateSupportMissing([{ catalogId: fold.id, name: fold.name }], addons));
  assert.ok(tailgateSupportMissing([{ name: '升降尾門 4尺' }], addons));
  assert.equal(tailgateSupportMissing([{ catalogId: 'qa-tailgate-step', name: '尾門腳踏' }, { catalogId: 'qa-tailgate-double-cylinder', name: '雙缸油壓缸' }], addons), '');
  assert.equal(tailgateSupportMissing([], addons), '');
});
