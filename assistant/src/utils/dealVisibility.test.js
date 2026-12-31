import test from 'node:test';
import assert from 'node:assert/strict';
import { loadedDealState, isVisibleDeal, visibleDeals } from './dealVisibility.js';
import { sumDeals } from './crm.js';
import { revenueSummary } from './revenue.js';
import { buildLegacyCaseSeeds } from './cases.js';
import { mergeSnapshots } from './dataMerge.js';

const cancelledAt = '2026-12-31T02:00:00Z';
const active = Array.from({length: 7}, (_, i) => ({id: `d${i}`, amount: 1000000, date: '2026-12-30', fields: {insurance: 1000}, quoteSnapshot: {items: [{kind: 'vehicle', price: 858000}, {kind: 'addon', catalogId: 'qa-pkg1', price: 30000}]}, _ts: 100}));
const cancelled = {id: 'd-cancelled', amount: 1234567, date: '2026-12-30', fields: {insurance: 5000}, cancelledAt, caseArchivedAt: cancelledAt, quoteSnapshot: {items: [{kind: 'vehicle', price: 1038000}]}, _ts: 200};

test('初次載入及雲端同步重載：八筆資料只顯示七台，原資料仍保留退訂歷史', () => {
  const original = [...active, cancelled];
  const before = structuredClone(original);
  const loaded = loadedDealState({deals: original, cases: [{id: 'case1'}]});
  assert.equal(loaded.deals.length, 7);
  assert.equal(loaded.deals.includes(cancelled), false);
  assert.deepEqual(original, before);
  assert.deepEqual(loaded.cases, [{id: 'case1'}]);
  assert.deepEqual(loadedDealState({clients: []}), {clients: []});
});

test('同步取得較新的退訂記錄：保留於合併快照，但業績、營業額、待交車都扣除', () => {
  const old = {...cancelled, _ts: 100, cancelledAt: undefined, caseArchivedAt: undefined};
  const merged = mergeSnapshots({deals: [...active, old]}, {deals: [cancelled]});
  assert.equal(merged.deals.length, 8);
  assert.equal(merged.deals.find(d => d.id === cancelled.id).cancelledAt, cancelledAt);
  const view = loadedDealState(merged);
  assert.equal(view.deals.filter(d => !d.commissionRecognizedAt).length, 7);
  assert.deepEqual(sumDeals(merged.deals, [{id: 'insurance'}]), {count: 7, amount: 7000000, fields: {insurance: 7000}});
  const r = revenueSummary(merged.deals);
  assert.deepEqual([r.count, r.total, r.vehicle, r.pkg1, r.others], [7, 7000000, 6006000, 210000, 784000]);
});

test('已交車或普通封存的歷史成交不會被誤排除；只有標退訂才不計', () => {
  const delivered = {id: 'delivered', commissionRecognizedAt: '2026-12-01', caseArchivedAt: '2026-12-02'};
  const cancelledRecognized = {...delivered, id: 'cancelled', cancelledAt};
  assert.deepEqual(visibleDeals([delivered, cancelledRecognized]), [delivered]);
  const restored = {...cancelled, cancelledAt: undefined, caseArchivedAt: undefined};
  assert.equal(isVisibleDeal(restored), true);
  assert.equal(loadedDealState({deals: [...active, restored]}).deals.length, 8);
});

test('無案件的退訂舊成交不會在同步時被重新建立成已訂車案件', () => {
  const ghost = {...cancelled, caseId: 'missing-case'};
  assert.deepEqual(buildLegacyCaseSeeds({deals: [ghost]}), []);
});
