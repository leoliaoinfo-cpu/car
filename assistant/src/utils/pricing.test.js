import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCustomItemHistory, applyPricingDiscountsToQuote, buildPricingRecord, calculateQuoteTotals,
  calculateProgressiveCommissionBonus,
  collectCustomItemHistory, normalizeCommissionBonusRule, normalizeCustomItemHistory, normalizeQuoteItems,
  applicableSupplierCosts, includedQuoteItems, mergeQuoteDiscounts, normalizeCostCatalog, normalizePricingRecord, pricingSafetyStatus, resolveAddonCost,
  replaceBackendCustomQuoteItems, synchronizeQuoteDiscounts, updatePricingCosts,
} from './pricing.js';
import { bundledAddonIds, canonicalAddonCategories, DEFAULT_QUOTE_PRESETS, formatChineseTwd, QUOTE_ADDON_SECTIONS, removeBundledQuoteItems, renameAddonCategory, resolveLoanTerms, resolveQuotePresets } from './crm.js';

test('formats quotation totals as formal Traditional Chinese currency', () => {
  assert.equal(formatChineseTwd(0), '新臺幣零元整');
  assert.equal(formatChineseTwd(902000), '新臺幣玖拾萬貳仟元整');
  assert.equal(formatChineseTwd(1000100), '新臺幣壹佰萬零壹佰元整');
  assert.equal(formatChineseTwd(100000001), '新臺幣壹億零壹元整');
});

test('calculates item and whole-quote discounts', () => {
  const items = [
    { id: 'vehicle', price: 800000, discounts: [{ id: 'd1', amount: 20000 }] },
    { id: 'addon', price: 30000, discounts: [{ id: 'd2', amount: 3000 }, { id: 'd3', amount: 2000 }] },
  ];
  const result = calculateQuoteTotals(items, [{ id: 'g1', amount: 10000 }]);
  assert.equal(result.originalTotal, 830000);
  assert.equal(result.itemDiscountTotal, 25000);
  assert.equal(result.generalDiscountTotal, 10000);
  assert.equal(result.total, 795000);
  assert.equal(result.itemTotals.addon.net, 25000);
});

test('keeps gifts outside sale and discount totals while retaining value and internal cost', () => {
  const totals = calculateQuoteTotals([
    { id: 'gift', kind: 'addon', price: 3000, gift: true, discounts: [] },
  ]);
  assert.equal(totals.originalTotal, 0);
  assert.equal(totals.itemDiscountTotal, 0);
  assert.equal(totals.giftValueTotal, 3000);
  assert.equal(totals.customerBenefitTotal, 3000);
  assert.equal(totals.itemTotals.gift.net, 0);
  assert.equal(totals.total, 0);

  const record = buildPricingRecord({
    quote: {
      id: 'q-gift', items: [{ id: 'gift', kind: 'addon', catalogId: 'gift-addon', name: '贈品', price: 0, gift: true }],
    },
    costCatalog: { models: {}, addons: { 'gift-addon': { cost: 1200 } } },
  });
  assert.equal(record.lines.length, 1);
  assert.equal(record.lines[0].netPrice, 0);
  assert.equal(record.profit, -1200);
});

test('recalculates total customer benefit when backend gift approval changes', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-gift-live',
      items: [{ id: 'gift', kind: 'addon', catalogId: 'gift-addon', name: '抗震優力膠', price: 7800, gift: false }],
      generalDiscounts: [{ id: 'campaign', name: '公司優惠', amount: 2000, funding: 'company' }],
    },
    costCatalog: { models: {}, addons: { 'gift-addon': { cost: 6800 } } },
  });
  const gifted = updatePricingCosts({
    ...record,
    lines: record.lines.map((line) => ({ ...line, gift: true })),
  }, record.lineCosts, [], { gift: 7800 });
  assert.equal(gifted.originalTotal, 0);
  assert.equal(gifted.itemDiscountTotal, 0);
  assert.equal(gifted.generalDiscountTotal, 2000);
  assert.equal(gifted.giftValueTotal, 7800);
  assert.equal(gifted.customerBenefitTotal, 9800);
  assert.equal(gifted.saleTotal, 0);
  assert.equal(gifted.profit, -6800);
});

test('adds backend custom quote items without exposing cost and includes their margin in profit', () => {
  const customRows = [{
    id: 'custom-1', name: '客製工具箱', note: '左側開門、霧黑色、長 120 cm',
    salePrice: 20000, cost: 12000,
  }];
  const quote = replaceBackendCustomQuoteItems({
    id: 'q-custom-backend', modelId: 'm1',
    items: [{ id: 'vehicle', kind: 'vehicle', catalogId: 'm1', name: '車輛售價', price: 800000 }],
  }, customRows);
  const customQuoteItem = quote.items.find((item) => item.id === 'custom-1');
  assert.equal(customQuoteItem.price, 20000);
  assert.equal(customQuoteItem.backendCustom, true);
  assert.equal(customQuoteItem.note, '左側開門、霧黑色、長 120 cm');
  assert.equal(Object.hasOwn(customQuoteItem, 'cost'), false);

  const discountedQuote = applyPricingDiscountsToQuote(quote, { 'custom-1': 3000 });
  const record = buildPricingRecord({
    quote: discountedQuote,
    costCatalog: { models: { m1: { commission: 40000 } }, addons: {} },
    existing: {
      modelId: 'm1',
      lines: [{ id: 'custom-1', catalogId: null, kind: 'addon', backendCustom: true }],
      lineCosts: { 'custom-1': 12000 },
      lineCostSources: { 'custom-1': 'manual' },
      otherCosts: [],
    },
  });
  assert.equal(record.originalTotal, 820000);
  assert.equal(record.itemDiscountTotal, 3000);
  assert.equal(record.saleTotal, 817000);
  assert.equal(record.lines.find((line) => line.id === 'custom-1').backendCustom, true);
  assert.equal(record.lines.find((line) => line.id === 'custom-1').note, '左側開門、霧黑色、長 120 cm');
  assert.equal(record.lines.find((line) => line.id === 'custom-1').cost, 12000);
  assert.equal(record.lines.find((line) => line.id === 'custom-1').netPrice, 17000);
  assert.equal(record.accessoryProfitTotal, 5000);
  assert.equal(record.profit, 45000);

  const removed = replaceBackendCustomQuoteItems(quote, []);
  assert.deepEqual(removed.items.map((item) => item.id), ['vehicle']);
});

test('keeps append-only custom item price history without duplicating unchanged saves', () => {
  const record = {
    id: 'quote:q-history', quoteId: 'q-history', clientId: 'client-1', model: '大單廂',
    customItemHistory: [],
  };
  const first = appendCustomItemHistory(record, [{
    id: 'custom-1', name: '特殊電動升降帆布', note: '三面開啟、黑色帆布',
    salePrice: '137500', discount: '5000', cost: '127500',
  }], { customerName: '柳老闆', recordedAt: '2026-10-29T01:00:00.000Z' });
  assert.equal(first.length, 1);
  assert.equal(first[0].netPrice, 132500);
  assert.equal(first[0].profit, 5000);
  assert.equal(first[0].customerName, '柳老闆');
  assert.equal(first[0].note, '三面開啟、黑色帆布');

  const unchanged = appendCustomItemHistory({ ...record, customItemHistory: first }, [{
    id: 'custom-1', name: '特殊電動升降帆布', note: '三面開啟、黑色帆布',
    salePrice: '137500', discount: '5000', cost: '127500',
  }], { customerName: '柳老闆', recordedAt: '2026-10-30T01:00:00.000Z' });
  assert.equal(unchanged.length, 1);

  const changed = appendCustomItemHistory({ ...record, customItemHistory: unchanged }, [{
    id: 'custom-1', name: '特殊電動升降帆布', note: '五面開啟、黑色帆布',
    salePrice: '140000', discount: '5000', cost: '128000',
  }], { customerName: '柳老闆', recordedAt: '2026-10-31T01:00:00.000Z' });
  assert.equal(changed.length, 2);
  assert.deepEqual(changed.map((row) => row.salePrice), [137500, 140000]);
  assert.deepEqual(changed.map((row) => row.cost), [127500, 128000]);
  assert.deepEqual(changed.map((row) => row.note), ['三面開啟、黑色帆布', '五面開啟、黑色帆布']);
});

test('collects saved custom history and backfills legacy custom pricing rows', () => {
  const history = collectCustomItemHistory([
    {
      id: 'quote:q-new', clientId: 'client-1', model: '雙廂',
      customItemHistory: [{
        id: 'custom-history:quote:q-new:c1:2026-10-29', sourceRecordId: 'quote:q-new',
        sourceItemId: 'c1', name: '五面帆布', salePrice: 20500, discount: 500,
        cost: 17500, costKnown: true, recordedAt: '2026-10-29T03:00:00.000Z',
      }],
      lines: [],
    },
    {
      id: 'quote:q-legacy', quoteId: 'q-legacy', clientId: 'client-2', model: '單廂',
      updatedAt: '2026-10-28T03:00:00.000Z',
      lines: [{
        id: 'legacy-custom', backendCustom: true, name: '客製工具箱', salePrice: 20000,
        netPrice: 18000, cost: 12000, costKnown: true,
      }],
    },
  ]);
  assert.equal(history.length, 2);
  assert.deepEqual(history.map((row) => row.name), ['五面帆布', '客製工具箱']);
  assert.equal(history[1].discount, 2000);
  assert.equal(history[1].profit, 6000);
});

test('central custom library prevents an unchanged quote from recreating a deleted-price duplicate', () => {
  const central = normalizeCustomItemHistory([{
    id: 'custom-history:quote:q1:item1:old', sourceRecordId: 'quote:q1', sourceItemId: 'item1',
    name: '客製帆布', salePrice: 20000, discount: 1000, cost: 15000, costKnown: true,
    recordedAt: '2026-10-20T00:00:00.000Z',
  }]);
  const combined = collectCustomItemHistory([
    { id: 'central-custom-pricing', customItemHistory: central },
    {
      id: 'quote:q1', updatedAt: '2026-10-29T00:00:00.000Z',
      lines: [{
        id: 'item1', backendCustom: true, name: '客製帆布', salePrice: 20000,
        netPrice: 19000, pricingDiscount: 1000, cost: 15000, costKnown: true,
      }],
    },
  ]);
  assert.equal(combined.length, 1);
  assert.equal(combined[0].recordedAt, '2026-10-20T00:00:00.000Z');
});

test('combines backend central discounts with a custom item discount and syncs quote totals', () => {
  const quote = replaceBackendCustomQuoteItems({
    id: 'q-backend-central-discount', modelId: 'm1',
    items: [{ id: 'vehicle', kind: 'vehicle', catalogId: 'm1', name: '車輛售價', price: 800000 }],
    generalDiscounts: [
      { id: 'company', name: '公司優惠', amount: 10000, funding: 'company' },
      { id: 'sales', name: '業務讓利', amount: 2000, funding: 'sales' },
    ],
  }, [{ id: 'custom-1', name: '客製工具箱', salePrice: 20000, cost: 12000 }]);
  const discountedQuote = applyPricingDiscountsToQuote(quote, { 'custom-1': 3000 });
  const record = buildPricingRecord({
    quote: discountedQuote,
    costCatalog: { models: { m1: { commission: 40000 } }, addons: {} },
    existing: {
      modelId: 'm1',
      lines: [{ id: 'custom-1', catalogId: null, kind: 'addon', backendCustom: true }],
      lineCosts: { 'custom-1': 12000 },
      lineCostSources: { 'custom-1': 'manual' },
      otherCosts: [],
    },
  });

  assert.equal(discountedQuote.originalTotal, 820000);
  assert.equal(discountedQuote.itemDiscountTotal, 3000);
  assert.equal(discountedQuote.generalDiscountTotal, 12000);
  assert.equal(discountedQuote.customerBenefitTotal, 15000);
  assert.equal(discountedQuote.total, 805000);
  assert.equal(record.companyFundedDiscountTotal, 10000);
  assert.equal(record.profitDiscountTotal, 2000);
  assert.equal(record.profit, 43000);
});

test('keeps fixed vehicle commission intact and only charges sales-funded discounts to profit', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-funded-discounts', modelId: 'm1',
      items: [{ id: 'v', kind: 'vehicle', catalogId: 'm1', name: '車輛售價', price: 888000 }],
      generalDiscounts: [
        { id: 'oct', name: '10 月訂車預購優惠', amount: 20000 },
        { id: 'company', name: '公司優惠折扣', amount: 30000 },
        { id: 'rounding', name: '另外再幫您去尾數', amount: 3500 },
      ],
    },
    costCatalog: { models: { m1: { commission: 35000 } }, addons: {} },
  });
  assert.equal(record.saleTotal, 834500);
  assert.equal(record.commissionTotal, 35000);
  assert.equal(record.companyFundedDiscountTotal, 50000);
  assert.equal(record.profitDiscountTotal, 3500);
  assert.equal(record.profit, 31500);
});

