// 報價自動換成套餐（使用者 2026-12-08：選配剛好湊滿某個套餐的全部配件，就自動換成那個套餐，不用自己發現）
// 純函式，QuoteModal 每次加選配件後呼叫。
import { bundledAddonIds } from './crm.js';
import { choiceGroupsOf, choiceLabelOf } from './choices.js';
import { addonFitRule, catalogAddonFitWarning } from './addonFit.js';

let seq = 0;
const newId = () => `qi-auto-${Date.now().toString(36)}-${(seq += 1)}`;

/** 套裝附送的贈品帶進報價（已經有同一項付費的改成贈送、保留規格）。回傳新清單。 */
export function addPackageGifts(list, pkg, addons) {
  let base = list;
  const extra = [];
  for (const giftId of pkg.gifts || []) {
    const giftAddon = addons.find((x) => x.id === giftId);
    if (!giftAddon) continue;
    const existing = base.find((it) => it.catalogId === giftId);
    if (existing?.gift) continue;
    const value = {
      name: giftAddon.name, price: String(giftAddon.price), pending: false, gift: true, giftFrom: pkg.id,
      kind: 'addon', catalogId: giftId, description: giftAddon.desc || '', note: '',
      optionLabel: choiceLabelOf(giftAddon), optionValue: existing?.optionValue || '',
      bodyHeightCm: '', vendorInquiryNote: '', discounts: [], deductions: [],
    };
    if (existing) base = base.map((it) => (it.id === existing.id ? { ...it, ...value } : it));
    else extra.push({ id: newId(), ...value });
  }
  return [...base, ...extra];
}

const hasMoneyTweaks = (it) => (it.discounts || []).some((d) => Number(d.amount) > 0)
  || (it.deductions || []).some((d) => Number(d.amount) > 0);

/** 把拆開的規格帶到套裝上：套裝的每一組規格，找被換掉的配件裡選過、而且是該組選項之一的值。 */
function mergedOption(pkg, removed) {
  const groups = choiceGroupsOf(pkg);
  if (!groups.length) return '';
  const values = removed.flatMap((it) => String(it.optionValue || '').split('；')
    .map((part) => part.slice(part.indexOf('：') + 1).trim()).filter(Boolean));
  const picks = groups.map((g) => g.choices.find((c) => values.includes(c)) || '');
  if (groups.length === 1) return picks[0];
  if (picks.every((x) => !x)) return '';
  return groups.map((g, i) => (picks[i] ? `${g.label}：${picks[i]}` : '')).filter(Boolean).join('；');
}

/**
 * 找出已選配件剛好湊滿的套裝，換成套裝（挑內含最多的那個，換完再找一次）。
 * - 只算付費的配件（贈品、待報價不算）；有優惠或扣項的配件不動（避免丟掉金額設定）
 * - 套裝和目前選的東西重疊鎖定、或不適用這台車型的，不換
 * - 已選的小套裝（例：入門套餐）被大套裝完整包含時一起換掉（連同它附送的贈品）
 * 回傳 { items, converted: [套裝名稱] }
 */
export function autoBundle(items, addons, { fitVariant = null } = {}) {
  let list = items;
  const converted = [];
  const byId = new Map(addons.map((a) => [a.id, a]));
  const expanded = (id) => new Set([id, ...bundledAddonIds(addons, id)]);
  for (let round = 0; round < 5; round += 1) {
    const paid = list.filter((it) => it.catalogId && !it.gift && !it.pending);
    const selectedIds = new Set(paid.map((it) => it.catalogId));
    // 目前選的東西鎖住的項目（套裝互鎖、重疊規則）
    const locked = new Set();
    for (const id of selectedIds) for (const holder of expanded(id)) for (const x of byId.get(holder)?.locks || []) locked.add(x);
    const covered = new Set();
    for (const id of selectedIds) for (const x of expanded(id)) covered.add(x);
    const isCovered = (id) => covered.has(id)
      || ((byId.get(id)?.includes || []).length > 0 && byId.get(id).includes.every(isCovered));
    let best = null;
    for (const pkg of addons) {
      if (!pkg.includes?.length || selectedIds.has(pkg.id) || locked.has(pkg.id) || pkg.pendingPrice) continue;
      // 有限定車型的套裝（雙廂／單廂套裝）：沒選車型或不適用就不自動換
      if (addonFitRule(pkg.id) && !fitVariant) continue;
      if (catalogAddonFitWarning(pkg.id, fitVariant, addons)) continue;
      if (!pkg.includes.every(isCovered)) continue;
      const inside = expanded(pkg.id);
      // 要被換掉的配件：本身在套裝裡，或是完全被套裝包含的小套裝
      const removed = paid.filter((it) => it.catalogId !== pkg.id && (inside.has(it.catalogId)
        || ((byId.get(it.catalogId)?.includes || []).length > 0 && bundledAddonIds(addons, it.catalogId).every((x) => inside.has(x)))));
      // 提供覆蓋的已選項目必須全部會被換掉（例：已選雙廂套裝時不會「換成」入門套餐）
      const providers = paid.filter((it) => [...expanded(it.catalogId)].some((x) => pkg.includes.includes(x) || inside.has(x)));
      if (providers.some((it) => !removed.includes(it))) continue;
      if (!removed.length || removed.some(hasMoneyTweaks)) continue;
      if (!best || inside.size > best.inside.size) best = { pkg, inside, removed };
    }
    if (!best) break;
    const { pkg, removed } = best;
    const removedIds = new Set(removed.map((it) => it.id));
    const removedPkgIds = new Set(removed.map((it) => it.catalogId));
    const notes = removed.map((it) => String(it.note || '').trim()).filter(Boolean);
    const pkgItem = {
      id: newId(), name: pkg.name, price: String(pkg.price), pending: false, gift: false, kind: 'addon', catalogId: pkg.id,
      description: pkg.desc || '', note: [...new Set(notes)].join('；'), optionLabel: choiceLabelOf(pkg), optionValue: mergedOption(pkg, removed),
      bodyHeightCm: '', vendorInquiryNote: '', discounts: [], deductions: [], autoBundled: true,
    };
    const firstIdx = list.findIndex((it) => removedIds.has(it.id));
    const kept = list.filter((it) => !removedIds.has(it.id) && !(it.giftFrom && removedPkgIds.has(it.giftFrom)));
    const insertAt = list.slice(0, firstIdx).filter((it) => kept.includes(it)).length;
    list = addPackageGifts([...kept.slice(0, insertAt), pkgItem, ...kept.slice(insertAt)], pkg, addons);
    converted.push(pkg.name);
  }
  return { items: list, converted };
}
