import test from 'node:test';
import assert from 'node:assert/strict';
import { dealRevenue, revenueSummary } from './revenue.js';

test('營業額：扣掉車價與特仕版，贈品不算', () => {
  const deal = { amount: 1264331, quoteSnapshot: { items: [
    { kind: 'vehicle', price: 988000 },
    { kind: 'addon', catalogId: 'qa-pkg1', price: 30000 },
    { kind: 'addon', catalogId: 'qa-ts', price: 29800 },
    { kind: 'addon', catalogId: 'qa-cruise', price: 8000, gift: true },
  ] } };
  assert.deepEqual(dealRevenue(deal), { total: 1264331, vehicle: 988000, pkg1: 30000, others: 246331, hasQuote: true });
  const sum = revenueSummary([deal, { amount: 900000 }]);
  assert.equal(sum.total, 2164331);
  assert.equal(sum.others, 1146331);
  assert.equal(sum.missingQuote, 1);
});