test('repairs customer discounts that old pricing records stored as other costs', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-liu', modelId: 'm1', model: '大單廂3人座 5速手自排',
      items: [
        { id: 'v', kind: 'vehicle', catalogId: 'm1', name: '車輛售價', price: 888000 },
        { id: 'pkg', kind: 'addon', catalogId: 'pkg', name: '特仕版套件', price: 30000 },
        { id: 'safe', kind: 'addon', catalogId: 'safe', name: '安全科技版', price: 40000 },
        { id: 'gate', kind: 'addon', catalogId: 'gate', name: '升降尾門', price: 37000 },
        { id: 'remote', kind: 'addon', catalogId: 'remote', name: '尾門遙控', price: 2000 },
        { id: 'step', kind: 'addon', catalogId: 'step', name: '尾門腳踏', price: 1000 },
        { id: 'leaf', kind: 'addon', catalogId: 'leaf', name: '彈簧鋼板', price: 5500 },
        { id: 'gift', kind: 'addon', catalogId: 'gift', name: '抗震優力膠', price: 7800, gift: true },
      ],
    },
    costCatalog: {
      models: { m1: { commission: 35000 } },
      addons: {
        pkg: { cost: 11000 }, safe: { cost: 29000 }, gate: { cost: 32000 },
        remote: { cost: 2000 }, step: { cost: 1000 }, leaf: { cost: 4000 }, gift: { cost: 6800 },
      },
    },
    existing: {
      otherCosts: [
        { id: 'old-oct', name: '10月預購優惠', amount: 20000 },
        { id: 'old-discount', name: '優惠折扣', amount: 33500 },
      ],
    },
  });
  assert.deepEqual(record.otherCosts, []);
  assert.deepEqual(record.generalDiscounts.map((row) => [row.name, row.amount, row.funding]), [
    ['10月預購優惠', 20000, 'company'],
    ['優惠折扣', 33500, 'company'],
  ]);
  assert.equal(record.saleTotal, 950000);
  assert.equal(record.commissionTotal, 35000);
  assert.equal(record.accessoryProfitTotal, 29700);
  assert.equal(record.companyFundedDiscountTotal, 53500);
  assert.equal(record.otherCostTotal, 0);
  assert.equal(record.profit, 64700);
});

test('normalizes a saved pricing snapshot whose only legacy discounts are in other costs', () => {
  const repaired = normalizePricingRecord({
    id: 'quote:legacy-cost-discounts', kind: 'quote', generalDiscountTotal: 0,
    lines: [
      { id: 'vehicle', kind: 'vehicle', name: '車輛售價', salePrice: 888000, netPrice: 888000, cost: 35000, costKnown: true },
      { id: 'addon', kind: 'addon', name: '抗震優力膠', salePrice: 7800, netPrice: 7800, cost: 6800, costKnown: true },
    ],
    lineCosts: { vehicle: 35000, addon: 6800 },
    lineCostSources: { vehicle: 'commission-catalog', addon: 'catalog' },
    supplierSelections: {},
    otherCosts: [
      { id: 'campaign', name: '10月預購優惠', amount: 20000 },
      { id: 'discount', name: '優惠折扣', amount: 33500 },
    ],
  });
  assert.deepEqual(repaired.otherCosts, []);
  assert.equal(repaired.generalDiscountTotal, 53500);
  assert.equal(repaired.companyFundedDiscountTotal, 53500);
  assert.equal(repaired.saleTotal, 842300);
  assert.equal(repaired.profit, 36000);
});

test('excludes vehicle sale from an accessory-only quote without losing its model or accessory costs', () => {
  const items = [
    { id: 'v', kind: 'vehicle', catalogId: 'm1', name: '車輛售價', price: 800000 },
    { id: 'a', kind: 'addon', catalogId: 'a1', name: '升降尾門', price: 40000 },
  ];
  const accessoryOnly = includedQuoteItems(items, true);
  assert.deepEqual(accessoryOnly.map((item) => item.id), ['a']);
  assert.equal(calculateQuoteTotals(accessoryOnly).total, 40000);
  const record = buildPricingRecord({
    quote: { id: 'q-accessory', modelId: 'm1', excludeVehiclePrice: true, items: accessoryOnly },
    costCatalog: { models: { m1: { cost: 700000 } }, addons: { a1: { cost: 30000 } } },
  });
  assert.equal(record.costTotal, 30000);
  assert.equal(record.profit, 10000);
  assert.deepEqual(includedQuoteItems(items, false), items);
});

test('caps a line discount so its net price cannot become negative', () => {
  const result = calculateQuoteTotals([
    { id: 'addon', price: 10000, discounts: [{ amount: 12000 }] },
  ]);
  assert.deepEqual(result.overDiscountedItemIds, ['addon']);
  assert.equal(result.itemTotals.addon.net, 0);
  assert.equal(result.total, 0);
});

test('moves legacy negative rows to whole-quote discounts', () => {
  const result = normalizeQuoteItems([
    { id: 'v', name: '車輛售價', price: 800000 },
    { id: 'old', name: '汰舊換新', price: -50000 },
  ]);
  assert.equal(result.items.length, 1);
  assert.equal(result.legacyDiscounts[0].amount, 50000);
});

test('repairs old positive campaign rows as whole-quote discounts without double counting', () => {
  const normalized = normalizeQuoteItems([
    { id: 'v', name: '車輛售價', price: 888000 },
    { id: 'campaign', name: '10月預購', price: 20000 },
    { id: 'discount', name: '優惠折扣', price: 45000, kind: 'other' },
    { id: 'addon', name: '雙缸油壓缸（800～1,000kg）', price: 8000, kind: 'addon' },
  ]);
  assert.deepEqual(normalized.items.map((row) => row.id), ['v', 'addon']);
  assert.deepEqual(normalized.legacyDiscounts.map((row) => [row.name, row.amount]), [
    ['10月預購', 20000], ['優惠折扣', 45000],
  ]);
  assert.deepEqual(mergeQuoteDiscounts(
    [{ id: 'saved', name: '優惠折扣', amount: 45000 }],
    normalized.legacyDiscounts,
  ).map((row) => [row.name, row.amount]), [
    ['優惠折扣', 45000], ['10月預購', 20000],
  ]);

  const record = buildPricingRecord({
    quote: { id: 'legacy-campaign', items: [
      { id: 'v', name: '車輛售價', price: 888000 },
      { id: 'campaign', name: '10月預購', price: 20000 },
      { id: 'discount', name: '優惠折扣', price: 45000 },
    ] },
    costCatalog: { models: {}, addons: {} },
  });
  assert.equal(record.originalTotal, 888000);
  assert.equal(record.generalDiscountTotal, 65000);
  assert.equal(record.saleTotal, 823000);
});

test('repairs an existing deal pricing snapshot that counted discount rows as products', () => {
  const repaired = normalizePricingRecord({
    id: 'deal:hong', kind: 'deal', generalDiscountTotal: 0,
    lines: [
      { id: 'vehicle', kind: 'vehicle', name: '車輛售價', salePrice: 888000, netPrice: 888000, cost: 35000, costKnown: true },
      { id: 'addon', kind: 'addon', name: '抗震優力膠', salePrice: 7800, netPrice: 7800, cost: 6800, costKnown: true },
      { id: 'campaign', kind: 'other', name: '10月預購', salePrice: 20000, netPrice: 20000, cost: null, costKnown: false },
      { id: 'discount', kind: 'other', name: '優惠折扣', salePrice: 45000, netPrice: 45000, cost: null, costKnown: false },
    ],
    lineCosts: { vehicle: 35000, addon: 6800 },
    lineCostSources: { vehicle: 'commission-catalog', addon: 'catalog' },
    supplierSelections: {}, otherCosts: [],
  });
  assert.deepEqual(repaired.lines.map((line) => line.id), ['vehicle', 'addon']);
  assert.equal(repaired.originalTotal, 895800);
  assert.equal(repaired.generalDiscountTotal, 65000);
  assert.equal(repaired.saleTotal, 830800);
  assert.equal(repaired.costComplete, true);
  assert.equal(repaired.profit, -29000);
});

test('uses vehicle commission plus accessory margin and detects an over-discounted quote', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q1', modelId: 'm1', model: '卡旺',
      items: [
        { id: 'v', kind: 'vehicle', catalogId: 'm1', price: 800000 },
        { id: 'a', kind: 'addon', catalogId: 'a1', price: 20000 },
      ],
      generalDiscounts: [{ name: '業務讓利', amount: 50000, funding: 'sales' }],
    },
    costCatalog: { models: { m1: { commission: 40000 } }, addons: { a1: { cost: 15000 } } },
  });
  assert.equal(record.costComplete, true);
  assert.equal(record.costTotal, 15000);
  assert.equal(record.commissionTotal, 40000);
  assert.equal(record.saleTotal, 770000);
  assert.equal(record.profit, -5000);
  assert.equal(record.belowCost, true);
});

test('keeps profit unknown until every line has a cost', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q2', modelId: 'm1',
      items: [
        { id: 'v', kind: 'vehicle', catalogId: 'm1', price: 800000 },
        { id: 'manual', kind: 'other', price: 10000 },
      ],
    },
    costCatalog: { models: { m1: { commission: 100000 } }, addons: {} },
  });
  assert.equal(record.costComplete, false);
  assert.equal(record.knownCostTotal, 0);
  assert.equal(record.commissionTotal, 100000);
  assert.equal(record.costTotal, null);
  assert.equal(record.profit, null);

  const completed = updatePricingCosts(record, { v: 100000, manual: 5000 });
  assert.equal(completed.costComplete, true);
  assert.equal(completed.costTotal, 5000);
  assert.equal(completed.profit, 105000);
});

test('ignores legacy vehicle cost snapshots and refreshes the current commission', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-refresh', modelId: 'm1', model: '卡旺',
      items: [
        { id: 'v', kind: 'vehicle', catalogId: 'm1', price: 800000 },
        { id: 'a', kind: 'addon', catalogId: 'a1', price: 20000 },
      ],
    },
    costCatalog: { models: { m1: { commission: 50000 } }, addons: { a1: { cost: 15000 } } },
    existing: { lineCosts: { v: 755000 }, otherCosts: [] },
  });
  assert.equal(record.lines.find((line) => line.id === 'v').cost, 50000);
  assert.equal(record.lines.find((line) => line.id === 'v').costSource, 'commission-catalog');
  assert.equal(record.lines.find((line) => line.id === 'a').cost, 15000);
  assert.equal(record.costTotal, 15000);
  assert.equal(record.profit, 55000);
});

test('selects costs by supplier and vehicle, using the highest applicable cost until a supplier is chosen', () => {
  const catalog = normalizeCostCatalog({
    version: 4, models: {}, addons: {
      tailgate: { cost: 10000, supplierCosts: [
        { id: 'a-all', supplier: '甲廠', modelId: '', cost: 22000 },
        { id: 'a-m1', supplier: '甲廠', modelId: 'm1', cost: 26000 },
        { id: 'b-all', supplier: '乙廠', modelId: '', cost: 24000 },
        { id: 'c-m2', supplier: '丙廠', modelId: 'm2', cost: 32000 },
      ] },
    },
  });
  assert.deepEqual(applicableSupplierCosts(catalog, 'tailgate', 'm1').map((row) => row.id), ['a-m1', 'b-all']);
  assert.equal(resolveAddonCost(catalog, 'tailgate', 'm1').cost, 26000);
  assert.equal(resolveAddonCost(catalog, 'tailgate', 'm1', 'b-all').cost, 24000);
  assert.equal(resolveAddonCost(catalog, 'tailgate', 'm2').cost, 32000);
  assert.equal(resolveAddonCost(catalog, 'tailgate', null).cost, 24000);
});

test('requires a matching vehicle cost rather than silently falling back to an old base cost', () => {
  const catalog = normalizeCostCatalog({ version: 4, models: {}, addons: {
    tarp: { cost: 10000, supplierCosts: [{ id: 'a-m1', supplier: '甲廠', modelId: 'm1', cost: 18000 }] },
  } });
  const quote = { id: 'q-supplier', modelId: 'm2', items: [{ id: 'a', kind: 'addon', catalogId: 'tarp', price: 25000 }] };
  const record = buildPricingRecord({ quote, costCatalog: catalog });
  assert.equal(record.lines[0].cost, null);
  assert.equal(pricingSafetyStatus(record), 'incomplete');
});

