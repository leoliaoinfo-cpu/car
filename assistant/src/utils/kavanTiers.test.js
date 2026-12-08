// 入門／進階／高階套餐（使用者 2026-12-08 提供海報）：卡旺價、內含配件、贈品、成本
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveQuotePresets } from './crm.js';
import { normalizeCostCatalog } from './pricing.js';
import { buildQuoteMessage } from './quoteText.js';
import { matchSheetIds } from './optionSheet.js';

const addons = resolveQuotePresets(null).addons;
const costs = normalizeCostCatalog(null).addons;
const byId = (id) => addons.find((a) => a.id === id);
const TIERS = [
  ['qa-tier-entry', 70000, 86000, 2469],
  ['qa-tier-plus', 99500, 117800, 5969],
  ['qa-tier-top', 136900, 158200, 12349],
];

test('三個版本：卡旺價＝內含配件原價加總、贈品價值照海報、市場價已刪、成本＝內含配件成本加總', () => {
  for (const [id, price, market, giftValue] of TIERS) {
    const tier = byId(id);
    assert.ok(tier, id);
    assert.equal(tier.price, price, `${id} 卡旺價`);
    assert.equal(tier.marketPrice, undefined, `${id} 市場價已刪`);
    assert.equal(tier.includes.reduce((sum, x) => sum + byId(x).price, 0), price, `${id} 內含加總`);
    assert.equal(tier.gifts.reduce((sum, x) => sum + byId(x).price, 0), giftValue, `${id} 贈品價值`);
    assert.equal(costs[id].cost, tier.includes.reduce((sum, x) => sum + costs[x].cost, 0), `${id} 成本`);
    assert.equal(tier.group, 'g-kavan-tier');
  }
  assert.ok(byId('qa-double-cab-package').locks.includes('qa-tier-top'));
  assert.ok(byId('qa-pkg2-flagship-upgrade').parentIds.includes('qa-tier-entry'));
});

test('舊選單升級會補上三個版本（含贈品，市場價已刪）', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v70', addonCategories: ['配備版本'], addons: [
    { id: 'qa-pkg1', cat: '配備版本', name: '特仕版套件（行車紀錄器/GPS/踏墊/晴雨窗/隔熱紙…）', price: 30000 },
  ] }).addons;
  const top = up.find((a) => a.id === 'qa-tier-top');
  assert.equal(top?.marketPrice, undefined);
  assert.equal(top?.gifts?.length, 6);
});

test('LINE 文字：套餐寫原價，贈品寫規格', () => {
  const text = buildQuoteMessage({ customerName: '王先生', items: [
    { id: 'a', kind: 'addon', catalogId: 'qa-tier-entry', name: '入門套餐（特仕版＋安全科技版）', price: 70000, optionValue: '四錄' },
    { id: 'b', kind: 'addon', catalogId: 'qa-steering-leather-cover', name: '卡旺方向盤皮革套', price: 600, gift: true, optionValue: '石墨灰【NAPPA皮革款】' },
  ] });
  assert.match(text, /入門套餐（四錄）：\+7 萬（原價 7\.06 萬，含贈品 600 元）/);
  assert.match(text, /卡旺方向盤皮革套（石墨灰【NAPPA皮革款】）（價值 600 元）（入門套餐附贈）/);
});

test('套餐附送的贈品算進套餐原價與套餐優惠，不重複算贈品優惠；成交價不變', () => {
  const items = [
    { id: 'v', kind: 'vehicle', name: '卡旺', price: 978000 },
    { id: 'a', kind: 'addon', catalogId: 'qa-tier-entry', name: '入門套餐（特仕版＋安全科技版）', price: 70000, optionValue: '四錄' },
    { id: 'g1', kind: 'addon', catalogId: 'qa-steering-leather-cover', name: '方向盤套', price: 600, gift: true, giftFrom: 'qa-tier-entry' },
    { id: 'g2', kind: 'addon', catalogId: 'qa-dashboard-mat', name: '避光墊', price: 590, gift: true, giftFrom: 'qa-tier-entry' },
    { id: 'g3', kind: 'addon', catalogId: 'qa-k2500-sunshade', name: '遮陽簾', price: 1279, gift: true, giftFrom: 'qa-tier-entry' },
    { id: 'g4', kind: 'addon', name: '鑰匙圈', price: 300, gift: true },
  ];
  const text = buildQuoteMessage({ customerName: '王先生', items, generalDiscounts: [{ name: '專案折價', amount: 10000 }] });
  assert.match(text, /原價總計：1,050,769 元|原價總計：105\.0769 萬/);
  assert.match(text, /入門套餐優惠：-2,469 元（原價 72,469 元 → 7 萬，含贈品 2,469 元）/);
  assert.match(text, /贈品優惠：-0.03 萬/);
  assert.match(text, /總優惠 12,769 元/);
  assert.match(text, /最終優惠成交價：103\.8 萬元/);
});

