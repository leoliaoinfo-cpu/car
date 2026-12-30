// 配件海報（使用者 2026-11-20 提供）：新增的 7 個配件與跟現有重疊、價格相同的 6 個配件。
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveQuotePresets } from './crm.js';
import { normalizeCostCatalog } from './pricing.js';

const NEW_ITEMS = [
  ['qa-hana-ac-filter', '周邊配件', 990], ['qa-shift-knob-cover', '周邊配件', 1480], ['qa-dual-fast-charger', '周邊配件', 2180],
  ['qa-toolbox-side', '客製車體', 8680], ['qa-grille-chrome', '外觀空力', 3680],
  ['qa-armrest-pillow', '周邊配件', 820], ['qa-cooling-seat-cushion', '周邊配件', 649],
];
const SAME_PRICE = [
  ['qa-skid', 12500], ['qa-ext', 8500], ['qa-cargo-led-marker', 3590], ['qa-dashboard-mat', 589], ['qa-k2500-sunshade', 1280], ['qa-keyless-fuel-cap', 599],
];

test('配件海報：新增 7 個配件（售價照海報、成本＝售價八折），重疊的 6 個價格與海報相同', () => {
  const addons = resolveQuotePresets(null).addons;
  const costs = normalizeCostCatalog(null).addons;
  for (const [id, cat, price] of NEW_ITEMS) {
    const a = addons.find((x) => x.id === id);
    assert.ok(a, id);
    assert.equal(a.cat, cat, `${id} 分類`);
    assert.equal(a.price, price, `${id} 售價`);
    if (id !== 'qa-toolbox-side' && id !== 'qa-dual-fast-charger') assert.equal(costs[id]?.cost, Math.round(price * 0.8), `${id} 成本＝售價八折`); // 工具箱、45W 快充頭已改用 2027 清單成本
  }
  for (const [id, price] of SAME_PRICE) assert.equal(addons.find((x) => x.id === id).price, price, id);
  assert.equal(new Set(addons.map((a) => a.id)).size, addons.length); // 沒有重複的品項
  assert.match(addons.find((x) => x.id === 'qa-skid').desc, /噴砂橘/);
});

test('配件海報：舊選單升級會補上新配件與補充說明', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v54', addonCategories: ['周邊配件', '金屬製研'], addons: [
    { id: 'qa-k2500-sunshade', cat: '周邊配件', name: '卡旺專用遮陽簾', price: 1280 },
    { id: 'qa-skid', cat: '金屬製研', name: '4WD 專用鋁合金下護板', price: 12500, desc: '適用六期卡旺；原車鎖點結構穩固、防止跳石汙漬擊中中冷器' },
  ] }).addons;
  for (const [id, , price] of NEW_ITEMS) assert.equal(up.find((x) => x.id === id)?.price, price, id);
  assert.match(up.find((x) => x.id === 'qa-k2500-sunshade').desc, /網紗層/);
  assert.match(up.find((x) => x.id === 'qa-skid').desc, /噴砂橘/);
});

test('配件海報：舊成本表升級會補上八折成本，使用者已填的不蓋', () => {
  const up = normalizeCostCatalog({ version: 20, models: {}, addons: { 'qa-armrest-pillow': { cost: 700 } } }).addons;
  assert.equal(up['qa-armrest-pillow'].cost, 700); // 自己填過的不動
  assert.equal(up['qa-hana-ac-filter'].cost, 792);
  assert.equal(up['qa-toolbox-side'].cost, 7180); // 2027 清單 2026-12-04 更新（原八折 6,944）
});

test('方向盤套改 600（海報為準）：預設 600、舊選單的 499 升級換成 600、自己改過價格的不動；LED 側邊照地燈與警示喇叭維持系統原價', () => {
  const addons = resolveQuotePresets(null).addons;
  const price = (list, id) => list.find((a) => a.id === id)?.price;
  assert.equal(price(addons, 'qa-steering-leather-cover'), 600);
  assert.equal(price(addons, 'qa-puddle-lamp'), 3500); // 用系統的，不是海報的 2,490
  assert.equal(price(addons, 'qa-speaker'), 2800); // 用系統的，不是海報的 2,280
  const mk = (p) => resolveQuotePresets({ _catalog: 'kavan-2026-v55', addonCategories: ['周邊配件'], addons: [
    { id: 'qa-steering-leather-cover', cat: '周邊配件', name: '卡旺方向盤皮革套', price: p },
  ] }).addons;
  assert.equal(price(mk(499), 'qa-steering-leather-cover'), 600);
  assert.equal(price(mk(550), 'qa-steering-leather-cover'), 550);
});

