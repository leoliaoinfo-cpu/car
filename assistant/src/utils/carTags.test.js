import test from 'node:test';
import assert from 'node:assert/strict';
import { modelTags, caseModelText, caseColor, colorSwatch, purchaseOrdinals, BASE_COLORS, caseRepaint, repaintLabel, quoteRepaintHint, deliveredCarCounts, starText } from './carTags.js';

test('車型拆標籤', () => {
  assert.deepEqual(modelTags('雙廂6人座 5速手自排'), ['雙廂', '手自排']);
  assert.deepEqual(modelTags('大單廂3人座 5速手自排 4WD'), ['大單廂', '手自排', '4WD']);
  assert.deepEqual(modelTags('改裝報價'), []);
});

test('車型文字：成交報價優先，其次最新報價、案件名稱', () => {
  const c = { id: 'k', title: '買車案件', quoteIds: ['q1'] };
  assert.equal(caseModelText(c, { deals: [{ id: 'd', caseId: 'k', quoteId: 'q2' }], quotes: [{ id: 'q2', model: '單廂3人座' }] }), '單廂3人座');
  assert.equal(caseModelText(c, { quotes: [{ id: 'q1', model: '雙廂6人座', updatedAt: '2' }, { id: 'x', caseId: 'k', model: '舊', updatedAt: '1' }] }), '雙廂6人座');
  assert.equal(caseModelText(c, {}), '買車案件');
});

test('車色：自己填的優先，其次選配表；色點', () => {
  assert.equal(caseColor({ carColor: '珍珠白', optionSheet: { color: '黑' } }), '珍珠白');
  assert.equal(caseColor({ optionSheet: { color: '黑' } }), '黑');
  assert.equal(caseColor({}), '');
  assert.equal(colorSwatch('珍珠白'), '#f4f4f2');
  assert.equal(colorSwatch('看不懂'), '');
});

test('第幾台：同客戶已成交的購車案件依成交日排序，改裝與未成交不算', () => {
  const cases = [
    { id: 'a', clientId: 'c', type: 'purchase' }, { id: 'b', clientId: 'c', type: 'purchase' },
    { id: 'm', clientId: 'c', type: 'modification' }, { id: 'n', clientId: 'c', type: 'purchase' },
    { id: 'o', clientId: 'z', type: 'purchase' },
  ];
  const deals = [
    { id: 'd1', caseId: 'b', date: '2025-03-01' }, { id: 'd2', caseId: 'a', date: '2026-11-01' },
    { id: 'd3', caseId: 'm', date: '2026-01-01' }, { id: 'd4', caseId: 'o', date: '2026-01-01' },
  ];
  const map = purchaseOrdinals(cases, deals);
  assert.deepEqual(map.get('b'), { nth: 1, total: 2 });
  assert.deepEqual(map.get('a'), { nth: 2, total: 2 });
  assert.equal(map.has('m'), false);
  assert.equal(map.has('n'), false);
  assert.deepEqual(map.get('o'), { nth: 1, total: 1 });
});

test('烤漆改色：案件設定與標籤文字', () => {
  assert.deepEqual(caseRepaint({}), { on: false, color: '' });
  assert.deepEqual(caseRepaint({ repaint: { on: false, color: '黑' } }), { on: false, color: '' });
  assert.equal(repaintLabel({ repaint: { on: true, color: ' 消光黑 ' } }), '烤漆改色：消光黑');
  assert.equal(repaintLabel({ repaint: { on: true } }), '烤漆改色');
  assert.deepEqual(BASE_COLORS, ['白色', '藍色']);
});

test('烤漆改色：從報價找車身烤漆，Logo／輪胎蓋不算', () => {
  const c = { id: 'c1' };
  const quotes = [
    { id: 'q1', caseId: 'c1', updatedAt: '2026-12-01', items: [{ catalogId: 'qa-paint-logo', name: 'Logo', note: '黑' }] },
  ];
  assert.equal(quoteRepaintHint(c, { quotes }).found, false);
  quotes.push({ id: 'q2', caseId: 'c1', updatedAt: '2026-12-02', items: [{ catalogId: 'qa-paint1', name: '車身烤漆改色（單廂）', note: '消光黑' }] });
  assert.deepEqual(quoteRepaintHint(c, { quotes }), { found: true, color: '消光黑' });
  // 成交那張優先
  const deals = [{ id: 'd1', caseId: 'c1', quoteId: 'q1' }];
  assert.equal(quoteRepaintHint(c, { deals, quotes }).found, false);
});

test('星星：已交車的買車才算，改裝／未交車／回收筒不算（使用者 2026-12-09）', () => {
  const counts = deliveredCarCounts([
    { id: 'a', clientId: 'c1', type: 'purchase', status: 'completed' },
    { id: 'b', clientId: 'c1', type: 'purchase', status: 'completed' },
    { id: 'c', clientId: 'c1', type: 'modification', status: 'completed' },
    { id: 'd', clientId: 'c1', type: 'purchase', status: 'active' },
    { id: 'e', clientId: 'c1', type: 'purchase', status: 'completed', deletedAt: '2026-12-09' },
    { id: 'f', clientId: 'c2', type: 'purchase', status: 'completed' },
  ]);
  assert.equal(counts.get('c1'), 2);
  assert.equal(counts.get('c2'), 1);
  assert.equal(starText(2), '⭐⭐');
  assert.equal(starText(0), '');
  assert.equal(starText(7), '⭐×7');
});

test('車廂烤漆不是車身改色，不影響車身顏色標籤',()=>{
  const c={id:'c1'};
  const quotes=[{id:'q1',caseId:'c1',items:[{catalogId:'qa-paint-cargo-box',name:'車廂烤漆',note:'白色'}]}];
  assert.deepEqual(quoteRepaintHint(c,{quotes}),{found:false,color:''});
});