test('選配表帶入：高階版展開成特仕版、安全科技版、方向盤、音響、手機架、尿素桶的格子', () => {
  const ids = matchSheetIds({ catalogId: 'qa-tier-top', name: '高階套餐（進階版＋GTR魚眼大燈＋雙手機架＋尿素桶防撞桿）', optionValue: '影像系統：環景；手機架固定方式：磁吸；尿素桶防撞桿顏色：黑色' });
  for (const x of ['android-around', 'recorder', 'tpms6', 'cruise', 'audio', 'phone', 'urea']) assert.ok(ids.includes(x), x);
  assert.ok(!ids.includes('android-4rec'));
  assert.deepEqual(matchSheetIds({ catalogId: 'qa-tier-entry', name: '入門套餐（特仕版＋安全科技版）', optionValue: '四錄' }).sort(),
    ['android-4rec', 'buzzer', 'rain', 'recorder', 'rubber', 'tint', 'tpms6'].sort());
});

import { autoBundle } from './autoBundle.js';
const pick = (id, extra = {}) => ({ id: `i-${id}`, kind: 'addon', catalogId: id, name: byId(id).name, price: String(byId(id).price), gift: false, pending: false, ...extra });

test('自動換套餐：特仕版＋安全科技版 → 入門套餐（規格帶過去、贈品帶入，金額不變）', () => {
  const { items, converted } = autoBundle([pick('qa-pkg1'), pick('qa-pkg2', { optionValue: '環景' })], addons);
  assert.deepEqual(converted, ['入門套餐（特仕版＋安全科技版）']);
  const tier = items.find((it) => it.catalogId === 'qa-tier-entry');
  assert.equal(tier.optionValue, '環景');
  assert.equal(items.filter((it) => !it.gift).reduce((s, it) => s + Number(it.price), 0), 70000);
  assert.equal(items.filter((it) => it.gift).length, 3);
  assert.ok(!items.some((it) => it.catalogId === 'qa-pkg1' || it.catalogId === 'qa-pkg2'));
});

test('自動換套餐：入門版再加多功能方向盤（拆開的定速＋音控）＋音響 → 進階版；再加 GTR、手機架、尿素桶 → 高階版', () => {
  let r = autoBundle([pick('qa-tier-entry'), pick('qa-cruise'), pick('qa-media-controls'), pick('qa-tlsound')], addons);
  assert.ok(r.items.some((it) => it.catalogId === 'qa-tier-plus'));
  assert.ok(!r.items.some((it) => ['qa-tier-entry', 'qa-cruise', 'qa-media-controls', 'qa-tlsound'].includes(it.catalogId)));
  r = autoBundle([...r.items, pick('qa-gtr'), pick('qa-phone', { optionValue: '磁吸' }), pick('qa-urea', { optionValue: '黑色' })], addons);
  const top = r.items.find((it) => it.catalogId === 'qa-tier-top');
  assert.ok(top);
  assert.equal(top.optionValue, '手機架固定方式：磁吸；尿素桶防撞桿顏色：黑色');
  assert.equal(r.items.filter((it) => it.gift).length, 6);
  assert.ok(!r.items.some((it) => it.catalogId === 'qa-tier-plus'));
});

test('自動換套餐：不夠就不換；有優惠的不動；已選雙廂套裝時不會被換成入門版；限定車廂的套裝沒選車型不換', () => {
  assert.equal(autoBundle([pick('qa-pkg1')], addons).converted.length, 0);
  assert.equal(autoBundle([pick('qa-pkg1', { discounts: [{ name: 'x', amount: '1000' }] }), pick('qa-pkg2')], addons).converted.length, 0);
  assert.equal(autoBundle([pick('qa-double-cab-package')], addons).converted.length, 0);
  const singleParts = byId('qa-single-cab-package').includes.map((id) => pick(id));
  const noModel = autoBundle(singleParts, addons);
  assert.ok(!noModel.items.some((it) => it.catalogId === 'qa-single-cab-package'));
});

test('自動換套餐：單廂車把單廂旗艦套裝 16 項都選了 → 換成單廂旗艦套裝（不是高階版）', async () => {
  const { getVehicleVariant } = await import('./vehicles.js');
  const parts = byId('qa-single-cab-package').includes.map((id) => pick(id));
  const r = autoBundle(parts, addons, { fitVariant: getVehicleVariant('qm-1') });
  assert.deepEqual(r.items.filter((it) => !it.gift).map((it) => it.catalogId), ['qa-single-cab-package']);
});