test('方向盤套：4 種款式要選、成本＝售價 600 的八折 480（舊成本表的 499 升級換成 480），舊選單升級也帶入款式', async () => {
  const { choiceGroupsOf } = await import('./choices.js');
  const a = resolveQuotePresets(null).addons.find((x) => x.id === 'qa-steering-leather-cover');
  assert.equal(a.price, 600);
  assert.deepEqual(choiceGroupsOf(a).map((g) => g.label), ['款式']);
  assert.deepEqual(a.choices, ['石墨灰【NAPPA皮革款】', '硫石紅【NAPPA皮革款】', '岩石棕色【NAPPA皮革款】', '紅色縫線【透氣牛皮+系列】']);
  assert.equal(normalizeCostCatalog(null).addons['qa-steering-leather-cover'].cost, 480);
  assert.equal(normalizeCostCatalog({ version: 21, models: {}, addons: { 'qa-steering-leather-cover': { cost: 499 } } }).addons['qa-steering-leather-cover'].cost, 480);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v56', addonCategories: ['周邊配件'], addons: [
    { id: 'qa-steering-leather-cover', cat: '周邊配件', name: '卡旺方向盤皮革套', price: 499 },
  ] }).addons.find((x) => x.id === 'qa-steering-leather-cover');
  assert.equal(old.price, 600);
  assert.equal(old.choices.length, 4);
});

test('安全科技版升級 12.3吋旗艦機：補價差 9,800、選了安全科技版才出現、與單買旗艦機互鎖，舊選單升級會補上', () => {
  const addons = resolveQuotePresets(null).addons;
  const up = addons.find((a) => a.id === 'qa-pkg2-flagship-upgrade');
  assert.equal(up.price, 9800);
  assert.equal(up.parentId, 'qa-pkg2');
  assert.ok(up.locks.includes('qa-android-flagship'));
  assert.ok(addons.find((a) => a.id === 'qa-android-flagship').locks.includes('qa-pkg2-flagship-upgrade'));
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v57', addonCategories: ['配備版本'], addons: [
    { id: 'qa-pkg2', cat: '配備版本', name: '安全科技版', price: 40000 },
  ] }).addons;
  assert.equal(old.find((a) => a.id === 'qa-pkg2-flagship-upgrade')?.price, 9800);
});

test('安全科技版升級旗艦機成本 9,800（新舊成本表都有）', () => {
  assert.equal(normalizeCostCatalog({ version: 22, models: {}, addons: {} }).addons['qa-pkg2-flagship-upgrade'].cost, 9800);
});

test('磁吸工作燈：售價 589、成本 471（八折），舊選單與舊成本表升級都會補上', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v59', addonCategories: ['燈組'], addons: [{ id: 'qa-puddle-lamp', cat: '燈組', name: 'LED 側邊照地燈', price: 3500 }] }).addons;
  assert.equal(up.find((a) => a.id === 'qa-magnetic-work-light')?.price, 589);
  assert.equal(normalizeCostCatalog({ version: 23, models: {}, addons: {} }).addons['qa-magnetic-work-light'].cost, 471);
});

test('旗艦機升級也能掛在雙廂高階套裝；倒車雷達 3,500', () => {
  const addons = resolveQuotePresets(null).addons;
  assert.ok(addons.find((a) => a.id === 'qa-pkg2-flagship-upgrade').parentIds.includes('qa-double-cab-package'));
  assert.equal(addons.find((a) => a.id === 'qa-reverse-radar')?.price, 3500);
});

test('磁吸工作燈可選數量：目錄有 allowQuantity、舊選單升級補上、成本乘數量、配件核對帶數量', () => {
  const addons = resolveQuotePresets(null).addons;
  assert.equal(addons.find((a) => a.id === 'qa-magnetic-work-light').allowQuantity, true);
  const old = resolveQuotePresets({ _catalog: 'kavan-2026-v61', addonCategories: ['燈組'], addons: [
    { id: 'qa-magnetic-work-light', cat: '燈組', name: '磁吸工作燈', price: 589 },
  ] }).addons;
  assert.equal(old.find((a) => a.id === 'qa-magnetic-work-light').allowQuantity, true);
});

