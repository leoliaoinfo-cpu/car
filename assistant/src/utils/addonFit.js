import { paintComboCab, replacePaintComboId } from './paintCombos.js';
// 依既有卡旺型錄／明確車型限制判斷；未有依據的品項不猜測為不適用。
export const ADDON_FIT = {
  'qa-atc': { drive: '2WD' },
  'qa-omega': { drive: '2WD' },
  'qa-skid': { drive: '4WD' },
  'qa-side': { cabs: ['雙廂'] },
  'qa-single-cab-package': { cabs: ['單廂', '大單廂'] },
  'qa-double-cab-package': { cabs: ['雙廂'] },
  'qa-roof': { cabs: ['雙廂'] },
  'qa-travel-crossbar': { cabs: ['雙廂'] },
  'qa-double-cab-storage-box': { cabs: ['雙廂'] },
  'qa-side-dr-yellow': { cabs: ['單廂', '大單廂'], drive: '2WD' },
  'qa-interior-led-single': { cabs: ['單廂', '大單廂'] },
  'qa-interior-led-double': { cabs: ['雙廂'] },
  'qa-shift-knob-cover': { trans: '自排' },
};
const SUFFIX_CABS = { s: '單廂', l: '大單廂', d: '雙廂' };
const CANVAS_CABS = { single: '單廂', large: '大單廂', double: '雙廂' };
const CAB_SUFFIX = { 單廂: 's', 大單廂: 'l', 雙廂: 'd' };
const CAB_CANVAS = { 單廂: 'single', 大單廂: 'large', 雙廂: 'double' };

export function addonFitRule(addonId) {
  const paintCab = paintComboCab(addonId);
  if (paintCab) return { cabs: [paintCab] };
  const explicit = ADDON_FIT[addonId];
  if (explicit) return explicit;
  const suffix = /^(?:qa-floor-rubber-(?:full|only)|qa-film-(?:fsk|smith|3m)-body)-([sld])$/.exec(addonId || '');
  if (suffix) return { cabs: [SUFFIX_CABS[suffix[1]]] };
  const canvas = /^qa-canvas-(single|large|double)-(?:standard|lowered|raised)$/.exec(addonId || '');
  return canvas ? { cabs: [CANVAS_CABS[canvas[1]]] } : null;
}

/** 回傳確定不適用的原因；尚無資料不視為衝突。 */
export function addonFitWarning(addonId, variant) {
  const rule = addonFitRule(addonId);
  if (!rule || !variant) return '';
  if (rule.drive && variant.drive && variant.drive !== rule.drive) return `適用 ${rule.drive}，這台是 ${variant.drive}`;
  if (rule.cabs && variant.cab && !rule.cabs.includes(variant.cab)) return `適用${rule.cabs.join('、')}，這台是${variant.cab}`;
  if (rule.trans && variant.transmission && variant.transmission !== rule.trans) return `適用${rule.trans}，這台是${variant.transmission}`;
  return '';
}

/** 檢查套裝內含品（含巢狀套裝）和贈品，不能只看套裝本身名稱。 */
export function catalogAddonFitWarning(addonId, variant, addons = [], visited = new Set()) {
  if (!addonId || visited.has(addonId)) return '';
  visited.add(addonId);
  const direct = addonFitWarning(addonId, variant);
  if (direct) return direct;
  const addon = addons.find((row) => row.id === addonId);
  for (const id of [...(addon?.includes || []), ...(addon?.gifts || [])]) {
    const reason = catalogAddonFitWarning(id, variant, addons, visited);
    if (reason) return `內含${addons.find((row) => row.id === id)?.name || id}：${reason}`;
  }
  return '';
}

/** 僅對型錄中明確的一一對應系列建議新版，不猜測其他配件等同。 */
export function replacementAddonId(id, variant) {
  const cab = variant?.cab;
  if (!CAB_SUFFIX[cab]) return null;
  if (/^(?:qa-floor-rubber-(?:full|only)|qa-film-(?:fsk|smith|3m)-body)-[sld]$/.test(id)) return id.slice(0, -1) + CAB_SUFFIX[cab];
  const canvas = /^(qa-canvas-)(?:single|large|double)(-(?:standard|lowered|raised))$/.exec(id);
  if (canvas) return canvas[1] + CAB_CANVAS[cab] + canvas[2];
  const paint = replacePaintComboId(id, cab);
  if (paint) return paint;
  if (/^qa-interior-led-(single|double)$/.test(id)) return cab === '雙廂' ? 'qa-interior-led-double' : 'qa-interior-led-single';
  if (/^qa-(single|double)-cab-package$/.test(id)) return cab === '雙廂' ? 'qa-double-cab-package' : 'qa-single-cab-package';
  return null;
}