test('keeps a chosen supplier and refreshes its cost, while preserving manual cost edits', () => {
  const quote = { id: 'q-supplier-edit', modelId: 'm1', items: [{ id: 'a', kind: 'addon', catalogId: 'tarp', price: 30000 }] };
  const catalog = { version: 4, models: {}, addons: { tarp: { supplierCosts: [
    { id: 'a1', supplier: '甲廠', modelId: 'm1', cost: 18000 },
    { id: 'b1', supplier: '乙廠', modelId: 'm1', cost: 21000 },
  ] } } };
  const initial = buildPricingRecord({ quote, costCatalog: catalog });
  assert.equal(initial.lines[0].cost, 21000);
  assert.equal(initial.lines[0].costSource, 'supplier-max');
  const chosen = updatePricingCosts({ ...initial, supplierSelections: { a: 'a1' }, lineCostSources: { a: 'supplier' } }, { a: 18000 }, []);
  const refreshed = buildPricingRecord({ quote, costCatalog: { ...catalog, addons: { tarp: { supplierCosts: [
    { id: 'a1', supplier: '甲廠', modelId: 'm1', cost: 19000 },
  ] } } }, existing: chosen });
  assert.equal(refreshed.lines[0].cost, 19000);
  assert.equal(refreshed.supplierSelections.a, 'a1');
  const manual = buildPricingRecord({ quote, costCatalog: catalog, existing: {
    ...chosen, lineCosts: { a: 17000 }, lineCostSources: { a: 'manual' }, supplierSelections: {},
  } });
  assert.equal(manual.lines[0].cost, 17000);
});

test('consolidates old front discounts into the single central discount', () => {
  const quote = {
    id: 'q-discount',
    items: [{
      id: 'a', kind: 'addon', catalogId: 'a1', name: '配件', price: 20000,
      discounts: [{ id: 'campaign', name: '活動優惠', amount: 2000 }],
    }],
    generalDiscounts: [],
  };
  const record = buildPricingRecord({ quote, costCatalog: { models: {}, addons: { a1: { cost: 10000 } } } });
  const preview = updatePricingCosts(record, { a: 10000 }, [], { a: 5000 });
  assert.equal(record.lines[0].pricingDiscount, 2000);
  assert.equal(record.lines[0].baseDiscountTotal, 0);
  assert.equal(preview.itemDiscountTotal, 5000);
  assert.equal(preview.saleTotal, 15000);
  assert.equal(preview.profit, 5000);

  const updatedQuote = applyPricingDiscountsToQuote(quote, { a: 5000 });
  assert.equal(updatedQuote.items[0].discounts.length, 1);
  assert.equal(updatedQuote.items[0].discounts[0].name, '優惠');
  assert.equal(updatedQuote.items[0].discounts[0].amount, 5000);
  assert.equal(updatedQuote.total, 15000);
});

test('backend gift approval is the only source that can add or remove a gift', () => {
  const quote = { id: 'q-gift-control', items: [{ id: 'a', kind: 'addon', name: '配件', price: 3000, gift: false }], generalDiscounts: [] };
  const gifted = applyPricingDiscountsToQuote(quote, { a: 3000 }, { a: true });
  assert.equal(gifted.items[0].gift, true);
  assert.equal(gifted.total, 0);
  const restored = applyPricingDiscountsToQuote(gifted, { a: 0 }, { a: false });
  assert.equal(restored.items[0].gift, false);
  assert.equal(restored.total, 3000);
});

test('renames a legacy business discount to the customer-facing discount label', () => {
  const quote = {
    id: 'q-legacy-discount-name',
    items: [{
      id: 'a', kind: 'addon', catalogId: 'a1', name: '配件', price: 20000,
      discounts: [{ id: 'pricing-discount:a', name: '業務優惠', amount: 500 }],
    }],
    generalDiscounts: [],
  };
  const updatedQuote = applyPricingDiscountsToQuote(quote, { a: 500 });
  assert.equal(updatedQuote.items[0].discounts.length, 1);
  assert.equal(updatedQuote.items[0].discounts[0].name, '優惠');
  assert.equal(updatedQuote.items[0].discounts[0].amount, 500);
});

test('uses the backend pricing record as the central discount source', () => {
  const quote = {
    id: 'q-central-discount',
    items: [{
      id: 'a', kind: 'addon', name: '配件', price: 20000,
      discounts: [{ id: 'front-only', name: '前台優惠', amount: 1500 }],
    }],
    generalDiscounts: [],
  };
  const synced = synchronizeQuoteDiscounts(quote, {
    lines: [{ id: 'a', salePrice: 20000, netPrice: 16500 }],
  });
  assert.deepEqual(synced.items[0].discounts, [{
    id: 'pricing-discount:a', name: '優惠', amount: 3500,
  }]);
  assert.equal(synced.itemDiscountTotal, 3500);
  assert.equal(synced.total, 16500);
});

test('does not carry a reused line id cost or supplier to a different accessory', () => {
  const catalog = { version: 4, models: {}, addons: {
    tarp: { supplierCosts: [{ id: 't1', supplier: '甲', modelId: 'm1', cost: 18000 }] },
    tailgate: { supplierCosts: [{ id: 'g1', supplier: '乙', modelId: 'm1', cost: 32000 }] },
  } };
  const original = buildPricingRecord({
    quote: { id: 'q-reuse', modelId: 'm1', items: [{ id: 'slot', kind: 'addon', catalogId: 'tarp', price: 25000 }] },
    costCatalog: catalog,
  });
  const old = { ...original, lineCosts: { slot: 15000 }, lineCostSources: { slot: 'manual' },
    supplierSelections: { slot: 't1' } };
  const next = buildPricingRecord({
    quote: { id: 'q-reuse', modelId: 'm1', items: [{ id: 'slot', kind: 'addon', catalogId: 'tailgate', price: 40000 }] },
    costCatalog: catalog, existing: old,
  });
  assert.equal(next.lines[0].cost, 32000);
  assert.equal(next.supplierSelections.slot, undefined);
});

test('keeps vendor-pending items out of current totals and cost checks', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-pending', modelId: 'm1',
      items: [
        { id: 'v', kind: 'vehicle', catalogId: 'm1', price: 800000 },
        { id: 'floor', kind: 'addon', catalogId: 'floor1', price: 0, pending: true },
      ],
    },
    costCatalog: { models: { m1: { commission: 100000 } }, addons: {} },
  });
  assert.equal(record.lines.length, 1);
  assert.equal(record.saleTotal, 800000);
  assert.equal(record.costComplete, true);
  assert.equal(record.profit, 100000);
});

test('classifies all three quote safety states', () => {
  assert.equal(pricingSafetyStatus({ lines: [], saleTotal: 0, costComplete: false }), 'ok');
  assert.equal(pricingSafetyStatus({ costComplete: false, belowCost: false }), 'incomplete');
  assert.equal(pricingSafetyStatus({ costComplete: true, belowCost: true }), 'belowCost');
  assert.equal(pricingSafetyStatus({ costComplete: true, belowCost: false }), 'ok');
});

test('seeds the latest supplier sheet costs from sale price minus bonus', () => {
  const catalog = normalizeCostCatalog(null);
  assert.equal(catalog.models['qm-1'].commission, 32000);
  assert.equal(catalog.models['qm-5'].commission, 48000);
  assert.equal(catalog.models['qm-7'].commission, 45000);
  assert.equal(catalog.addons['qa-pkg1'].cost, 11000);
  assert.equal(catalog.addons['qa-h-rack-single'].cost, 4000);
  assert.equal(catalog.addons['qa-h-rack-pair'].cost, 7000);
  assert.equal(catalog.addons['qa-tailgate-35'].cost, 35000);
  assert.equal(catalog.addons['qa-tailgate-step'].cost, 1000);
  assert.equal(catalog.addons['qa-tailgate-remote'].cost, 2000);
  assert.equal(catalog.addons['qa-double-cab-package'].cost, 203500);
  assert.equal(catalog.addons['qa-travel-crossbar-single'].cost, 4000);
  assert.equal(catalog.addons['qa-travel-crossbar'].cost, 7000);
  assert.equal(catalog.addons['qa-android-console-box'], undefined); // 加購中央置物盒已刪除
  assert.equal(catalog.addons['qa-star-led-head'].cost, 3000);
  assert.equal(catalog.addons['qa-star-led-tail'].cost, 2000);
  assert.equal(catalog.addons['qa-star-led-fog'].cost, 1400);
  assert.equal(catalog.addons['qa-puddle-lamp'].cost, 2500); // 2027 配件清單：獎金 1,000
  assert.equal(catalog.addons['qa-interior-led-single'].cost, 500); // 2027 清單 2026-12-04 補上
  assert.equal(catalog.addons['qa-interior-led-double'].cost, 600);
  assert.equal(catalog.addons['qa-turn'].cost, 1000);
  assert.equal(catalog.addons['qa-phone-basic'].cost, 1040);
  assert.equal(catalog.addons['qa-phone-a-pillar'].cost, 1200);
  assert.equal(catalog.addons['qa-phone'].cost, 2300);
  assert.equal(catalog.addons['qa-tlsound'].cost, 7500);
  assert.equal(catalog.addons['qa-mirror2'].cost, 4000);
  assert.equal(catalog.addons['qa-ts'].cost, 25300);
  assert.equal(catalog.addons['qa-block'].cost, 6800);
  assert.equal(catalog.addons['qa-atc'].cost, 17000);
  assert.equal(catalog.addons['qa-leaf'].cost, 13500); // 2027 配件清單：獎金 2,000
  assert.equal(catalog.addons['qa-urea'].cost, 4500);
  assert.equal(catalog.addons['qa-side'].cost, 15900);
  assert.equal(catalog.addons['qa-rear'].cost, 6000);
  assert.equal(catalog.addons['qa-rear-dr'].cost, 10800);
  assert.equal(catalog.addons['qa-roof'].cost, 13500);
  assert.equal(catalog.addons['qa-omega'].cost, 29800);
  assert.equal(catalog.addons['qa-fog'].cost, 4300);
  assert.equal(catalog.addons['qa-tail'].cost, 9300);
  assert.equal(catalog.addons['qa-gtr'].cost, 25900);
  assert.equal(catalog.addons['qa-paint1'].cost, 33000);
  assert.equal(catalog.addons['qa-paint2'].cost, 34000);
  assert.equal(catalog.addons['qa-paint3'].cost, 36000);
  assert.equal(catalog.addons['qa-truck-air-deflector'].cost, 3000);
});

test('migrates unchanged October vehicle commissions to the November announcement and preserves manual overrides', () => {
  const catalog = normalizeCostCatalog({
    version: 10,
    models: {
      'qm-1': { commission: 35000 },
      'qm-2': { commission: 39000 },
      'qm-5': { commission: 50000 },
    },
    addons: {},
  });
  assert.equal(catalog.models['qm-1'].commission, 32000);
  assert.equal(catalog.models['qm-2'].commission, 39000);
  assert.equal(catalog.models['qm-5'].commission, 48000);
  assert.equal(catalog.models['qm-6'].commission, 50000);
});

test('calculates the November progressive commission only after three vehicle sales', () => {
  const rule = { enabled: true, effectiveFrom: '2026-11-01', minUnits: 3, bonusPerUnit: 3000 };
  assert.equal(calculateProgressiveCommissionBonus(2, rule, '2026-11'), 0);
  assert.equal(calculateProgressiveCommissionBonus(3, rule, '2026-11'), 9000);
  assert.equal(calculateProgressiveCommissionBonus(4, rule, '2026-11'), 12000);
  assert.equal(calculateProgressiveCommissionBonus(3, rule, '2026-10'), 0);
  assert.equal(calculateProgressiveCommissionBonus(3, { ...rule, enabled: false }, '2026-11'), 0);
});

test('backfills the progressive bonus for legacy catalogs while allowing an explicit zero', () => {
  assert.equal(normalizeCommissionBonusRule({}).bonusPerUnit, 3000);
  assert.equal(normalizeCommissionBonusRule({ bonusPerUnit: '' }).bonusPerUnit, 3000);
  assert.equal(normalizeCommissionBonusRule({ bonusPerUnit: 0 }).bonusPerUnit, 0);
});

test('adds the double-cab package and the confirmed one-piece and two-piece crossbar costs', () => {
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v17',
    addons: DEFAULT_QUOTE_PRESETS.addons
      .filter((item) => !['qa-double-cab-package', 'qa-travel-crossbar'].includes(item.id))
      .map((item) => {
        const { includes, ...legacyItem } = item;
        return legacyItem;
      }),
  });
  const doubleCabPackage = resolved.addons.find((item) => item.id === 'qa-double-cab-package');
  assert.equal(doubleCabPackage.price, 250000);
  assert.equal(doubleCabPackage.includes.length, 17);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-travel-crossbar').price, 12000);
  assert.deepEqual(resolved.addons.find((item) => item.id === 'qa-pkg2').includes,
    ['qa-android-surround', 'qa-tpms-6']);

  const costs = normalizeCostCatalog({ key: 'costCatalog', version: 7, models: {}, addons: {} });
  assert.equal(costs.addons['qa-double-cab-package'].cost, 203500);
  assert.equal(costs.addons['qa-travel-crossbar-single'].cost, 4000);
  assert.equal(costs.addons['qa-travel-crossbar'].cost, 7000);
});

