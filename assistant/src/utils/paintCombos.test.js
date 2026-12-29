import test from 'node:test';
import assert from 'node:assert/strict';
import { PAINT_COMBO_ADDONS, PAINT_COMBO_COSTS, isPaintCombo, isPaintSelection, paintComboCab } from './paintCombos.js';
import { addonFitWarning, replacementAddonId } from './addonFit.js';
import { planQuoteModelChange } from './quoteModelChange.js';
import { resolveQuotePresets } from './crm.js';
import { buildPricingRecord, normalizeCostCatalog } from './pricing.js';

test('12 mutually exclusive body paint options, cab fit and cross-cab replacements preserve finish', () => {
  const addons = resolveQuotePresets(null).addons;
  assert.equal(PAINT_COMBO_ADDONS.length, 12);
  for (const a of PAINT_COMBO_ADDONS) {
    assert.equal(a.group, 'g-paint');
    for (const cab of ['單廂', '大單廂', '雙廂']) {
      assert.equal(Boolean(addonFitWarning(a.id, {cab})), paintComboCab(a.id) !== cab);
      const repl = replacementAddonId(a.id, {cab});
      assert.equal(paintComboCab(repl), cab);
      assert.equal(repl.replace(/^qa-paint\d/, ''), a.id.replace(/^qa-paint\d/, ''));
      if (paintComboCab(a.id) !== cab) {
        const item = {id:'paint', kind:'addon', catalogId:a.id, name:a.name, price:a.price, note:'深灰'};
        const plan = planQuoteModelChange({items:[item], fromVariant:{cab:paintComboCab(a.id)}, toVariant:{cab}, addons});
        assert.equal(plan.items[0].catalogId, repl);
        assert.equal(Number(plan.items[0].price), addons.find(x=>x.id===repl).price);
        assert.equal(plan.items[0].note, '深灰');
        assert.equal(item.price, a.price);
      }
    }
  }
  assert.equal(Object.keys(PAINT_COMBO_COSTS).length, 9);
  assert.ok(isPaintCombo('qa-paint1-pearl'));
  assert.ok(isPaintSelection('qa-paint-pearl'));
  assert.ok(isPaintSelection('qa-paintm'));
  assert.ok(!isPaintSelection('qa-paint-cargo-box'));
});

test('retired upgrades keep historic costs; full combinations have 3000 margin without double billing', () => {
  const costs=normalizeCostCatalog(null);
  const oldItems = [
    {id:'base', catalogId:'qa-paint1', kind:'addon', name:'車身烤漆改色（單廂）', price:36000},
    {id:'p', catalogId:'qa-paint-pearl', kind:'addon', name:'珍珠漆工法', price:8000},
    {id:'m', catalogId:'qa-paintm', kind:'addon', name:'消光霧面升級', price:8000},
  ];
  const old = buildPricingRecord({quote:{id:'old',items:oldItems},costCatalog:costs});
  const combo = PAINT_COMBO_ADDONS.find(a=>a.id==='qa-paint1-pearl-matte');
  const fresh = buildPricingRecord({quote:{id:'new',items:[{id:'combo',catalogId:combo.id,kind:'addon',name:combo.name,price:combo.price}]},costCatalog:costs});
  assert.equal(old.lines.length,3);
  assert.equal(fresh.lines.length,1);
  assert.equal(old.lines.reduce((acc,l)=>acc+l.salePrice,0),52000);
  assert.equal(fresh.lines[0].salePrice,52000);
  assert.equal(fresh.lines[0].cost,49000);
});