test('LINE 文字：套餐逐項列出內容，客人選的規格換進去', () => {
  const text = buildQuoteMessage({ items: [
    { id: 'a', kind: 'addon', catalogId: 'qa-tier-top', name: '高階套餐（進階版＋GTR魚眼大燈＋雙手機架＋尿素桶防撞桿）', price: 136900, optionValue: '影像系統：環景；手機架固定方式：磁吸；尿素桶防撞桿顏色：橘色' },
  ] });
  assert.match(text, /・高階套餐（環景／磁吸／橘色）：\+13\.69 萬\n　✔ 特仕版：前後行車紀錄器/);
  assert.match(text, /✔ 安全科技版：九吋安卓機、無線CarPlay、環景、6輪胎壓偵測/);
  assert.match(text, /✔ 雙手機架組（磁吸）\n　✔ 尿素桶防撞桿（橘色）/);
});

test('舊名「入門版／進階版／高階版」升級改成「○○套餐」', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v71', addonCategories: ['配備版本'], addons: [
    { id: 'qa-tier-plus', cat: '配備版本', name: '進階版（入門版＋多功能方向盤＋音響升級）', price: 99500, desc: '含入門版全部配備' },
  ] }).addons;
  const plus = up.find((a) => a.id === 'qa-tier-plus');
  assert.equal(plus.name, '進階套餐（入門套餐＋多功能方向盤＋音響升級）');
  assert.ok(!/版全部/.test(plus.desc));
});

test('LINE 文字：套餐優惠放進優惠區，原價總計含套餐原價，總優惠＝套餐＋折價＋贈品', () => {
  const text = buildQuoteMessage({ items: [
    { id: 'v', kind: 'vehicle', name: '車輛售價', price: 1038000 },
    { id: 'a', kind: 'addon', catalogId: 'qa-double-cab-package', name: '雙廂高階套裝（17項配備）', price: 250000 },
    { id: 'g', kind: 'addon', catalogId: 'qa-k2500-sunshade', name: '卡旺專用遮陽簾', price: 1280, gift: true },
  ], generalDiscounts: [{ name: '額外專案折價', amount: 28300 }] });
  assert.match(text, /雙廂高階套裝（17項配備）：\+25 萬（原價 27\.12 萬）/);
  assert.match(text, /原價總計：1,310,480 元/);
  assert.match(text, /雙廂高階套裝優惠：-2\.12 萬（原價 27\.12 萬 → 25 萬）\n額外專案折價：-2\.83 萬\n贈品優惠：-1,280 元\n總優惠 50,780 元/);
  assert.match(text, /最終優惠成交價：125\.97 萬元/);
});

test('市場價已刪：不出現在 LINE 文字；沒有贈品時三套餐不算套餐優惠', () => {
  const text = buildQuoteMessage({ items: [
    { id: 'a', kind: 'addon', catalogId: 'qa-tier-plus', name: '進階套餐（入門套餐＋多功能方向盤＋音響升級）', price: 99500, optionValue: '四錄' },
  ] });
  assert.doesNotMatch(text, /套餐優惠/);
  assert.match(text, /原價總計：9\.95 萬/);
  assert.doesNotMatch(text, /市場價/);
});

test('雙廂高階套裝／雙廂旗艦套餐改名雙廂旗艦套裝：預設、舊選單升級、選配表都認得', () => {
  assert.equal(byId('qa-double-cab-package').name, '雙廂旗艦套裝（17項配備）');
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v75', addonCategories: ['配備版本'], addons: [
    { id: 'qa-double-cab-package', cat: '配備版本', name: '雙廂高階套裝（17項配備）', price: 250000 },
  ] }).addons;
  assert.equal(up.find((a) => a.id === 'qa-double-cab-package').name, '雙廂旗艦套裝（17項配備）');
  assert.match(up.find((a) => a.id === 'qa-pkg2-flagship-upgrade').desc, /雙廂旗艦套裝/);
  const up2 = resolveQuotePresets({ _catalog: 'kavan-2026-v76', addonCategories: ['配備版本'], addons: [
    { id: 'qa-double-cab-package', cat: '配備版本', name: '雙廂旗艦套餐（17項配備）', price: 250000 },
  ] }).addons;
  assert.equal(up2.find((a) => a.id === 'qa-double-cab-package').name, '雙廂旗艦套裝（17項配備）');
  assert.ok(matchSheetIds({ name: '雙廂旗艦套裝（17項配備）', optionValue: '影像系統：四錄' }).includes('android-4rec'));
  assert.ok(matchSheetIds({ name: '雙廂旗艦套餐（17項配備）', optionValue: '影像系統：四錄' }).includes('android-4rec'));
  assert.ok(matchSheetIds({ name: '雙廂高階套裝（17項配備）', optionValue: '影像系統：四錄' }).includes('android-4rec'));
});