test('upgrades the safety package punctuation and USB capitalization', () => {
  const oldDescription = '安卓四錄整合多媒體（台灣美邁、9吋安卓觸控螢幕、高清四錄影監控&360度環景、無線Carplay、卡旺專用底座）；六輪胎壓偵測器（6輪數據獨立顯示、太陽能與usb供電）';
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v18',
    addons: DEFAULT_QUOTE_PRESETS.addons.map((item) => item.id === 'qa-pkg2'
      ? { ...item, desc: oldDescription }
      : item),
  });
  const description = resolved.addons.find((item) => item.id === 'qa-pkg2').desc;
  assert.match(description, /6輪數據獨立顯示、太陽能與 USB 供電）$/);
  assert.match(description, /無線 CarPlay/);
});

test('adds paint accessories as a category under body color without inventing costs', () => {
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v20',
    addons: DEFAULT_QUOTE_PRESETS.addons
      .filter((item) => !['qa-paint-logo', 'qa-paint-wheel-cap'].includes(item.id)),
  });
  const logo = resolved.addons.find((item) => item.id === 'qa-paint-logo');
  const wheelCap = resolved.addons.find((item) => item.id === 'qa-paint-wheel-cap');
  assert.deepEqual(
    { cat: logo.cat, name: logo.name, price: logo.price },
    { cat: '烤漆周邊', name: 'Logo', price: 1500 },
  );
  assert.deepEqual(
    { cat: wheelCap.cat, name: wheelCap.name, price: wheelCap.price },
    { cat: '烤漆周邊', name: '輪胎蓋', price: 3000 },
  );
  assert.ok(QUOTE_ADDON_SECTIONS.find((section) => section.key === 'body-color').categories.includes('烤漆周邊'));
  const costs = normalizeCostCatalog(null);
  assert.equal(costs.addons['qa-paint-logo'], undefined);
  assert.equal(costs.addons['qa-paint-wheel-cap'], undefined);
});

test('migrates old standalone paint upgrades to whole combinations without deleting past cost entries', () => {
  const old = {
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v84',
    addons: [
      ...DEFAULT_QUOTE_PRESETS.addons.filter(item => !/^qa-paint[123](?:-|$)/.test(item.id)),
      { id: 'qa-paint1', cat: '車身改色', group: 'g-paint', name: '車身烤漆改色（單廂）', price: 36000 },
      { id: 'qa-paint-pearl', cat: '車身改色', name: '珍珠漆工法', price: 8000 },
      { id: 'qa-paintm', cat: '車身改色', name: '消光霧面升級', price: 8000 },
    ],
  };
  const resolved = resolveQuotePresets(old);
  assert.equal(resolved.addons.filter(a => /^qa-paint[123](?:-|$)/.test(a.id)).length, 12);
  assert.ok(!resolved.addons.some(a => ['qa-paint-pearl', 'qa-paintm'].includes(a.id)));
  assert.equal(resolved.addons.find(a => a.id === 'qa-paint1-pearl').price, 44000);
  assert.equal(old.addons.find(a => a.id === 'qa-paint-pearl').price, 8000);
  const costs = normalizeCostCatalog({ version: 35, addons: { 'qa-paint1': {cost:33000}, 'qa-paint-pearl': {cost:8000}, 'qa-paintm': {cost:8000} } });
  assert.equal(costs.addons['qa-paint1-pearl'].cost, 41000);
  assert.equal(costs.addons['qa-paint3-pearl-matte'].cost, 52000);
  assert.equal(costs.addons['qa-paint-pearl'].cost, 8000);
  assert.equal(costs.addons['qa-paintm'].cost, 8000);
  assert.ok(!resolveQuotePresets(resolved).addons.some(a => ['qa-paint-pearl', 'qa-paintm'].includes(a.id)));
});

test('customized bundle uses retained component costs instead of the package cost', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-custom-bundle',
      items: [{
        id: 'bundle', kind: 'addon', catalogId: 'qa-pkg2', name: '安全科技版', price: 35000,
        bundlePricingMode: 'components', bundleIncludedIds: ['qa-android-surround'],
      }],
    },
    costCatalog: null,
  });
  assert.equal(record.lines[0].salePrice, 35000);
  assert.equal(record.lines[0].cost, 25500); // 2027 清單 2026-12-04：9吋安卓機成本 25,500
  assert.equal(record.lines[0].costSource, 'bundle-components');
  assert.equal(record.profit, 9500);
});

test('customized bundle keeps cost unknown when any retained component has no cost', () => {
  const record = buildPricingRecord({
    quote: {
      id: 'q-custom-bundle-missing-cost',
      items: [{
        id: 'bundle', kind: 'addon', catalogId: 'qa-double-cab-package', name: '雙廂高階套裝', price: 45800,
        bundlePricingMode: 'components', bundleIncludedIds: ['qa-omega', 'qa-spring', 'qa-tail'],
      }],
    },
    costCatalog: null,
  });
  assert.equal(record.lines[0].cost, null);
  assert.equal(record.lines[0].costKnown, false);
  assert.equal(record.costComplete, false);
});

test('removes standalone components already included by a selected package', () => {
  assert.deepEqual(new Set(bundledAddonIds(DEFAULT_QUOTE_PRESETS.addons, 'qa-pkg2')),
    new Set(['qa-android-surround', 'qa-tpms-6']));
  const doubleCabIncluded = new Set(bundledAddonIds(DEFAULT_QUOTE_PRESETS.addons, 'qa-double-cab-package'));
  assert.ok(doubleCabIncluded.has('qa-pkg2'));
  assert.ok(doubleCabIncluded.has('qa-android-surround'));
  assert.ok(doubleCabIncluded.has('qa-tpms-6'));
  assert.ok(doubleCabIncluded.has('qa-travel-crossbar'));

  const cleaned = removeBundledQuoteItems([
    { id: 'bundle', catalogId: 'qa-double-cab-package' },
    { id: 'nested-bundle', catalogId: 'qa-pkg2' },
    { id: 'android', catalogId: 'qa-android-surround' },
    { id: 'unrelated', catalogId: 'qa-tailgate-step' },
  ], DEFAULT_QUOTE_PRESETS.addons);
  assert.deepEqual(cleaned.map((item) => item.catalogId), ['qa-double-cab-package', 'qa-tailgate-step']);
});

test('adds priced H-rack options to an existing quote menu', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v12', models: [], subsidies: [],
    addonCategories: [...DEFAULT_QUOTE_PRESETS.addonCategories], addons: [],
  });
  assert.equal(resolved.addons.find((item) => item.id === 'qa-h-rack-single').price, 5000);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-h-rack-pair').price, 9000);
});

test('upgrades unchanged supplier prices and costs while preserving manual edits', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v15', models: [], subsidies: [],
    addonCategories: [...DEFAULT_QUOTE_PRESETS.addonCategories],
    addons: [
      { id: 'qa-gtr', cat: '燈組', name: 'GTR大燈升級（三階切線）', price: 27000 },
      { id: 'qa-atc', cat: '底盤強化', name: 'ATC防傾桿', price: 15000 },
      { id: 'qa-urea', cat: '金屬製研', name: '尿素桶防撞桿', price: 5000 },
      { id: 'qa-roof', cat: '金屬製研', name: '車頂行李架/籃（單廂/大單廂專用）', price: 16000 },
    ],
  });
  assert.equal(resolved.addons.find((item) => item.id === 'qa-gtr').price, 28900);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-atc').price, 18500);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-urea').price, 5500);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-roof').price, 16000);
  assert.equal(resolved.addons.some((item) => item.id === 'qa-rear-dr'), false); // 已停售（使用者 2026-12-10）
  assert.equal(resolved.addons.some((item) => item.id === 'qa-lighting-custom'), false);

  const costs = normalizeCostCatalog({
    key: 'costCatalog', version: 6, models: {}, addons: {
      'qa-star-led-head': { cost: 3200 },
      'qa-turn': { cost: 1000 },
      'qa-lip': { cost: 7000 },
      'qa-ts': { cost: 24000 },
    },
  });
  assert.equal(costs.addons['qa-star-led-head'].cost, 3000);
  assert.equal(costs.addons['qa-turn'], undefined);
  assert.equal(costs.addons['qa-lip'].cost, 7500);
  assert.equal(costs.addons['qa-ts'].cost, 24000);
  assert.equal(costs.addons['qa-gtr'].cost, 25900);
});

test('matches every known latest-sheet cost to sale price minus bonus', () => {
  const costs = normalizeCostCatalog(null).addons;
  const rows = [
    ['qa-android-surround', 35000, 9500], ['qa-tpms-6', 5000, 1000],
    ['qa-cruise', 8000, 5000], ['qa-media-controls', 12000, 4000],
    ['qa-lip', 9500, 2000], ['qa-mcover', 2800, 800],
    ['qa-tlsound', 9500, 2000], ['qa-led', 15000, 6000],
    ['qa-star-led-head', 4000, 1000], ['qa-star-led-tail', 2500, 500],
    ['qa-star-led-fog', 1800, 400], ['qa-puddle-lamp', 3500, 1000],
    ['qa-phone', 3000, 700], ['qa-mirror1', 8500, 1500],
    ['qa-mirror2', 5000, 1000], ['qa-speaker', 2800, 800],
    ['qa-ts', 29800, 4500], ['qa-block', 7800, 1000],
    ['qa-atc', 18500, 1500], ['qa-leaf', 15500, 2000],
    ['qa-urea', 5500, 1000], ['qa-side', 18900, 3000],
    ['qa-skid', 12500, 3000], ['qa-rear', 7500, 1500],
    ['qa-roof', 15500, 2000],
    ['qa-omega', 33800, 4000], ['qa-fog', 5800, 1500],
    ['qa-tail', 11800, 2500], ['qa-gtr', 28900, 3000],
    ['qa-paint1', 36000, 3000], ['qa-paint2', 37000, 3000],
    ['qa-paint3', 39000, 3000],
  ];
  for (const [id, sale, bonus] of rows) {
    assert.equal(DEFAULT_QUOTE_PRESETS.addons.find((item) => item.id === id)?.price, sale, `${id} sale`);
    assert.equal(costs[id]?.cost, sale - bonus, `${id} cost`);
  }
  assert.equal(costs['qa-turn'].cost, 1000); // 清單 2026-12-04 補上：售價 1,200、獎金 200
  assert.equal(costs['qa-interior-led-single'].cost, 500);
  assert.equal(costs['qa-interior-led-double'].cost, 600);
});

test('upgrades warranty, lamp choices and supplier notes without replacing customized prices', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v25', models: [], subsidies: [],
    addonCategories: ['燈組', '鋁圈'],
    addons: [
      { id: 'qa-star-led-fog', cat: '燈組', name: 'LED 霧燈', price: 1800, desc: '黃金／白光；6 個月保固' },
      { id: 'qa-tail', cat: '燈組', name: 'HALO 光環尾燈組（卡旺專用原車直上）', price: 11800,
        desc: '原車尾燈模組3D開模、KIA K2500卡旺專用型。符合驗車規範：後尾燈-煞車燈-後方向燈-雙倒車燈-反光片；6 個月保固' },
      { id: 'qa-omega', cat: '鋁圈', name: 'OMEGA鋁圈升級', price: 33800, desc: 'OMEGA WHEELS。減重22公斤 & 載重值+300公斤' },
    ],
  });
  const ledFog = resolved.addons.find((item) => item.id === 'qa-star-led-fog');
  assert.equal(ledFog.warrantyMonths, 6);
  assert.deepEqual(ledFog.choices, ['黃金光', '白光']);
  assert.match(resolved.addons.find((item) => item.id === 'qa-tail').desc, /前方向燈需一併更換 LED/);
  assert.match(resolved.addons.find((item) => item.id === 'qa-omega').desc, /全銀輪圈／內黑配色/);
});

test('retires tailgate accessory options while preserving historical accessory costs and custom base costs', () => {
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v14',
    addonCategories: DEFAULT_QUOTE_PRESETS.addonCategories.filter((category) => category !== '尾門配件'),
    addons: DEFAULT_QUOTE_PRESETS.addons.filter((item) => !['qa-tailgate-step', 'qa-tailgate-remote'].includes(item.id)),
  });
  assert.equal(resolved.addons.some((item) => ['qa-tailgate-step', 'qa-tailgate-remote'].includes(item.id)), false);
  assert.equal(resolved.addonCategories.includes('尾門配件'), false);

  const costs = normalizeCostCatalog({
    key: 'costCatalog', version: 5, models: {}, addons: { 'qa-tailgate-35': { cost: 36000 } },
  });
  assert.equal(costs.addons['qa-tailgate-35'].cost, 36000);
  assert.equal(costs.addons['qa-tailgate-step'].cost, 1000);
  assert.equal(costs.addons['qa-tailgate-remote'].cost, 2000);
});