test('鋁合金腳踏板：售價 1,880、成本 1,504（八折），舊選單與舊成本表升級都會補上', () => {
  const up = resolveQuotePresets({ _catalog: 'kavan-2026-v62', addonCategories: ['金屬製研'], addons: [{ id: 'qa-side', cat: '金屬製研', name: '雙廂專用滑行側踏組', price: 18900 }] }).addons;
  assert.equal(up.find((a) => a.id === 'qa-alu-step')?.price, 1880);
  assert.equal(normalizeCostCatalog({ version: 24, models: {}, addons: {} }).addons['qa-alu-step'].cost, 1504);
});

test('HAASH 黃金側邊燈新增，DR 單廂、大單廂 2WD 側邊防撞桿沿用原品項，舊 LED 照地燈維持', async () => {
  const { catalogAddonFitWarning } = await import('./addonFit.js');
  const goldenId = 'qa-haash-golden-side-lamp';
  const drId = 'qa-side-dr-yellow';
  const fresh = resolveQuotePresets(null).addons;
  const lamp = fresh.find(a => a.id === goldenId);
  assert.deepEqual([lamp.cat, lamp.name, lamp.price], ['燈組','HAASH 黃金側邊燈',4680]);
  assert.equal(lamp.warrantyMonths, undefined);
  assert.equal(normalizeCostCatalog(null).addons[goldenId]?.cost, undefined);
  assert.equal(fresh.find(a=>a.id==='qa-puddle-lamp').price,3500);
  const dr = fresh.find(a => a.id === drId);
  assert.equal(dr.price,25800);
  assert.match(dr.desc,/漫反射側邊照地燈/);
  assert.equal(normalizeCostCatalog(null).addons[drId].cost,22800);
  assert.equal(catalogAddonFitWarning(drId,{cab:'單廂',drive:'2WD'},fresh),'');
  assert.equal(catalogAddonFitWarning(drId,{cab:'大單廂',drive:'2WD'},fresh),'');
  assert.match(catalogAddonFitWarning(drId,{cab:'單廂',drive:'4WD'},fresh),/2WD/);
  assert.match(catalogAddonFitWarning(drId,{cab:'雙廂',drive:'2WD'},fresh),/單廂、大單廂/);
  assert.match(catalogAddonFitWarning(drId,{cab:'雙廂'},fresh),/大單廂/);
  const old = {_catalog:'kavan-2026-v83',addonCategories:['燈組','金屬製研'],addons:[{...dr,desc:'大單廂專用；6 個月保固'},fresh.find(a=>a.id==='qa-puddle-lamp')]};
  const up = resolveQuotePresets(old);
  assert.equal(up.addons.filter(a=>a.id===goldenId).length,1);
  assert.equal(up.addons.filter(a=>a.id===drId).length,1);
  assert.match(up.addons.find(a=>a.id===drId).desc,/漫反射側邊照地燈/);
  assert.equal(resolveQuotePresets(up).addons.filter(a=>a.id===goldenId).length,1);
  assert.equal(old.addons[0].desc,'大單廂專用；6 個月保固');
});

test('v88 只更新 DR 側邊防撞桿適用範圍，保留舊報價與 v87 客製價及備註', () => {
  const id = 'qa-side-dr-yellow';
  const presets = resolveQuotePresets(null);
  const oldDescription = '大單廂專用；含 DR 漫反射側邊照地燈；原車鎖點安裝；保護原車電池與油桶；平整踏面；6 個月保固';
  const old = { ...presets, _catalog:'kavan-2026-v87', addons:presets.addons.map(a=>a.id===id?{...a,desc:oldDescription}:a.id==='qa-cargo-led-marker'?{...a,price:3600}:a) };
  const migrated = resolveQuotePresets(old);
  const dr = migrated.addons.find(a=>a.id===id);
  assert.equal(migrated._catalog,'kavan-2026-v88');
  assert.equal(dr.price,25800);
  assert.match(dr.desc,/單廂、大單廂適用，限 2WD/);
  assert.match(dr.desc,/含 DR 漫反射側邊照地燈/);
  assert.equal(old.addons.find(a=>a.id===id).desc,oldDescription);
  assert.equal(migrated.addons.find(a=>a.id==='qa-cargo-led-marker').price,3600);
  assert.deepEqual(resolveQuotePresets(migrated),migrated);
  const custom = resolveQuotePresets({...old,addons:old.addons.map(a=>a.id===id?{...a,price:26000,desc:'大單廂專用；客製施工備註'}:a)}).addons.find(a=>a.id===id);
  assert.equal(custom.price,26000);
  assert.match(custom.desc,/單廂、大單廂適用，限 2WD；客製施工備註/);
  assert.equal(normalizeCostCatalog(null).addons[id].cost,22800);
});
