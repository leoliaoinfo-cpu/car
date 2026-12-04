// 配件「綁定規則」（這類配件固定給誰做／公司自己處理）：存在 settings 的 stockBindings 列，隨雲端同步。
import { db } from './db';

const KEY = 'stockBindings';
const clean = (rules) => (Array.isArray(rules) ? rules : [])
  .filter((r) => r && String(r.match || '').trim() && (r.kind === 'company' || (r.kind === 'supplier' && r.supplierId)))
  .map((r) => ({ id: String(r.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`), match: String(r.match).trim(),
    label: String(r.label || ''), kind: r.kind, supplierId: r.kind === 'supplier' ? String(r.supplierId) : '' }));

export async function loadStockBindings() {
  const row = await db.get('settings', KEY).catch(() => null);
  return clean(row?.rules);
}

export async function saveStockBindings(rules) {
  const next = clean(rules);
  await db.put('settings', { key: KEY, rules: next, updatedAt: new Date().toISOString() });
  return next;
}

/** 新增或取代同一個 match 的規則。 */
export async function upsertStockBinding(rule) {
  const rules = await loadStockBindings();
  return saveStockBindings([...rules.filter((r) => r.match !== rule.match), rule]);
}