test('single-fold and double-fold tailgates share the same size-based cost', () => {
  const catalog = normalizeCostCatalog({
    key: 'costCatalog', version: 10, models: {}, addons: {
      'qa-tailgate-35': {
        cost: 35000,
        supplierCosts: [{ id: 'tailgate-vendor', supplier: '尾門廠商', modelId: '', cost: 34000 }],
      },
    },
  });
  assert.equal(resolveAddonCost(catalog, 'qa-tailgate-35', null).cost, 34000);
  assert.equal(resolveAddonCost(catalog, 'qa-tailgate-double-fold-35', null).cost, 34000);
  assert.equal(applicableSupplierCosts(catalog, 'qa-tailgate-double-fold-35', null)[0].supplier, '尾門廠商');

  const migrated = normalizeCostCatalog({
    key: 'costCatalog', version: 9, models: {}, addons: {
      'qa-tailgate-double-fold-40': { cost: 39000 },
    },
  });
  assert.equal(migrated.addons['qa-tailgate-40'].cost, 39000);
  assert.equal(resolveAddonCost(migrated, 'qa-tailgate-double-fold-40', null).cost, 39000);
});

test('separates regular and double-fold liftgates and removes retired accessory section', () => {
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v16',
    addonCategories: DEFAULT_QUOTE_PRESETS.addonCategories.filter((category) => category !== '尾門配件'),
    addons: DEFAULT_QUOTE_PRESETS.addons
      .filter((item) => !['qa-tailgate-step', 'qa-tailgate-remote'].includes(item.id))
      .map((item) => item.id.startsWith('qa-tailgate-double-fold-')
        ? { ...item, cat: '滑特(升降尾門)', group: 'g-tailgate-size' }
        : item),
  });
  assert.equal(resolved.addons.filter((item) => item.cat === '滑特(升降尾門)').length, 8);
  assert.equal(resolved.addons.filter((item) => item.cat === '雙折尾門').length, 6);
  assert.deepEqual(resolved.addons.filter((item) => item.cat === '尾門配件'), []);
  assert.deepEqual(
    resolved.addonCategories.slice(3, 6),
    ['滑特(升降尾門)', '雙折尾門', '升降尾門的油壓缸'],
  );
  assert.deepEqual(QUOTE_ADDON_SECTIONS.map((section) => [section.label, section.categories.length]), [
    ['尾門系統', 3], ['隔熱紙', 4], ['車身顏色', 3], ['車體打造', 5], ['周邊配件', 1],
  ]);
});

test('adds a peripheral accessory section with matching sale prices and costs', () => {
  const ids = [
    ['qa-k2500-sunshade', '卡旺專用遮陽簾', 1280],
    ['qa-steering-leather-cover', '卡旺方向盤皮革套', 600],
    ['qa-dashboard-mat', '卡旺專用避光墊', 589],
    ['qa-double-cab-storage-box', '雙廂貨車置物盒', 389],
    ['qa-keyless-fuel-cap', '免鑰匙油箱蓋', 599],
    ['qa-side-led-housing', '側邊 LED 方向燈殼', 1190],
    ['qa-side-led-bulb', '側邊 LED 方向燈【燈芯】', 249],
  ];
  const resolved = resolveQuotePresets({
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v28',
    addons: DEFAULT_QUOTE_PRESETS.addons.filter((item) => !ids.some(([id]) => id === item.id)),
  });
  const costs = normalizeCostCatalog({ version: 12, addons: {} });
  const section = QUOTE_ADDON_SECTIONS.find((row) => row.key === 'peripheral-accessories');
  assert.deepEqual(section.categories, ['周邊配件']);
  for (const [id, name, price] of ids) {
    const item = resolved.addons.find((row) => row.id === id);
    assert.deepEqual({ cat: item.cat, name: item.name, price: item.price }, { cat: '周邊配件', name, price });
    // 方向盤套售價改 600（2026-11-20 海報），成本＝八折 480
    assert.equal(costs.addons[id].cost, id === 'qa-steering-leather-cover' ? 480 : price, `${name}成本`);
  }
  assert.match(resolved.addons.find((item) => item.id === 'qa-side-led-housing').desc, /霧白側邊燈殼 2 顆.*橘色鹵素燈泡/);
});

test('adds body-build categories with vendor-quote placeholders', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v21',
    addonCategories: [...DEFAULT_QUOTE_PRESETS.addonCategories.filter((category) => !['客製帆布', '帆布', '升降帆布', '冷凍冷藏箱', '電動歐翼', '露營箱體'].includes(category))],
    models: [], addons: [], subsidies: [],
  });
  const section = QUOTE_ADDON_SECTIONS.find((row) => row.label === '車體打造');
  assert.deepEqual(section.categories, ['帆布', '升降帆布', '冷凍冷藏箱', '電動歐翼', '露營箱體']);
  assert.deepEqual(section.categories.map((category) => {
    const list = resolved.addons.filter((addon) => addon.cat === category);
    return [category, list.length, list.some((item) => item.pendingPrice)];
  }), [
    ['帆布', 10, true],
    ['升降帆布', 1, false],
    ['冷凍冷藏箱', 1, true],
    ['電動歐翼', 1, true],
    ['露營箱體', 1, true],
  ]);
  assert.deepEqual(
    resolved.addonCategories.slice(resolved.addonCategories.indexOf('客製車體') + 1, resolved.addonCategories.indexOf('客製車體') + 6),
    section.categories,
  );
});

test('prices confirmed canvas options at supplier cost plus five thousand; large cab is the same price as single cab', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v22',
    addonCategories: [...DEFAULT_QUOTE_PRESETS.addonCategories],
    models: [], addons: [], subsidies: [],
  });
  const expected = {
    'qa-canvas-single-standard': [14500, 19500],
    'qa-canvas-single-lowered': [15500, 20500],
    'qa-canvas-single-raised': [18000, 23000],
    'qa-canvas-double-standard': [9500, 14500],
    'qa-canvas-double-lowered': [10500, 15500],
    'qa-canvas-double-raised': [13500, 18500],
  };
  const catalog = normalizeCostCatalog({ key: 'costCatalog', version: 8, models: {}, addons: {} });
  for (const [id, [cost, sale]] of Object.entries(expected)) {
    const addon = resolved.addons.find((item) => item.id === id);
    assert.equal(addon?.price, sale);
    assert.equal(addon?.pendingPrice, undefined);
    assert.equal(catalog.addons[id]?.cost, cost);
    assert.equal(sale - cost, 5000); // 帆布利潤 5,000（使用者 2026-11-20）
  }
  // 大單廂與單廂同價、同成本（使用者 2026-11-20）
  const largeCab = resolved.addons.filter((item) => item.id.startsWith('qa-canvas-large-'));
  assert.equal(largeCab.length, 3);
  assert.deepEqual(largeCab.map((item) => [item.id, item.price, !!item.pendingPrice]).sort(),
    [['qa-canvas-large-lowered', 20500, false], ['qa-canvas-large-raised', 23000, false], ['qa-canvas-large-standard', 19500, false]]);
  const fresh = normalizeCostCatalog(null);
  assert.equal(fresh.addons['qa-canvas-large-standard'].cost, 14500);
  assert.equal(fresh.addons['qa-canvas-large-lowered'].cost, 15500);
  assert.equal(fresh.addons['qa-canvas-large-raised'].cost, 18000);
  // 上一版存進手機、還是待報價的大單廂帆布，升級後換成同價；使用者自己改過價格的不動
  const stale = resolveQuotePresets({ _catalog: 'kavan-2026-v42', addonCategories: ['客製帆布'], addons: [
    { id: 'qa-canvas-large-standard', cat: '客製帆布', name: '三面帆布－大單廂標準高', price: 0, pendingPrice: true },
    { id: 'qa-canvas-large-lowered', cat: '客製帆布', name: '三面帆布－大單廂降低版', price: 19999 }] });
  assert.equal(stale.addons.find((a) => a.id === 'qa-canvas-large-standard').price, 19500);
  assert.ok(!stale.addons.find((a) => a.id === 'qa-canvas-large-standard').pendingPrice);
  assert.equal(stale.addons.find((a) => a.id === 'qa-canvas-large-lowered').price, 19999);
  assert.ok(stale.addons.some((a) => a.id === 'qa-lift-canvas')); // 新增的升降帆布分類也會補進舊選單
  assert.equal(normalizeCostCatalog({ version: 17, models: {}, addons: {} }).addons['qa-canvas-large-raised'].cost, 18000);
  // 利潤由 3,000 調成 5,000：上一版預設價換成新價格，使用者自己改過的不動
  const oldProfit = resolveQuotePresets({ _catalog: 'kavan-2026-v43', addonCategories: ['客製帆布'], addons: [
    { id: 'qa-canvas-single-standard', cat: '客製帆布', name: '三面帆布－單廂標準高', price: 17500 },
    { id: 'qa-canvas-double-raised', cat: '客製帆布', name: '三面帆布－雙廂加高 1 台尺', price: 17000 }] });
  assert.equal(oldProfit.addons.find((a) => a.id === 'qa-canvas-single-standard').price, 19500);
  assert.equal(oldProfit.addons.find((a) => a.id === 'qa-canvas-double-raised').price, 17000);
});

test('lets a version-2 cost catalog keep edited values and intentional blanks', () => {
  const catalog = normalizeCostCatalog({
    key: 'costCatalog', version: 2,
    models: {}, addons: { 'qa-star-led-head': { cost: 3000 } },
  });
  assert.equal(catalog.addons['qa-star-led-head'].cost, 3000);
  assert.equal(catalog.addons['qa-star-led-tail'], undefined);
  assert.equal(catalog.addons['qa-truck-air-deflector'].cost, 3000);
});

test('adds supplier sheet options to existing quote menus without exposing costs', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v3', models: [], addons: [], subsidies: [],
  });
  const galvanized = resolved.addons.find((item) => item.id === 'qa-floor-galvanized');
  const galvanizedFlat = resolved.addons.find((item) => item.id === 'qa-floor-galvanized-flat');
  const film = resolved.addons.find((item) => item.id === 'qa-film-fsk-front');
  assert.equal(galvanized.name, '錏花板（鍍鋅鐵板） 台語：灰板(花紋的)');
  assert.equal(galvanizedFlat.name, '錏花平板（鍍鋅鋼板） 台語：灰板(沒花紋的)');
  assert.equal(galvanizedFlat.pendingPrice, true);
  assert.equal(resolved.addons.some((item) => item.id === 'qa-android-console-box'), false);
  assert.equal(film.price, 8000);
  assert.equal(Object.prototype.hasOwnProperty.call(film, 'cost'), false);
  for (const id of ['qa-brake-kit', 'qa-rear-dr']) assert.equal(resolved.addons.some((item) => item.id === id), false); // 已停售（使用者 2026-12-10）
  assert.ok(resolved.addons.some((item) => item.id === 'qa-rear')); // 車尾後防撞桿還有賣，已恢復
});

test('removes the nonexistent lighting bundle and marks every cargo floor as 5mm', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v19', models: [], subsidies: [],
    addonCategories: [...DEFAULT_QUOTE_PRESETS.addonCategories],
    addons: [
      { id: 'qa-lighting-custom', cat: '燈組', name: '專用燈系套裝', price: 0, pendingPrice: true },
      { id: 'qa-floor-rubber', cat: '貨斗底板', name: '貨斗橡膠底板', price: 0, pendingPrice: true, desc: '依車型報價' },
      { id: 'custom-floor', cat: '貨斗底板', name: '客製底板', price: 12000, desc: '客製施工' },
    ],
  });

  assert.equal(resolved.addons.some((item) => item.id === 'qa-lighting-custom'), false);
  const cargoFloors = resolved.addons.filter((item) => item.cat === '貨斗底板');
  assert.ok(cargoFloors.length >= 4);
  assert.ok(cargoFloors.every((item) => item.desc.includes('5mm')));
  assert.match(resolved.addons.find((item) => item.id === 'custom-floor').desc, /5mm；客製施工/);
});

test('groups window film into front glass and three cab types', () => {
  const filmItems = DEFAULT_QUOTE_PRESETS.addons.filter((item) => item.id.startsWith('qa-film-'));
  const groups = Object.groupBy(filmItems, (item) => item.cat);
  assert.deepEqual(Object.keys(groups), [
    '隔熱紙（前擋／全車型）', '隔熱紙（單廂）', '隔熱紙（大單廂）', '隔熱紙（雙廂）',
  ]);
  // 前擋多一款米其林變色膜（2026-12-10）
  assert.equal(groups['隔熱紙（前擋／全車型）'].length, 4);
  assert.ok(['隔熱紙（單廂）', '隔熱紙（大單廂）', '隔熱紙（雙廂）'].every((cat) => groups[cat].length === 3));
  assert.equal(filmItems.some((item) => item.cat === '隔熱紙'), false);
});

