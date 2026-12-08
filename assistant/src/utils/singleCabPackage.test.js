// 單廂旗艦套裝（使用者 2026-12-08）：16 項、225,000、原配件價值 243,780、成本 180,180
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveQuotePresets } from './crm.js';
import { normalizeCostCatalog } from './pricing.js';
import { addonFitWarning } from './addonFit.js';

test('單廂旗艦套裝：16 項、原價加總 243,780、售價 225,000、6 組規格', () => {
  const addons = resolveQuotePresets(null).addons;
  const pkg = addons.find((a) => a.id === 'qa-single-cab-package');
  assert.equal(pkg.price, 225000);
  assert.equal(pkg.includes.length, 16);
  const sum = pkg.includes.reduce((s, id) => s + addons.find((a) => a.id === id).price, 0);
  assert.equal(sum, 243780);
  assert.ok(!pkg.includes.includes('qa-side') && !pkg.includes.includes('qa-travel-crossbar'));
  assert.equal(pkg.choiceGroups.length, 6);
  assert.ok(addons.find((a) => a.id === 'qa-pkg2-flagship-upgrade').parentIds.includes('qa-single-cab-package'));
});

test('單廂旗艦套裝：舊選單升級會補上；成本 180,180 只補沒有的', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v67', addonCategories: ['配備版本'], addons: [{ id: 'qa-pkg1', cat: '配備版本', name: '特仕版套件', price: 30000 }] }).addons;
  assert.equal(up.find((a) => a.id === 'qa-single-cab-package')?.price, 225000);
  assert.equal(normalizeCostCatalog({ version: 27, models: {}, addons: {} }).addons['qa-single-cab-package'].cost, 180180);
  assert.equal(normalizeCostCatalog({ version: 27, models: {}, addons: { 'qa-single-cab-package': { cost: 170000 } } }).addons['qa-single-cab-package'].cost, 170000);
});

test('單廂旗艦套裝：雙廂車提醒', () => {
  assert.match(addonFitWarning('qa-single-cab-package', { cab: '雙廂' }), /單廂/);
  assert.equal(addonFitWarning('qa-single-cab-package', { cab: '大單廂' }), '');
});

test('單廂旗艦套裝：選配表展開（沒有側踏、橫桿），GTR 與 BOSS 擋泥板寫進客戶需求', async () => {
  const { prefillFromQuote } = await import('./optionSheet.js');
  const quote = { items: [
    { id: 'p', kind: 'addon', catalogId: 'qa-single-cab-package', name: '單廂旗艦套裝（16項配備）', price: 225000,
      optionValue: '影像系統：四錄；後照鏡顏色：黑；X7魚眼霧燈顏色：6000K 白光；尿素桶防撞桿顏色：黑色；手機架固定方式：重力；OMEGA鋁圈配色：內黑' },
  ] };
  const { sheet, unmatched } = prefillFromQuote(null, quote);
  assert.deepEqual(unmatched, []);
  const on = (id) => !!sheet.items[id]?.on;
  for (const id of ['recorder', 'cruise', 'tpms6', 'led-mirror', 'fish-fog', 'ts', 'audio', 'urea', 'phone', 'led-inner', 'led-side', 'og', 'halo', 'chin', 'android-4rec']) assert.ok(on(id), `${id} 沒勾`);
  assert.ok(!on('step') && !on('rack') && !on('android-around'));
  assert.equal(sheet.items['led-mirror'].note, '黑');
  assert.match(sheet.needs.text, /GTR魚眼頭燈/);
  assert.match(sheet.needs.text, /BOSS白鐵擋泥板/);
});
