import test from 'node:test';
import assert from 'node:assert/strict';
import { updatePricingCosts, extraIncomeTotal } from './pricing.js';

const base = {
  id: 'quote:q1', saleTotal: 1000000, originalTotal: 1000000, generalDiscountTotal: 0, profitDiscountTotal: 0,
  lines: [
    { id: 'v', kind: 'vehicle', name: '車', salePrice: 1000000, netPrice: 1000000, cost: 32000, costKnown: true },
  ],
};

test('保險／貸款／租賃收益加進利潤，不填就不變', () => {
  const a = updatePricingCosts({ ...base }, { v: 32000 }, []);
  const b = updatePricingCosts({ ...base, extraIncome: { insurance: 3000, loan: 5000 } }, { v: 32000 }, []);
  assert.equal(extraIncomeTotal({ insurance: 3000, loan: 5000, lease: '' }), 8000);
  assert.equal(b.profit - a.profit, 8000);
});