test('uses 4.5 percent as the default customer loan estimate', () => {
  assert.ok(DEFAULT_QUOTE_PRESETS.addons.length > 0);
  assert.ok(resolveLoanTerms(null).every((term) => term.rate === 4.5));
  assert.equal(resolveLoanTerms(null).at(-1).months, 84);
  assert.ok(resolveLoanTerms([
    { months: 12, rate: 2.88 }, { months: 24, rate: 3 }, { months: 36, rate: 3.25 },
    { months: 48, rate: 3.5 }, { months: 60, rate: 3.75 }, { months: 72, rate: 4.2 },
  ]).every((term) => term.rate === 4.5));
  assert.equal(resolveLoanTerms([
    { months: 12, rate: 4.5 }, { months: 24, rate: 4.5 }, { months: 36, rate: 4.5 },
    { months: 48, rate: 4.5 }, { months: 60, rate: 4.5 }, { months: 72, rate: 4.5 },
  ]).at(-1).months, 84);
  assert.ok(resolveLoanTerms([{ months: 96, rate: 4.5 }]).every((term) => term.months <= 84));
});

test('splits cargo floors and liftgates into quote categories with special orders pending', () => {
  const addons = DEFAULT_QUOTE_PRESETS.addons;
  assert.equal(addons.find((item) => item.id === 'qa-floor-rubber-full-s').cat, '貨斗底板');
  assert.equal(addons.some((item) => item.id === 'qa-floor-rubber'), false); // 通用橡膠底板已刪除（2026-11-20）
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-30').price, 43000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-35').price, 43000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-40').price, 46000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-45').price, 46000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-50').price, 51000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-55').price, 51000);
  assert.equal(addons.some((item) => item.id === 'qa-tailgate-30-35'), false);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-double-cylinder').price, 8000);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-double-cylinder').cat, '升降尾門的油壓缸');
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-double-cylinder').name, '雙缸油壓缸（800～1,000kg）');
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-60-special').pendingPrice, true);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-four-cylinder').pendingPrice, true);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-four-cylinder').cat, '升降尾門的油壓缸');
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-four-cylinder').name, '四缸油壓缸（約1,200kg 特製規格）');
  assert.equal(addons.some((item) => ['qa-tailgate-step', 'qa-tailgate-remote'].includes(item.id)), false);
  assert.equal(addons.find((item) => item.id === 'qa-tailgate-25').price, 40000);
  assert.match(addons.find((item) => item.id === 'qa-tailgate-25').desc, /含遙控及腳踏收合/);
  assert.deepEqual(
    addons.filter((item) => item.cat === '升降尾門的油壓缸').map((item) => item.id).sort(),
    ['qa-tailgate-double-cylinder', 'qa-tailgate-four-cylinder'],
  );
  assert.equal(addons.some((item) => (item.desc || '').includes('單缸油壓')), false);
  for (const [id, size, price] of [['35', '3.5', 43000], ['40', '4', 46000], ['45', '4.5', 46000], ['50', '5', 51000], ['55', '5.5', 51000], ['60', '6', 0]]) {
    const doubleFold = addons.find((item) => item.id === `qa-tailgate-double-fold-${id}`);
    assert.equal(doubleFold.name, `雙折尾門（${size}尺）`);
    assert.equal(doubleFold.cat, '雙折尾門');
    assert.equal(doubleFold.group, 'g-tailgate-double-fold-size');
    assert.equal(doubleFold.pendingPrice, id === '60');
    assert.equal(doubleFold.price, price);
  }
  assert.equal(addons.some((item) => item.id === 'qa-tailgate-double-fold-30'), false);
  assert.equal(addons.find((item) => item.id === 'qa-truck-air-deflector').price, 3500);
  assert.equal(addons.find((item) => item.id === 'qa-truck-air-deflector').pendingPrice, false);
});

test('moves saved tailgates into size and cylinder categories without restoring the old category', () => {
  const old = {
    ...DEFAULT_QUOTE_PRESETS,
    _catalog: 'kavan-2026-v13',
    addonCategories: DEFAULT_QUOTE_PRESETS.addonCategories
      .map((category) => category === '升降尾門的油壓缸' ? '升降尾門' : category)
      .filter((category) => !category.startsWith('隔熱紙（'))
      .concat('隔熱紙'),
    addons: DEFAULT_QUOTE_PRESETS.addons.map((item) => {
      if (item.id === 'qa-tailgate-double-cylinder') return { ...item, cat: '升降尾門', name: '雙缸油壓升級（800～1,000kg）', desc: '搭配尾門尺寸選用；由單缸基本配置升級為雙缸油壓' };
      if (item.id === 'qa-tailgate-four-cylinder') return { ...item, cat: '升降尾門', name: '四缸升降尾門（約1,200kg 特製規格）' };
      if (item.id.startsWith('qa-tailgate-double-fold-')) return { ...item, cat: '升降尾門' };
      if (/^qa-tailgate-(?:25|30|35|40|45|50|55)$/.test(item.id)) return { ...item, desc: '單缸油壓基本配置；實際配置仍依車型、載重與施工內容確認' };
      if (item.id.startsWith('qa-film-')) return { ...item, cat: '隔熱紙' };
      return item;
    }),
  };
  const upgraded = resolveQuotePresets(old);
  assert.equal(upgraded.addons.filter((item) => item.id.startsWith('qa-tailgate-double-fold-')).length, 6);
  assert.ok(upgraded.addons.filter((item) => item.id.startsWith('qa-tailgate-double-fold-'))
    .every((item) => item.cat === '雙折尾門'));
  assert.equal(upgraded.addons.find((item) => item.id === 'qa-tailgate-double-fold-35').price, 43000);
  assert.equal(upgraded.addons.find((item) => item.id === 'qa-tailgate-double-fold-35').pendingPrice, false);
  assert.equal(upgraded.addons.find((item) => item.id === 'qa-tailgate-double-fold-60').pendingPrice, true);
  assert.equal(upgraded.addonCategories.includes('升降尾門'), false);
  assert.equal(upgraded.addonCategories.includes('尾門其他配備'), false);
  assert.equal(upgraded.addonCategories.includes('升降尾門的油壓缸'), true);
  assert.equal(upgraded.addonCategories.includes('尾門配件'), false);
  assert.equal(upgraded.addons.find((item) => item.id === 'qa-tailgate-four-cylinder').cat, '升降尾門的油壓缸');
  assert.equal(upgraded.addons.some((item) => (item.desc || '').includes('單缸油壓')), false);
  assert.equal(upgraded.addonCategories.includes('隔熱紙'), false);
  assert.ok(upgraded.addons.filter((item) => item.id.startsWith('qa-film-')).every((item) => item.cat.startsWith('隔熱紙（')));
});

test('preserves a custom addon category when upgrading saved quote presets', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v8', models: [], subsidies: [],
    addons: [{ ...DEFAULT_QUOTE_PRESETS.addons.find((item) => item.id === 'qa-floor-rubber-full-s'), cat: '工地底板' }],
  });
  assert.equal(resolved.addons.find((item) => item.id === 'qa-floor-rubber-full-s').cat, '工地底板');
});

test('renames an addon category, its items and existing quote review markers without merging categories', () => {
  const presets = {
    ...DEFAULT_QUOTE_PRESETS,
    addonCategories: ['貨斗底板', '升降尾門', '自訂空分類'],
    addons: [
      { id: 'floor', cat: '貨斗底板', name: '底板', price: 10000 },
      { id: 'tail', cat: '升降尾門', name: '尾門', price: 40000 },
    ],
  };
  const renamed = renameAddonCategory(presets, '貨斗底板', '底板區');
  assert.deepEqual(renamed.addonCategories, ['底板區', '升降尾門', '自訂空分類']);
  assert.equal(renamed.addons.find((item) => item.id === 'floor').cat, '底板區');
  assert.equal(renamed.addons.find((item) => item.id === 'tail').cat, '升降尾門');
  assert.deepEqual(canonicalAddonCategories(['貨斗底板', '升降尾門'], renamed.addonCategoryAliases), ['底板區', '升降尾門']);
  assert.equal(renameAddonCategory(renamed, '底板區', '升降尾門'), renamed);
  const renamedAgain = renameAddonCategory(renamed, '底板區', '貨斗區');
  assert.deepEqual(canonicalAddonCategories(['貨斗底板', '底板區'], renamedAgain.addonCategoryAliases), ['貨斗區']);
  assert.equal(renameAddonCategory(renamedAgain, '貨斗區', '貨斗底板'), renamedAgain);
});

test('moves default tailgate sizes into the Swift category without overwriting customized names', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v9', models: [], subsidies: [],
    addonCategories: ['貨斗底板', '升降尾門', '配件'],
    addons: [
      { id: 'qa-tailgate-30', cat: '升降尾門', name: '滑特升降尾門（3尺）', price: 40000 },
      { id: 'qa-tailgate-35', cat: '我的尾門', name: '自訂款（3.5尺）', price: 42000 },
    ],
  });
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-30').name, '升降尾門（3尺）');
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-30').cat, '滑特(升降尾門)');
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-35').name, '自訂款（3.5尺）');
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-35').cat, '我的尾門');
  assert.deepEqual(resolved.addonCategories.slice(0, 5), ['貨斗底板', '滑特(升降尾門)', '雙折尾門', '升降尾門的油壓缸', '配件']);
});

test('upgrades the old pending deflector price while preserving custom edits', () => {
  const oldDefault = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v5', models: [], subsidies: [],
    addons: [{ id: 'qa-truck-air-deflector', cat: '客製車體', name: '貨車導流板', price: 0, pendingPrice: true }],
  });
  const migrated = oldDefault.addons.find((item) => item.id === 'qa-truck-air-deflector');
  assert.equal(migrated.price, 3500);
  assert.equal(migrated.pendingPrice, false);

  const customized = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v5', models: [], subsidies: [],
    addons: [{ id: 'qa-truck-air-deflector', cat: '客製車體', name: '貨車導流板', price: 4000, pendingPrice: false }],
  });
  assert.equal(customized.addons.find((item) => item.id === 'qa-truck-air-deflector').price, 4000);
});

test('renames the default leaf suspension item while preserving its customized price', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v26', models: [], subsidies: [],
    addonCategories: ['底盤強化'],
    addons: [{
      id: 'qa-leaf', cat: '底盤強化', name: '鋼板避震彈簧', price: 16800,
      desc: '支撐力及載重能力提高、強化載重行駛穩定性',
    }],
  });
  const leaf = resolved.addons.find((item) => item.id === 'qa-leaf');
  assert.equal(leaf.name, '強化支撐彈簧');
  assert.equal(leaf.price, 16800);
});

test('moves an existing four-cylinder liftgate into the cylinder-only category', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v6', models: [], subsidies: [],
    addons: [{
      id: 'qa-tailgate-four-cylinder', cat: '客製車體', name: '四缸升降尾門（特製規格）',
      price: 0, pendingPrice: true,
    }],
  });
  const fourCylinder = resolved.addons.find((item) => item.id === 'qa-tailgate-four-cylinder');
  assert.equal(fourCylinder.cat, '升降尾門的油壓缸');
  assert.equal(fourCylinder.name, '四缸油壓缸（約1,200kg 特製規格）');
  assert.equal(fourCylinder.pendingPrice, true);
});

test('splits existing combined liftgate sizes into individual quote options', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v7', models: [], subsidies: [],
    addons: [
      { id: 'qa-tailgate-30-35', cat: '升降尾門', group: 'g-tailgate-size', name: '滑特升降尾門（3～3.5尺）', price: 41000 },
      { id: 'qa-tailgate-40-45', cat: '升降尾門', group: 'g-tailgate-size', name: '滑特升降尾門（4～4.5尺）', price: 43000 },
      { id: 'qa-tailgate-50-55', cat: '升降尾門', group: 'g-tailgate-size', name: '滑特升降尾門（5～5.5尺）', price: 48000 },
    ],
  });
  assert.equal(resolved.addons.some((item) => item.id === 'qa-tailgate-30-35'), false);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-30').price, 44000);
  assert.equal(resolved.addons.find((item) => item.id === 'qa-tailgate-35').price, 44000);
  assert.ok(resolved.addons.find((item) => item.id === 'qa-tailgate-40'));
  assert.ok(resolved.addons.find((item) => item.id === 'qa-tailgate-45'));
  assert.ok(resolved.addons.find((item) => item.id === 'qa-tailgate-50'));
  assert.ok(resolved.addons.find((item) => item.id === 'qa-tailgate-55'));
});

