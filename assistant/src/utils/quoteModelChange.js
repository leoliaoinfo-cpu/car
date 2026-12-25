// 車型更換的純函式。只產生預覽計畫，不在使用者確認前異動報價資料。
import { catalogAddonFitWarning, replacementAddonId } from './addonFit.js';
import { choiceGroupsOf, choiceLabelOf, parseChoiceValue, setChoice } from './choices.js';
import { getVehicleVariant } from './vehicles.js';

export function quoteFitVariant(modelId, modelName = '') {
  const known = getVehicleVariant(modelId);
  if (known) return known;
  const name = String(modelName);
  const cab = /大單廂/.test(name) ? '大單廂' : /雙廂/.test(name) ? '雙廂' : /單廂/.test(name) ? '單廂' : '';
  const drive = /4WD|四輪傳動|四驅/i.test(name) ? '4WD' : /2WD|後輪驅動|二驅/i.test(name) ? '2WD' : '';
  const transmission = /自排/.test(name) ? '自排' : /手排/.test(name) ? '手排' : '';
  return cab || drive || transmission ? { cab, drive, transmission } : null;
}

const isVehicle = (item) => item.kind === 'vehicle' || item.name?.trim() === '車輛售價';
const itemName = (item) => String(item.name || '').trim().replace(/\s*×\d+$/, '');
const lookup = (item, addons) => addons.find((a) => a.id === item.catalogId)
  || (item.kind === 'addon' ? addons.find((a) => a.name === itemName(item)) : null);
const addonId = (item, addons) => item.catalogId || lookup(item, addons)?.id || null;

export function quoteAddonConflicts(items, variant, addons) {
  return items.flatMap((item) => {
    if (isVehicle(item)) return [];
    const id = addonId(item, addons);
    const reason = catalogAddonFitWarning(id, variant, addons);
    return reason ? [{ item, reason, catalogId: id }] : [];
  });
}

function carryChoice(from, to, value) {
  const picked = parseChoiceValue(from, value);
  let next = '';
  for (const group of choiceGroupsOf(to)) {
    const choice = picked[group.label] || (choiceGroupsOf(from).length === 1 ? Object.values(picked)[0] : '');
    if (group.choices.includes(choice)) next = setChoice(to, next, group.label, choice);
  }
  return next;
}

function replaceItem(item, from, to) {
  const quantity = to.allowQuantity ? Math.max(1, Number(item.quantity) || 1) : 1;
  const price = to.pendingPrice ? '' : String((Number(to.price) || 0) * quantity);
  return {
    ...item, catalogId: to.id, kind: 'addon', name: quantity > 1 ? `${to.name} ×${quantity}` : to.name,
    price, quantity, pending: !!to.pendingPrice, gift: false, giftFrom: undefined,
    description: to.desc || '', optionLabel: choiceLabelOf(to), optionValue: carryChoice(from, to, item.optionValue),
    bodyHeightCm: '', vendorInquiryNote: '', discounts: [], deductions: [],
    bundlePricingMode: null, bundleIncludedIds: null, bundleExcludedIds: [],
  };
}

const parentsOf = (addon) => [...new Set([addon?.parentId, ...(addon?.parentIds || [])].filter(Boolean))];
const sizeDependent = /帆布|箱體|車廂|貨斗|尾門|車身改色|烤漆|H架|車體|防撞桿|底板/;

/** 相容留原資料；明確可替換的以新型錄價建議替換；其餘衝突須確認移除。
 * 規格／自訂件無明確相容資料時只標待核對，不假裝一定適用。 */
export function planQuoteModelChange({ items = [], fromVariant, toVariant, addons = [] }) {
  const conflicts = quoteAddonConflicts(items, toVariant, addons);
  const conflictIds = new Set(conflicts.map(({ item }) => item.id));
  const kept = items.filter((item) => !conflictIds.has(item.id));
  const occupied = new Set(kept.map((item) => addonId(item, addons)).filter(Boolean));
  const changes = [];
  const replacementById = new Map();
  for (const { item, reason, catalogId } of conflicts) {
    const candidateId = replacementAddonId(catalogId, toVariant);
    const from = lookup(item, addons);
    const to = candidateId && candidateId !== catalogId && addons.find((a) => a.id === candidateId);
    // 價格不同、配備不同的替換只能由確認視窗一次核准；贈品不能被換成付費。
    if (from && to && !item.gift && !occupied.has(to.id) && !catalogAddonFitWarning(to.id, toVariant, addons)) {
      const replacement = replaceItem(item, from, to);
      replacementById.set(item.id, replacement);
      occupied.add(to.id);
      changes.push({ item, reason, replacement });
    } else {
      changes.push({ item, reason, replacement: null });
    }
  }

  let next = items.flatMap((item) => conflictIds.has(item.id) ? (replacementById.has(item.id) ? [replacementById.get(item.id)] : []) : [item]);
  // 被撤換套裝的贈品／附屬升級，若已沒有原本支援的主項也一起列入移除（不靜默刪除）。
  const oldIds = new Set(items.map((item) => addonId(item, addons)).filter(Boolean));
  let again = true;
  while (again) {
    again = false;
    const nextIds = new Set(next.map((item) => addonId(item, addons)).filter(Boolean));
    next = next.filter((item) => {
      const parents = parentsOf(lookup(item, addons));
      const lostParent = parents.some((id) => oldIds.has(id)) && !parents.some((id) => nextIds.has(id));
      const lostGift = item.giftFrom && oldIds.has(item.giftFrom) && !nextIds.has(item.giftFrom);
      if (!lostParent && !lostGift) return true;
      changes.push({ item, reason: lostGift ? '原套裝取消，附送贈品一併移除' : '原主配備不再適用，附屬加購一併移除', replacement: null });
      again = true;
      return false;
    });
  }

  const physicalChanged = !fromVariant || !toVariant
    || fromVariant.cab !== toVariant.cab || fromVariant.drive !== toVariant.drive;
  const modelChanged = physicalChanged || fromVariant?.transmission !== toVariant?.transmission;
  const review = modelChanged ? next.flatMap((item) => {
    if (isVehicle(item) || !itemName(item)) return [];
    const addon = lookup(item, addons);
    if (!addon && (item.kind === 'addon' || sizeDependent.test(itemName(item)))) return [{ item, reason: '自訂或舊版配件，請重新確認適用性' }];
    if (!addon) return [];
    if (!toVariant?.cab || !toVariant?.drive || !toVariant?.transmission) return [{ item, reason: '自訂車型規格不完整，請確認配件適用性' }];
    if (physicalChanged && sizeDependent.test(`${addon.cat || ''} ${addon.name || ''}`)) return [{ item, reason: '尺寸、施工與報價依新車型重新確認' }];
    if (toVariant?.drive === '4WD' && /qa-(?:pkg2|tier-|tpms-6)/.test(addon.id)) return [{ item, reason: '4WD 輪胎配置不同，請核對胎壓偵測規格' }];
    return [];
  }) : [];
  return { items: next, changes, review };
}

export function applyQuoteVehicle(items, model, createId) {
  // 回選同車型由呼叫端處理；新型錄售價與車型代碼一致。
  const index = items.findIndex(isVehicle);
  const existing = index >= 0 ? items[index] : null;
  const vehicle = {
    ...(existing || {}), id: existing?.id || createId(), name: '車輛售價',
    price: String(model.price), pending: false, gift: false, kind: 'vehicle', catalogId: model.id,
    discounts: existing?.discounts || [],
  };
  return index === -1 ? [vehicle, ...items] : items.map((item, i) => i === index ? vehicle : item);
}
