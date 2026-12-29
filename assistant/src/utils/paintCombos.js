// 完整烤漆售價組合，與客戶型錄一致；既有 3 個素色 ID 保留，舊加價項僅供歷史報價識別。
const CABS = [
  { n: 1, cab: '單廂', price: 36000, cost: 33000 },
  { n: 2, cab: '大單廂', price: 37000, cost: 34000 },
  { n: 3, cab: '雙廂', price: 39000, cost: 36000 },
];
const FINISHES = [
  { suffix: '', label: '素色', extra: 0, desc: '一般素色' },
  { suffix: '-pearl', label: '珍珠漆', extra: 8000, desc: '珍珠漆工法' },
  { suffix: '-matte', label: '消光霧面', extra: 8000, desc: '消光霧面（30 度），雙層消光漆' },
  { suffix: '-pearl-matte', label: '珍珠＋消光', extra: 16000, desc: '珍珠漆工法＋消光霧面（30 度），雙層消光漆' },
];
const entries = CABS.flatMap(c => FINISHES.map(f => ({
  id: `qa-paint${c.n}${f.suffix}`,
  cab: c.cab, suffix: f.suffix, price: c.price + f.extra, cost: c.cost + f.extra,
  name: `車身烤漆改色（${c.cab}｜${f.label}）`,
  desc: `烤漆爐烘烤；${f.desc}；完整組合售價`,
})));
export const PAINT_LEGACY_UPGRADES = ['qa-paintm', 'qa-paint-pearl'];
export const PAINT_COMBO_ADDONS = entries.map(({ id, name, price, desc }) => ({
  id, name, price, desc, cat: '車身改色', group: 'g-paint',
}));
export const PAINT_COMBO_COSTS = Object.fromEntries(entries.filter(e => e.suffix).map(e => [e.id, { cost: e.cost }]));
export const isPaintCombo = id => entries.some(e => e.id === id);
export const paintComboCab = id => entries.find(e => e.id === id)?.cab;
export function replacePaintComboId(id, cab) {
  const from = entries.find(e => e.id === id);
  return from ? entries.find(e => e.cab === cab && e.suffix === from.suffix)?.id || null : null;
}
// 舊報價留原樣，僅當業務主動換選工法時移除舊的車身改色和單獨加價行。
export const isPaintSelection = id => isPaintCombo(id) || PAINT_LEGACY_UPGRADES.includes(id);