test('upgrades the old galvanized floor name and adds the dependent console option', () => {
  const resolved = resolveQuotePresets({
    key: 'quotePresets', _catalog: 'kavan-2026-v8', models: [], subsidies: [],
    addons: [
      { id: 'qa-floor-galvanized', cat: '貨斗底板', group: 'g-cargo-floor', name: '錏花板（鍍鋅鋼板） 台語：灰板', price: 0, pendingPrice: true },
      { id: 'qa-android-surround', cat: '駕駛科技', name: '安卓＋四錄＆環景＋專用底座', price: 35000, desc: '中央置物盒另加 500 元；12 個月保固' },
    ],
  });
  assert.equal(
    resolved.addons.find((item) => item.id === 'qa-floor-galvanized').name,
    '錏花板（鍍鋅鐵板） 台語：灰板(花紋的)',
  );
  assert.equal(resolved.addons.find((item) => item.id === 'qa-android-surround').desc, '四錄、環景二選一；內含中央置物盒；1 年保固');
  assert.equal(resolved.addons.some((item) => item.id === 'qa-android-console-box'), false);
});

test('keeps an item-level color note when normalizing a saved quote', () => {
  const normalized = normalizeQuoteItems([
    { id: 'paint', catalogId: 'qa-paint1', name: '車身烤漆改色（單廂）', price: 36000, note: '珍珠白' },
  ]);
  assert.equal(normalized.items[0].note, '珍珠白');
});

test('加購中央置物盒已刪除：新舊選單都沒有，安卓機說明改成內含', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const fresh = resolveQuotePresets(null).addons;
  assert.equal(fresh.some((a) => a.id === 'qa-android-console-box'), false);
  assert.ok(fresh.find((a) => a.id === 'qa-android-flagship').desc.includes('內含中央置物盒'));
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v66', addonCategories: ['駕駛科技'], addons: [
    { id: 'qa-android-console-box', cat: '配備版本', name: '加購中央置物盒', price: 500 },
    { id: 'qa-pkg2-console-box', cat: '配備版本', name: '中央置物盒（安全科技版加購）', price: 500 },
  ] });
  assert.equal(old.addons.some((a) => a.id === 'qa-android-console-box'), false);
  assert.equal(old.addons.some((a) => a.id === 'qa-pkg2-console-box'), false);
});

test('安卓機與安全科技版都是四錄／環景二選一，舊設定升級後改名並帶入選項', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const fresh = resolveQuotePresets(null);
  for (const id of ['qa-android-surround', 'qa-pkg2']) {
    const it = fresh.addons.find((a) => a.id === id);
    assert.deepEqual(it.choices, ['四錄', '環景']);
    assert.ok(it.name.includes('擇一'));
  }
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v33', addonCategories: ['配備版本', '駕駛科技'], addons: [
    { id: 'qa-android-surround', cat: '駕駛科技', name: '安卓＋四錄＆環景＋專用底座', price: 35000 },
    { id: 'qa-pkg2', cat: '配備版本', name: '安全科技版（安卓四錄+360環景+六輪胎壓）', price: 40000 },
  ] });
  for (const id of ['qa-android-surround', 'qa-pkg2']) {
    const it = old.addons.find((a) => a.id === id);
    assert.ok(it.name.includes('擇一'), id);
    assert.deepEqual(it.choices, ['四錄', '環景'], id);
  }
});

test('雙廂高階套裝內含的配件有顏色／規格，每一組都要選（影像系統、後照鏡、霧燈、尿素桶、鋁圈），舊設定升級後帶入', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const { choiceGroupsOf } = await import('./choices.js');
  const labels = ['影像系統', '後照鏡顏色', 'X7魚眼霧燈顏色', '尿素桶防撞桿顏色', '手機架固定方式', 'OMEGA鋁圈配色'];
  const fresh = resolveQuotePresets(null).addons.find((a) => a.id === 'qa-double-cab-package');
  assert.deepEqual(choiceGroupsOf(fresh).map((g) => g.label), labels);
  assert.deepEqual(choiceGroupsOf(fresh).map((g) => g.choices), [['四錄', '環景'], ['黑', '白'], ['黃金眼', '6000K 白光'], ['橘色', '黑色'], ['重力', '磁吸'], ['全銀', '內黑']]);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v34', addonCategories: ['配備版本'], addons: [
    { id: 'qa-double-cab-package', cat: '配備版本', name: '雙廂高階套裝（17項配備）', price: 250000 },
  ] }).addons.find((a) => a.id === 'qa-double-cab-package');
  assert.deepEqual(choiceGroupsOf(old).map((g) => g.label), labels);
});

test('尿素桶防撞桿要選顏色（橘色／黑色）、OMEGA 鋁圈要選配色（全銀／內黑），舊選單升級自動補上', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const fresh = resolveQuotePresets(null).addons;
  assert.deepEqual(fresh.find((a) => a.id === 'qa-urea').choices, ['橘色', '黑色']);
  assert.deepEqual(fresh.find((a) => a.id === 'qa-omega').choices, ['全銀', '內黑']);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v51', addonCategories: ['金屬製研', '鋁圈'], addons: [
    { id: 'qa-urea', cat: '金屬製研', name: '尿素桶防撞桿', price: 5500 },
    { id: 'qa-omega', cat: '鋁圈', name: 'OMEGA鋁圈升級', price: 33800 },
  ] }).addons;
  assert.deepEqual(old.find((a) => a.id === 'qa-urea').choices, ['橘色', '黑色']);
  assert.deepEqual(old.find((a) => a.id === 'qa-omega').choices, ['全銀', '內黑']);
});

test('貨斗LED定位燈：燈組分類、售價 3590、三色擇一、成本仍為 1592', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const it = resolveQuotePresets(null).addons.find((a) => a.id === 'qa-cargo-led-marker');
  assert.equal(it.cat, '燈組');
  assert.equal(it.price, 3590);
  assert.deepEqual(it.choices, ['藍紫', '白', '紅']);
  assert.equal(normalizeCostCatalog(null).addons['qa-cargo-led-marker'].cost, 1592);
  assert.equal(normalizeCostCatalog({ version: 14, models: {}, addons: {} }).addons['qa-cargo-led-marker'].cost, 1592);
  // 舊的已存報價選單升級後也要出現
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v35', addonCategories: ['燈組'], addons: [] });
  assert.ok(old.addons.some((a) => a.id === 'qa-cargo-led-marker'));
});

test('v87 cargo LED marker price updates existing catalog while preserving prior quote prices and cost', () => {
  const id = 'qa-cargo-led-marker';
  for (const version of ['kavan-2026-v84','kavan-2026-v85','kavan-2026-v86']) {
    const old = { ...DEFAULT_QUOTE_PRESETS, _catalog: version, addons: DEFAULT_QUOTE_PRESETS.addons.map(a => a.id === id ? {...a,price:1990} : a) };
    const upgraded = resolveQuotePresets(old);
    assert.equal(upgraded.addons.find(a=>a.id===id).price,3590);
    assert.deepEqual(upgraded.addons.find(a=>a.id===id).choices,['藍紫','白','紅']);
    assert.equal(old.addons.find(a=>a.id===id).price,1990);
    assert.equal(resolveQuotePresets(upgraded).addons.find(a=>a.id===id).price,3590);
  }
  const oldQuote = {id:'old', items:[{id:'led',catalogId:id,kind:'addon',name:'貨斗LED定位燈',price:1990}]};
  assert.equal(calculateQuoteTotals(oldQuote.items).total,1990);
  const newQuote = {...oldQuote, id:'new',items:[{...oldQuote.items[0],price:3590}]};
  assert.equal(calculateQuoteTotals(newQuote.items).total,3590);
  assert.equal(buildPricingRecord({quote:newQuote,costCatalog:normalizeCostCatalog(null)}).profit,1998);
});

test('新增 BOSS 白鐵擋泥板、DR 漫反射後防撞桿（RGB）、12.3吋安卓四錄旗艦機，舊選單升級後也有', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const want = { 'qa-boss-mudflap': 3580, 'qa-rear-dr-rgb': 13800, 'qa-android-flagship': 43800 };
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v36', addonCategories: ['金屬製研'], addons: [] });
  for (const [id, price] of Object.entries(want)) {
    assert.equal(old.addons.find((a) => a.id === id)?.price, price, id);
  }
});

test('12.3吋安卓四錄旗艦機成本 35,300：依 2027 配件清單 2026-12-04（獎金 8,500），舊成本表升級也換成 35,300', async () => {
  const cat = normalizeCostCatalog(null);
  assert.equal(cat.addons['qa-android-flagship'].cost, 35300);
  assert.equal(43800 - cat.addons['qa-android-flagship'].cost, 8500);
  const up = normalizeCostCatalog({ version: 15, models: {}, addons: { 'qa-android-surround': { cost: 25000 } } });
  assert.equal(up.addons['qa-android-flagship'].cost, 35300);
});

test('貨斗橡膠墊：全封／只鋪底面（並列兩種做法）× 單廂／大單廂／雙廂 6 種，成本＋利潤 2,000；特仕版鎖住；舊選單與舊成本表升級後正確', async () => {
  const { resolveQuotePresets, DEFAULT_QUOTE_PRESETS } = await import('./crm.js');
  const want = {
    'qa-floor-rubber-full-s': ['貨斗橡膠墊－全封（單廂）', 5200], 'qa-floor-rubber-full-l': ['貨斗橡膠墊－全封（大單廂）', 4800], 'qa-floor-rubber-full-d': ['貨斗橡膠墊－全封（雙廂）', 4000],
    'qa-floor-rubber-only-s': ['貨斗橡膠墊－只鋪底面（單廂）', 2600], 'qa-floor-rubber-only-l': ['貨斗橡膠墊－只鋪底面（大單廂）', 2400], 'qa-floor-rubber-only-d': ['貨斗橡膠墊－只鋪底面（雙廂）', 2000],
  };
  const fresh = normalizeCostCatalog(null);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v37', addonCategories: ['貨斗底板'], addons: [] });
  for (const [id, [name, cost]] of Object.entries(want)) {
    const item = DEFAULT_QUOTE_PRESETS.addons.find((a) => a.id === id);
    assert.equal(item.cat, '貨斗底板', id);
    assert.equal(item.name, name);
    assert.equal(item.price, cost + 2000, id);
    assert.ok(!item.pendingPrice, id);
    assert.equal(fresh.addons[id].cost, cost, id);
    assert.ok(old.addons.some((a) => a.id === id), id);
  }
  assert.match(DEFAULT_QUOTE_PRESETS.addons.find((a) => a.id === 'qa-floor-rubber-full-s').desc, /矽利康封死/);
  assert.doesNotMatch(DEFAULT_QUOTE_PRESETS.addons.find((a) => a.id === 'qa-floor-rubber-full-s').desc, /特殊要求/);
  assert.match(DEFAULT_QUOTE_PRESETS.addons.find((a) => a.id === 'qa-floor-rubber-only-s').desc, /螺絲鎖固.*透氣/);
  // 上一版存進手機的選單：改成新名稱；使用者自己改過的名稱／價格不動
  const stale = resolveQuotePresets({ _catalog: 'kavan-2026-v39', addonCategories: ['貨斗底板'], addons: [
    { id: 'qa-floor-rubber-full-s', cat: '貨斗底板', name: '貨斗橡膠底板－全封（單廂）', price: 8200 },
    { id: 'qa-floor-rubber-only-s', cat: '貨斗底板', name: '貨斗橡膠底板－只鋪（單廂）', price: 5600 },
    { id: 'qa-floor-rubber-only-l', cat: '貨斗底板', name: '我自己取的名字', price: 9999 },
    { id: 'qa-floor-rubber-full-d', cat: '貨斗底板', name: '貨斗橡膠墊－全封（雙廂）', price: 6000, desc: '材質厚度 5mm；特殊要求：橡膠墊鋪滿、邊縫用矽利康封死' }] });
  assert.doesNotMatch(stale.addons.find((a) => a.id === 'qa-floor-rubber-full-d').desc, /特殊要求/);
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-full-s').name, '貨斗橡膠墊－全封（單廂）');
  // 上一版預設價（成本＋3,000）換成新預設（成本＋2,000）；使用者自己改過的價格不動
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-full-s').price, 7200);
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-only-s').price, 4600);
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-only-s').name, '貨斗橡膠墊－只鋪底面（單廂）');
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-only-l').name, '我自己取的名字');
  assert.equal(stale.addons.find((a) => a.id === 'qa-floor-rubber-only-l').price, 9999);
  const pkg1 = DEFAULT_QUOTE_PRESETS.addons.find((a) => a.id === 'qa-pkg1');
  for (const id of Object.keys(want)) assert.ok(pkg1.locks.includes(id), id);
  assert.ok(!pkg1.locks.includes('qa-floor-rubber'));
  const up = normalizeCostCatalog({ version: 16, models: {}, addons: { 'qa-floor-rubber-full-s': { cost: 5300 } } });
  assert.equal(up.addons['qa-floor-rubber-full-s'].cost, 5300); // 使用者自己改過的不蓋
  assert.equal(up.addons['qa-floor-rubber-only-l'].cost, 2400);
});

