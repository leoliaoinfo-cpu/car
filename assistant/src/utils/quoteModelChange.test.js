import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_QUOTE_PRESETS } from './crm.js';
import { getVehicleVariant } from './vehicles.js';
import { addonFitWarning, catalogAddonFitWarning } from './addonFit.js';
import { applyQuoteVehicle, planQuoteModelChange, quoteAddonConflicts, quoteFitVariant } from './quoteModelChange.js';

const addons = DEFAULT_QUOTE_PRESETS.addons;
const model = (id) => DEFAULT_QUOTE_PRESETS.models.find((m) => m.id === id);
const v = getVehicleVariant;
const item = (id, patch = {}) => {
  const addon = addons.find((a) => a.id === id);
  return { id: 'line-' + id, catalogId: id, kind: 'addon', name: addon?.name || id, price: String(addon?.price || 0), ...patch };
};
const vehicle = { id: 'vehicle-line', kind: 'vehicle', name: '車輛售價', price: '858000', catalogId: 'qm-2', discounts: [{ id: 'discount', name: '優惠', amount: 1000 }] };
function plan(items, from = 'qm-2', to = 'qm-6') {
  return planQuoteModelChange({ items, fromVariant: v(from), toVariant: v(to), addons });
}
test('單廂換雙廂：同系列替換、通用配件與其他費用原樣保留、車價重新帶入', () => {
  const common = item('qa-atc', { note: '保留', discounts: [{ amount: '500' }] });
  const fee = { id: 'fee', kind: 'other', name: '領牌費', price: '2000' };
  const rubber = item('qa-floor-rubber-full-s', { price: '7000', discounts: [{ amount: '100' }], note: '原需求' });
  const input = [vehicle, rubber, item('qa-canvas-single-raised'), item('qa-film-fsk-body-s'), item('qa-paint1'), item('qa-interior-led-single'), common, fee];
  const before = structuredClone(input);
  const result = plan(input);
  assert.deepEqual(input, before, '預覽不得改到原單');
  assert.equal(result.changes.length, 5);
  assert.deepEqual(result.changes.map((row) => row.replacement.catalogId), ['qa-floor-rubber-full-d','qa-canvas-double-raised','qa-film-fsk-body-d','qa-paint3','qa-interior-led-double']);
  const newRubber = result.items.find((it) => it.id === rubber.id);
  assert.equal(newRubber.price, String(addons.find((a) => a.id === 'qa-floor-rubber-full-d').price));
  assert.equal(newRubber.note, '原需求');
  assert.deepEqual(newRubber.discounts, []);
  assert.equal(result.items.find((it) => it.id === common.id), common);
  assert.equal(result.items.find((it) => it.id === fee.id), fee);
  const applied = applyQuoteVehicle(result.items, model('qm-6'), () => 'new');
  assert.equal(applied[0].id, vehicle.id);
  assert.equal(applied[0].catalogId, 'qm-6');
  assert.equal(applied[0].price, '1038000');
  assert.deepEqual(applied[0].discounts, vehicle.discounts);
  assert.equal(quoteAddonConflicts(applied, v('qm-6'), addons).length, 0);
});

test('雙廂換大單廂：不適用側踏、橫桿、置物盒去除；已選適用同類避免重複', () => {
  const selectedLarge = item('qa-canvas-large-standard');
  const result = plan([item('qa-side'),item('qa-travel-crossbar'),item('qa-double-cab-storage-box'),item('qa-canvas-double-standard'),selectedLarge], 'qm-6', 'qm-4');
  assert.equal(result.changes.length, 4);
  assert.ok(result.changes.every((x) => !x.replacement));
  assert.deepEqual(result.items, [selectedLarge]);
});

test('2WD自排換4WD手排：檢查驅動、變速箱與套裝內含件', () => {
  const pkg = item('qa-double-cab-package');
  const child = item('qa-pkg2-flagship-upgrade');
  const result = plan([pkg, child, item('qa-atc'), item('qa-shift-knob-cover'), item('qa-skid')], 'qm-6', 'qm-8');
  assert.match(catalogAddonFitWarning(pkg.catalogId, v('qm-8'), addons), /OMEGA/);
  assert.deepEqual(result.changes.map((r) => r.item.catalogId), ['qa-double-cab-package','qa-atc','qa-shift-knob-cover','qa-pkg2-flagship-upgrade']);
  assert.deepEqual(result.items.map((r) => r.catalogId), ['qa-skid']);
});

test('單廂旗艦換雙廂旗艦：共同選項保留、套裝價更新；4WD不會推薦含2WD鋁圈的套裝', () => {
  const block = item('qa-single-cab-package',{optionValue:'影像系統：四錄；後照鏡顏色：白'});
  const result = plan([block], 'qm-2','qm-6');
  const row = result.items[0];
  assert.equal(row.catalogId, 'qa-double-cab-package');
  assert.equal(row.price, '250000');
  assert.match(row.optionValue, /影像系統：四錄；後照鏡顏色：白/);
  assert.equal(plan([block], 'qm-2','qm-8').changes[0].replacement, null);
});

test('自訂件及尺寸須核對不直接刪除；未提供車型限制不推斷不相容', () => {
  const custom = { id: 'custom', kind: 'addon', name: '客製配件', price: '1234' };
  const spec = item('qa-tailgate-35');
  const result = plan([custom, spec, item('qa-pkg2')], 'qm-2','qm-8');
  assert.equal(result.changes.length, 0);
  assert.equal(result.items.length, 3);
  assert.equal(result.review.length, 3);
  assert.equal(quoteFitVariant(null,'自訂單廂 4WD 手排').cab,'單廂');
  assert.equal(quoteFitVariant(null,'其他貨車'),null);
  assert.equal(addonFitWarning('qa-canvas-single-standard', null),'');
});

test('舊報價未有型錄ID、仍以型錄品名核對；移除贈品附屬不漏',()=>{
  const legacy = item('qa-canvas-single-standard',{catalogId:null});
  const result = plan([legacy], 'qm-2','qm-6');
  assert.equal(result.changes[0].replacement.catalogId,'qa-canvas-double-standard');
  const gift = item('qa-dashboard-mat',{gift:true,giftFrom:'qa-single-cab-package'});
  assert.equal(plan([item('qa-single-cab-package'),gift], 'qm-2','qm-8').items.length,0);
});

test('僅改裝報價之車型更換可重建車價列而不動其他商品',()=>{
  const custom = item('qa-atc');
  const applied = applyQuoteVehicle([custom], model('qm-6'), () => 'v');
  assert.equal(applied[0].id,'v'); assert.equal(applied[1],custom);
});

test('DR 側邊防撞桿限單廂、大單廂 2WD，兩種 2WD 車廂互換保留原價，雙廂或 4WD 不相容', () => {
  const dr = item('qa-side-dr-yellow',{price:'25000'});
  const source = [dr];
  const before = structuredClone(source);
  for (const from of ['qm-1','qm-2','qm-3','qm-4']) {
    for (const to of ['qm-1','qm-2','qm-3','qm-4']) {
      const p = plan(source,from,to);
      assert.equal(p.changes.length,0);
      assert.deepEqual(p.items,source);
    }
    for (const to of ['qm-5','qm-6','qm-7','qm-8']) {
      const p = plan(source,from,to);
      assert.equal(p.changes.length,1);
      assert.equal(p.items.length,0);
      assert.equal(p.changes[0].replacement,null);
    }
  }
  assert.deepEqual(source,before);
});