test('分類「客製帆布」改名「帆布」：新選單用新名稱；舊選單升級時分類與品項一起改名，使用者自己改過的名稱不動', async () => {
  const { resolveQuotePresets, DEFAULT_QUOTE_PRESETS } = await import('./crm.js');
  assert.equal(DEFAULT_QUOTE_PRESETS.addons.some((a) => a.cat === '客製帆布'), false);
  assert.ok(DEFAULT_QUOTE_PRESETS.addonCategories.includes('帆布'));
  assert.equal(DEFAULT_QUOTE_PRESETS.addonCategories.includes('客製帆布'), false);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v44', addonCategories: ['配備版本', '客製帆布', '冷凍冷藏箱'], addons: [
    { id: 'qa-canvas-single-standard', cat: '客製帆布', name: '三面帆布－單廂標準高', price: 19500 }] });
  assert.equal(old.addonCategories.includes('客製帆布'), false);
  assert.equal(old.addonCategories.filter((c) => c === '帆布').length, 1);
  assert.equal(old.addons.find((a) => a.id === 'qa-canvas-single-standard').cat, '帆布');
  assert.equal(old.addons.some((a) => a.cat === '客製帆布'), false);
  assert.equal(old.addonCategoryAliases['客製帆布'], '帆布');
  // 使用者自己把「客製帆布」改成別的名字：不動
  const custom = resolveQuotePresets({ _catalog: 'kavan-2026-v44', addonCategories: ['配備版本', '我的帆布'], addonCategoryAliases: { 客製帆布: '我的帆布' },
    addons: [{ id: 'qa-canvas-single-standard', cat: '我的帆布', name: '三面帆布－單廂標準高', price: 19500 }] });
  assert.equal(custom.addons.find((a) => a.id === 'qa-canvas-single-standard').cat, '我的帆布');
});

test('升降帆布炬方規格：售價 130,000（成本 120,000＋利潤 10,000），舊的待報價選單升級自動換新', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const it = resolveQuotePresets(null).addons.find((a) => a.id === 'qa-lift-canvas');
  assert.equal(it.price, 130000);
  assert.ok(!it.pendingPrice);
  assert.equal(it.choiceLabel, '規格');
  assert.deepEqual(it.choices, ['卡旺單廂・特殊電動升降（炬方鐵架帆布參考規格）']);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v48', addonCategories: ['升降帆布'], addons: [
    { id: 'qa-lift-canvas', cat: '升降帆布', name: '升降帆布', price: 0, pendingPrice: true },
  ] }).addons.find((a) => a.id === 'qa-lift-canvas');
  assert.equal(old.price, 130000);
  assert.ok(!old.pendingPrice);
});

test('4G GPS 車輛定位器：駕駛科技、售價 9,900、成本 8,400（2027 清單 2026-12-04）；舊選單升級會補上', async () => {
  const { resolveQuotePresets } = await import('./crm.js');
  const it = resolveQuotePresets(null).addons.find((a) => a.id === 'qa-gps-a18');
  assert.equal(it.cat, '駕駛科技');
  assert.equal(it.price, 9900);
  assert.ok(!it.pendingPrice);
  assert.match(it.desc, /永久保固/);
  assert.equal(normalizeCostCatalog(null).addons['qa-gps-a18'].cost, 8400);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v50', addonCategories: ['駕駛科技'], addons: [
    { id: 'qa-tpms-6', cat: '駕駛科技', name: '6輪胎壓偵測器', price: 5000 },
  ] }).addons;
  assert.ok(old.some((a) => a.id === 'qa-gps-a18' && a.price === 9900));
});

test('通用的「貨斗橡膠底板」已刪除：預設選單沒有，舊選單升級時也拿掉，依車型的 6 種橡膠墊留著', async () => {
  const { resolveQuotePresets, DEFAULT_QUOTE_PRESETS } = await import('./crm.js');
  assert.equal(DEFAULT_QUOTE_PRESETS.addons.some((a) => a.id === 'qa-floor-rubber'), false);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v53', addonCategories: ['貨斗底板'], addons: [
    { id: 'qa-floor-rubber', cat: '貨斗底板', name: '貨斗橡膠底板', price: 0, pendingPrice: true, desc: '材質厚度 5mm；依車型與貨斗尺寸向廠商確認價格' },
  ] }).addons;
  assert.equal(old.some((a) => a.id === 'qa-floor-rubber'), false);
  assert.equal(old.filter((a) => a.id.startsWith('qa-floor-rubber-')).length, 6);
});

test('米其林變色膜前擋與特仕版升級（2026-12-10）', () => {
  const a = (id) => DEFAULT_QUOTE_PRESETS.addons.find((x) => x.id === id);
  const film = a('qa-film-michelin-front');
  const up = a('qa-pkg1-film-upgrade');
  assert.equal(film.price, 12000);
  assert.equal(up.price, 9000);
  assert.equal(up.parentId, 'qa-pkg1');
  assert.ok(film.locks.includes('qa-pkg1-film-upgrade') && up.locks.includes('qa-film-michelin-front'));
  const costs = normalizeCostCatalog(null).addons;
  assert.equal(costs['qa-film-michelin-front'].cost, 7000);
  assert.equal(costs['qa-pkg1-film-upgrade'].cost, 7000);
  // 舊選單升級會補上
  const old = { ...DEFAULT_QUOTE_PRESETS, _catalog: 'kavan-2026-v78', addons: DEFAULT_QUOTE_PRESETS.addons.filter((x) => !['qa-film-michelin-front', 'qa-pkg1-film-upgrade'].includes(x.id)) };
  const ids = resolveQuotePresets(old).addons.map((x) => x.id);
  assert.ok(ids.includes('qa-film-michelin-front') && ids.includes('qa-pkg1-film-upgrade'));
});

test('順風板烤漆 售價 5500、成本 2500，舊選單會補上', () => {
  const resolved = resolveQuotePresets({ ...DEFAULT_QUOTE_PRESETS, _catalog: 'kavan-2026-v80', addons: DEFAULT_QUOTE_PRESETS.addons.filter((item) => item.id !== 'qa-paint-deflector') });
  const item = resolved.addons.find((row) => row.id === 'qa-paint-deflector');
  assert.deepEqual({ cat: item.cat, name: item.name, price: item.price }, { cat: '烤漆周邊', name: '順風板烤漆', price: 5500 });
  assert.equal(normalizeCostCatalog(null).addons['qa-paint-deflector'].cost, 2500);
  assert.equal(normalizeCostCatalog({ version: 32, addons: {} }).addons['qa-paint-deflector'].cost, 2500);
});

test('v86 migrates deflector paint price without changing existing quotes or other custom catalog prices', () => {
  const id = 'qa-paint-deflector';
  const old = { ...DEFAULT_QUOTE_PRESETS, _catalog: 'kavan-2026-v85',
    addons: DEFAULT_QUOTE_PRESETS.addons.map(a => a.id === id ? { ...a, price: 2500 } : a.id === 'qa-paint1' ? { ...a, price: 37000 } : a) };
  const historical = { id:'q-old', items:[{ id:'paint', kind:'addon', catalogId:id, name:'順風板烤漆', price:2500 }] };
  const migrated = resolveQuotePresets(old);
  assert.equal(migrated._catalog, 'kavan-2026-v88');
  assert.equal(migrated.addons.find(a => a.id === id).price, 5500);
  assert.equal(resolveQuotePresets(migrated).addons.find(a => a.id === id).price, 5500);
  assert.equal(migrated.addons.find(a => a.id === 'qa-paint1').price, 37000);
  assert.equal(old.addons.find(a => a.id === id).price, 2500);
  assert.equal(calculateQuoteTotals(historical.items).total, 2500);
  const current = { ...historical, id:'q-new', items:[{...historical.items[0], price:5500}] };
  assert.equal(calculateQuoteTotals(current.items).total, 5500);
  assert.equal(buildPricingRecord({ quote:current, costCatalog:normalizeCostCatalog(null) }).profit, 3000);
});

test('倒車雷達成本 2,000（v34 覆蓋舊的 3,000）', () => {
  assert.equal(normalizeCostCatalog(null).addons['qa-reverse-radar'].cost, 2000);
  assert.equal(normalizeCostCatalog({ version: 33, addons: { 'qa-reverse-radar': { cost: 3000 } } }).addons['qa-reverse-radar'].cost, 2000);
  assert.equal(normalizeCostCatalog({ version: 34, addons: { 'qa-reverse-radar': { cost: 2500 } } }).addons['qa-reverse-radar'].cost, 2500);
});

test('v81 tailgate pricing upgrades exactly once, old quote items remain intact, and new cost includes both accessories', () => {
  const oldGate = { id:'qa-tailgate-35', name:'升降尾門（3.5尺）', cat:'滑特(升降尾門)', price:42000, desc:'自訂說明' };
  const oldRemote = { id:'qa-tailgate-remote',name:'尾門遙控',cat:'尾門配件',price:2000 };
  const oldStep = { id:'qa-tailgate-step',name:'尾門腳踏',cat:'尾門配件',price:1000 };
  const old = {_catalog:'kavan-2026-v81',addonCategories:['滑特(升降尾門)','尾門配件'],addons:[oldGate,oldRemote,oldStep]};
  const once = resolveQuotePresets(old);
  const twice = resolveQuotePresets(once);
  const gate = twice.addons.find(item=>item.id===oldGate.id);
  assert.equal(gate.price,45000);
  assert.equal(gate.tailgateAccessoriesIncluded,true);
  assert.match(gate.desc,/自訂說明；含遙控及腳踏收合/);
  assert.deepEqual(gate.locks,['qa-tailgate-step','qa-tailgate-remote']);
  assert.equal(twice.addons.some(item=>['qa-tailgate-remote','qa-tailgate-step'].includes(item.id)),false);
  assert.equal(oldGate.price,42000);
  const legacy = [{id:'oldgate',catalogId:oldGate.id,kind:'addon',name:oldGate.name,price:42000},
    {id:'remote',catalogId:oldRemote.id,kind:'addon',name:oldRemote.name,price:2000},
    {id:'step',catalogId:oldStep.id,kind:'addon',name:oldStep.name,price:1000}];
  assert.deepEqual(removeBundledQuoteItems(legacy,twice.addons),legacy);
  const costs = normalizeCostCatalog({version:5,models:{},addons:{'qa-tailgate-35':{cost:36000}}});
  const historical = buildPricingRecord({quote:{id:'old',items:legacy},costCatalog:costs});
  const current = buildPricingRecord({quote:{id:'new',items:[{...legacy[0],price:45000,tailgateAccessoriesIncluded:true}]},costCatalog:costs});
  assert.equal(historical.saleTotal,current.saleTotal);
  assert.equal(historical.costTotal,current.costTotal);
  assert.equal(historical.profit,current.profit);
  assert.equal(current.lines[0].tailgateAccessoriesIncluded,true);
  assert.equal(current.lines[0].cost,39000);
});

test('車廂烤漆新增獨立品項，舊選單升級不重複，售價與成本同額', () => {
  const id = 'qa-paint-cargo-box';
  const fresh = DEFAULT_QUOTE_PRESETS.addons.find((item) => item.id === id);
  assert.deepEqual([fresh.cat, fresh.name, fresh.price], ['烤漆周邊','車廂烤漆',12000]);
  const old = { ...DEFAULT_QUOTE_PRESETS, _catalog:'kavan-2026-v82', addons: DEFAULT_QUOTE_PRESETS.addons.filter(item=>item.id!==id) };
  const upgraded = resolveQuotePresets(old);
  assert.equal(upgraded.addons.filter(item=>item.id===id).length,1);
  const custom = resolveQuotePresets({ ...old,addons:[...old.addons,{id:'custom-paint',name:'車廂烤漆',price:13000,cat:'客製車體'}] });
  assert.equal(custom.addons.filter(item=>item.name==='車廂烤漆').length,1);
  assert.equal(custom.addons.find(item=>item.id===id).price,12000);
  assert.equal(normalizeCostCatalog(null).addons[id].cost,12000);
  const costs=normalizeCostCatalog({version:34,addons:{}});
  assert.equal(costs.addons[id].cost,12000);
  const record=buildPricingRecord({quote:{id:'paint-test',items:[{id:'paint',kind:'addon',catalogId:id,name:fresh.name,price:fresh.price}]},costCatalog:costs});
  assert.equal(record.saleTotal,12000);
  assert.equal(record.costTotal,12000);
  assert.equal(record.profit,0);
});
