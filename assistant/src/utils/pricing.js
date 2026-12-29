/** 報價／成本純計算工具。此檔不碰 UI 或 IndexedDB，方便單元測試。 */
import { VEHICLE_VARIANTS } from './vehicles.js';
import { choiceLabelOf } from './choices.js';
import { TAILGATE_INCLUDED_IDS } from './addonRules.js';

import { PAINT_COMBO_COSTS } from './paintCombos.js';

const COST_CATALOG_VERSION = 36;

export const DEFAULT_COMMISSION_BONUS_RULE = Object.freeze({
  enabled: true,
  effectiveFrom: '2026-11-01',
  minUnits: 3,
  bonusPerUnit: 3000,
  mode: 'all-units',
});

// 來源：使用者提供的「2026 卡旺配件清單」與「商用車隔熱紙速查表 2025/11」。
// 隔熱紙表的「業務價（含稅）」依使用者指示視為成本；成本只供內部區域使用。
const SUPPLIER_ADDON_COSTS = {
  'qa-pkg2': { cost: 29000 },
  'qa-android-surround': { cost: 25000 },
  'qa-tpms-6': { cost: 4000 },
  'qa-pkg3': { cost: 11000 },
  'qa-cruise': { cost: 3000 },
  'qa-media-controls': { cost: 8000 },
  'qa-aero': { cost: 10000 },
  'qa-lip': { cost: 7500 },
  'qa-mcover': { cost: 2000 },
  'qa-audio-65': { cost: 4000 },
  'qa-tweeter': { cost: 2000 },
  'qa-tlsound': { cost: 7500 },
  'qa-led': { cost: 9500 },
  'qa-star-led-head': { cost: 3000 },
  'qa-star-led-tail': { cost: 2000 },
  'qa-star-led-fog': { cost: 1400 },
  'qa-puddle-lamp': { cost: 2800 },
  'qa-phone-basic': { cost: 1040 },
  'qa-phone-a-pillar': { cost: 1200 },
  'qa-phone': { cost: 2300 },
  'qa-mirror1': { cost: 7000 },
  'qa-mirror2': { cost: 4000 },
  'qa-speaker': { cost: 2000 },
  'qa-ts': { cost: 25300 },
  'qa-block': { cost: 6800 },
  'qa-atc': { cost: 17000 },
  'qa-leaf': { cost: 14500 },
  'qa-brake-kit': { cost: 12000 },
  'qa-roof': { cost: 13500 },
  'qa-side': { cost: 15900 },
  'qa-urea': { cost: 4500 },
  'qa-rear': { cost: 6000 },
  'qa-rear-dr': { cost: 10800 },
  'qa-skid': { cost: 9500 },
  'qa-ext': { cost: 7000 },
  'qa-omega': { cost: 29800 },
  'qa-fog': { cost: 4300 },
  'qa-tail': { cost: 9300 },
  'qa-gtr': { cost: 25900 },
  'qa-paint1': { cost: 33000 },
  'qa-paint2': { cost: 34000 },
  'qa-paint3': { cost: 36000 },
  'qa-film-fsk-front': { cost: 2160 },
  'qa-film-fsk-body-s': { cost: 2160 },
  'qa-film-fsk-body-l': { cost: 2477 },
  'qa-film-fsk-body-d': { cost: 3812 },
  'qa-film-smith-front': { cost: 1525 },
  'qa-film-smith-body-s': { cost: 1525 },
  'qa-film-smith-body-l': { cost: 1779 },
  'qa-film-smith-body-d': { cost: 3049 },
  'qa-film-3m-front': { cost: 1620 },
  'qa-film-3m-body-s': { cost: 1768 },
  'qa-film-3m-body-l': { cost: 1964 },
  'qa-film-3m-body-d': { cost: 3142 },
};

// v3 新增成本：舊版只補這個新項目，不重新塞回使用者刻意清空的其他成本。
const V3_ADDON_COSTS = {
  'qa-truck-air-deflector': { cost: 3000 },
};

const V5_ADDON_COSTS = {
  'qa-pkg1': { cost: 11000 },
  'qa-h-rack-single': { cost: 4000 },
  'qa-h-rack-pair': { cost: 7000 },
};

const V6_ADDON_COSTS = {
  'qa-tailgate-35': { cost: 35000 },
  'qa-tailgate-step': { cost: 1000 },
  'qa-tailgate-remote': { cost: 2000 },
};

// 2027 雙廂高階套裝由使用者確認的整套成本；Travel 橫桿沒有獎金資料，維持待補成本。
const V8_ADDON_COSTS = {
  'qa-double-cab-package': { cost: 203500 },
};

// 力新帆布 2026/10/09 三面帆布參考成本；對客售價由成本加 3,000 元建立在報價選單。
const V9_ADDON_COSTS = {
  'qa-canvas-single-standard': { cost: 14500 },
  'qa-canvas-single-lowered': { cost: 15500 },
  'qa-canvas-single-raised': { cost: 18000 },
  'qa-canvas-double-standard': { cost: 9500 },
  'qa-canvas-double-lowered': { cost: 10500 },
  'qa-canvas-double-raised': { cost: 13500 },
};

const V11_ADDON_COSTS = {
  'qa-travel-crossbar-single': { cost: 4000 },
  'qa-travel-crossbar': { cost: 7000 },
};

const V12_ADDON_COSTS = {
  'qa-paint-pearl': { cost: 8000 },
};

const V13_ADDON_COSTS = {
  'qa-k2500-sunshade': { cost: 1280 },
  'qa-steering-leather-cover': { cost: 499 },
  'qa-dashboard-mat': { cost: 589 },
  'qa-double-cab-storage-box': { cost: 389 },
  'qa-keyless-fuel-cap': { cost: 599 },
  'qa-side-led-housing': { cost: 1190 },
  'qa-side-led-bulb': { cost: 249 },
};

const V10_MODEL_COMMISSIONS = {
  'qm-1': 35000, 'qm-2': 35000, 'qm-3': 35000, 'qm-4': 35000,
  'qm-5': 50000, 'qm-6': 50000, 'qm-7': 45000, 'qm-8': 45000,
};

const DOUBLE_FOLD_TAILGATE_COST_IDS = {
  'qa-tailgate-double-fold-35': 'qa-tailgate-35',
  'qa-tailgate-double-fold-40': 'qa-tailgate-40',
  'qa-tailgate-double-fold-45': 'qa-tailgate-45',
  'qa-tailgate-double-fold-50': 'qa-tailgate-50',
  'qa-tailgate-double-fold-55': 'qa-tailgate-55',
  'qa-tailgate-double-fold-60': 'qa-tailgate-60-special',
};

/** 單折／雙折尾門同尺寸共用同一筆成本，避免兩邊設定後產生價差。 */
export function sharedAddonCostId(addonId) {
  return DOUBLE_FOLD_TAILGATE_COST_IDS[addonId] || addonId;
}

function migrateV10TailgateCosts(addons) {
  const next = { ...(addons || {}) };
  for (const [doubleFoldId, regularId] of Object.entries(DOUBLE_FOLD_TAILGATE_COST_IDS)) {
    if (!Object.prototype.hasOwnProperty.call(next, regularId)
      && Object.prototype.hasOwnProperty.call(next, doubleFoldId)) {
      next[regularId] = next[doubleFoldId];
    }
  }
  return next;
}

// 最新「2026 卡旺配件清單」成本＝建議售價－獎金。
// from 為舊內建成本；只有仍等於舊值才更新，避免覆蓋業務手動調整。
// to: null 表示清單的獎金為「＊」，無法可靠反推成本，應改回待補成本。
const V7_COST_REVISIONS = {
  'qa-lip': { from: 7000, to: 7500 },
  'qa-turn': { from: 1000, to: null },
  'qa-tlsound': { to: 7500, addIfMissing: true },
  'qa-star-led-head': { from: 3200, to: 3000 },
  'qa-star-led-fog': { from: 1440, to: 1400 },
  'qa-interior-led-single': { from: 400, to: null },
  'qa-interior-led-double': { from: 480, to: null },
  'qa-phone': { to: 2300, addIfMissing: true },
  'qa-mirror2': { from: 3000, to: 4000 },
  'qa-ts': { from: 25000, to: 25300 },
  'qa-block': { to: 6800, addIfMissing: true },
  'qa-atc': { to: 17000, addIfMissing: true },
  'qa-leaf': { to: 14500, addIfMissing: true },
  'qa-roof': { from: 11000, to: 13500 },
  'qa-side': { from: 15000, to: 15900 },
  'qa-urea': { from: 3500, to: 4500 },
  'qa-rear': { from: 5500, to: 6000 },
  'qa-rear-dr': { to: 10800, addIfMissing: true },
  'qa-omega': { to: 29800, addIfMissing: true },
  'qa-fog': { to: 4300, addIfMissing: true },
  'qa-tail': { to: 9300, addIfMissing: true },
  'qa-gtr': { to: 25900, addIfMissing: true },
  'qa-paint1': { to: 33000, addIfMissing: true },
  'qa-paint2': { to: 34000, addIfMissing: true },
  'qa-paint3': { to: 36000, addIfMissing: true },
};
// （加購中央置物盒已於 2026-12-04 刪除，安卓機都內含）
const V14_ADDON_COSTS = {
};

// 貨斗LED定位燈：成本＝售價 1,990 的八折。
const V15_ADDON_COSTS = {
  'qa-cargo-led-marker': { cost: 1592 },
};

// 12.3吋安卓四錄旗艦機：利潤比照 9吋安卓機（售價 35,000－成本 25,000＝10,000），所以成本＝43,800－10,000＝33,800。
const V16_ADDON_COSTS = {
  'qa-android-flagship': { cost: 33800 },
};

// 貨斗橡膠墊成本（使用者 2026-11-20 提供）：依車型（單廂／大單廂／雙廂）與做法——
// 「只鋪底面」（螺絲鎖固、留透氣空隙）與「全封」（橡膠墊鋪滿、邊縫用矽利康封死）是並列的兩種做法。
const V17_ADDON_COSTS = {
  'qa-floor-rubber-full-s': { cost: 5200 },
  'qa-floor-rubber-full-l': { cost: 4800 },
  'qa-floor-rubber-full-d': { cost: 4000 },
  'qa-floor-rubber-only-s': { cost: 2600 },
  'qa-floor-rubber-only-l': { cost: 2400 },
  'qa-floor-rubber-only-d': { cost: 2000 },
};

// 大單廂三面帆布：價格與單廂一樣（使用者 2026-11-20），成本也比照單廂。
const V18_ADDON_COSTS = {
  'qa-canvas-large-standard': { cost: 14500 },
  'qa-canvas-large-lowered': { cost: 15500 },
  'qa-canvas-large-raised': { cost: 18000 },
};

// 升降帆布（炬方鐵架帆布特殊規格）：廠商報價 120,000 當成本，售價 130,000（利潤 10,000，使用者 2026-11-20）。
const V19_ADDON_COSTS = {
  'qa-lift-canvas': { cost: 120000 },
};

// 2027 卡旺配件清單（使用者 2026-11-20 提供，成本＝建議售價－獎金，視為最終業務成本標準）。
// 與舊內建成本不同的幾項：升級時直接換成清單的成本（使用者明講以清單為準）。
const V20_ADDON_COSTS = {
  'qa-led': { cost: 9000 },
  'qa-puddle-lamp': { cost: 2500 },
  'qa-leaf': { cost: 13500 },
  'qa-rear-dr-rgb': { cost: 11800 },
  'qa-android-flagship': { cost: 34800 },
  'qa-boss-mudflap': { cost: 2780 },
};

// 配件海報新增的 7 個配件（使用者 2026-11-20：「八折價格是成本」）：成本＝售價×0.8，取整數元（涼感果凍坐墊 649×0.8＝519.2→519）。
const V21_ADDON_COSTS = {
  'qa-hana-ac-filter': { cost: 792 },
  'qa-shift-knob-cover': { cost: 1184 },
  'qa-dual-fast-charger': { cost: 1264 },
  'qa-armrest-pillow': { cost: 656 },
  'qa-cooling-seat-cushion': { cost: 519 },
  'qa-toolbox-side': { cost: 6944 },
  'qa-grille-chrome': { cost: 2944 },
};

// 方向盤套（海報售價 600）：成本＝售價八折＝480（使用者 2026-11-20「方向盤套 600 的八折就是成本」；原本 499，升級時直接換成 480）。
const V22_ADDON_COSTS = {
  'qa-steering-leather-cover': { cost: 480 },
};

// 安全科技版升級 12.3吋旗艦機（使用者 2026-12-03：售價 9,800、成本 9,800，利潤 0）。
const V23_ADDON_COSTS = {
  'qa-pkg2-flagship-upgrade': { cost: 9800 },
};

// 磁吸工作燈 589，成本＝八折 471.2 取整數元 471（使用者 2026-12-03）。
const V24_ADDON_COSTS = {
  'qa-magnetic-work-light': { cost: 471 },
};

// 鋁合金腳踏板 1,880，成本＝八折 1,504（使用者 2026-12-03）。
const V25_ADDON_COSTS = {
  'qa-alu-step': { cost: 1504 },
};

// 2027 卡旺配件清單 2026-12-04 最新版（使用者：「這是最新」）。
// 清單是最終標準：下面這幾項升級時直接覆蓋舊成本；另外 V26_FILL 只補還沒有成本的項目。
const V26_ADDON_COSTS = {
  'qa-android-surround': { cost: 25500 },   // 9吋 安卓四錄／環景（舊 25,000）
  'qa-android-flagship': { cost: 35300 },   // 12.3吋（舊 34,800）
  'qa-toolbox-side': { cost: 7180 },        // 清單「PP工具箱 大」8,680／7,180（舊為八折 6,944）
};
// 倒車雷達成本 3,000（使用者 2026-12-05，只補沒有的）
const V27_FILL_ADDON_COSTS = { 'qa-reverse-radar': { cost: 3000 } };
// 單廂旗艦套裝（使用者 2026-12-08）：成本＝16 項配件成本加總 180,180（只補沒有的）
const V28_FILL_ADDON_COSTS = { 'qa-single-cab-package': { cost: 180180 } };
// 45W 車用快充頭（使用者 2026-12-08，以最新清單為準）：成本 1,264 → 1,580，升級時直接覆蓋
const V29_ADDON_COSTS = { 'qa-dual-fast-charger': { cost: 1580 } };
// 入門／進階／高階套餐（使用者 2026-12-08）：成本＝內含配件成本加總（贈品另外各自算成本）；只補沒有的
// 米其林變色膜前擋（使用者 2026-12-10）：成本 7,000，只補沒有的；特仕版升級補價差 9,000 的成本使用者沒給，維持待補
// 特仕版升級前擋米其林變色膜補價差 9,000，利潤 2,000 → 成本 7,000（使用者 2026-12-10）
const V32_FILL_ADDON_COSTS = { 'qa-pkg1-film-upgrade': { cost: 7000 } };
// 順風板烤漆（使用者 2026-12-11：售價 2,500、成本 2,500）
const V33_FILL_ADDON_COSTS = { 'qa-paint-deflector': { cost: 2500 } };
// 倒車雷達成本 3,000 → 2,000（使用者 2026-12-23 指定，升級時直接覆蓋）
const V34_ADDON_COSTS = { 'qa-reverse-radar': { cost: 2000 } };
const V35_FILL_ADDON_COSTS = { 'qa-paint-cargo-box': { cost: 12000 } };
const V31_FILL_ADDON_COSTS = { 'qa-film-michelin-front': { cost: 7000 } };
const V30_FILL_ADDON_COSTS = {
  'qa-tier-entry': { cost: 40000 }, // 特仕版 11,000＋安全科技版 29,000
  'qa-tier-plus': { cost: 58500 }, // ＋多功能方向盤 11,000＋音響升級 7,500
  'qa-tier-top': { cost: 91200 }, // ＋GTR 25,900＋雙手機架 2,300＋尿素桶防撞桿 4,500
};
const V26_FILL_ADDON_COSTS = {
  'qa-toolbox-side-small': { cost: 6000 }, 'qa-side-dr-yellow': { cost: 22800 }, 'qa-reverse-buzzer': { cost: 1300 },
  'qa-gps-a18': { cost: 8400 }, 'qa-turn': { cost: 1000 },
  'qa-interior-led-single': { cost: 500 }, 'qa-interior-led-double': { cost: 600 },
  'qa-paintm': { cost: 8000 }, // 消光：清單 消光＝素色＋8,000 售價與成本同加（和珍珠漆工法一樣利潤 0）
};

const DEFAULT_ADDON_COSTS = {
  ...SUPPLIER_ADDON_COSTS,
  ...V3_ADDON_COSTS,
  ...V5_ADDON_COSTS,
  ...V6_ADDON_COSTS,
  ...V8_ADDON_COSTS,
  ...V9_ADDON_COSTS,
  ...V11_ADDON_COSTS,
  ...V12_ADDON_COSTS,
  ...V13_ADDON_COSTS,
  ...V14_ADDON_COSTS,
  ...V15_ADDON_COSTS,
  ...V16_ADDON_COSTS,
  ...V17_ADDON_COSTS,
  ...V18_ADDON_COSTS,
  ...V19_ADDON_COSTS,
  ...V20_ADDON_COSTS,
  ...V21_ADDON_COSTS,
  ...V22_ADDON_COSTS,
  ...V23_ADDON_COSTS,
  ...V24_ADDON_COSTS,
  ...V25_ADDON_COSTS,
  ...V26_FILL_ADDON_COSTS,
  ...V27_FILL_ADDON_COSTS,
  ...V28_FILL_ADDON_COSTS,
  ...V26_ADDON_COSTS,
  ...V29_ADDON_COSTS,
  ...V30_FILL_ADDON_COSTS,
  ...V31_FILL_ADDON_COSTS,
  ...V32_FILL_ADDON_COSTS,
  ...V33_FILL_ADDON_COSTS,
  ...V34_ADDON_COSTS,
  ...V35_FILL_ADDON_COSTS,
  ...PAINT_COMBO_COSTS,
};

function migrateV7Costs(addons) {
  const next = { ...(addons || {}) };
  for (const [id, revision] of Object.entries(V7_COST_REVISIONS)) {
    const hasValue = Object.prototype.hasOwnProperty.call(next, id);
    if (!hasValue) {
      if (revision.addIfMissing && revision.to != null) next[id] = { cost: revision.to };
      continue;
    }
    const currentEntry = next[id];
    const currentCost = Number(currentEntry?.cost ?? currentEntry);
    if (!Number.isFinite(currentCost) || currentCost !== revision.from) continue;
    if (revision.to == null) {
      delete next[id];
    } else {
      next[id] = typeof currentEntry === 'object' && currentEntry != null
        ? { ...currentEntry, cost: revision.to }
        : { cost: revision.to };
    }
  }
  return next;
}

// 車輛不以「售價－成本」估利潤，而是直接使用公司公告的每台傭金。
const DEFAULT_MODEL_COMMISSIONS = Object.fromEntries(VEHICLE_VARIANTS.map((variant) => [
  variant.id,
  { commission: variant.commissionTwd },
]));

export const EMPTY_COST_CATALOG = {
  key: 'costCatalog',
  version: COST_CATALOG_VERSION,
  models: DEFAULT_MODEL_COMMISSIONS,
  addons: DEFAULT_ADDON_COSTS,
  commissionBonusRule: DEFAULT_COMMISSION_BONUS_RULE,
};

export function normalizeCommissionBonusRule(rule) {
  return {
    ...DEFAULT_COMMISSION_BONUS_RULE,
    ...(rule || {}),
    enabled: rule?.enabled !== false,
    effectiveFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(rule?.effectiveFrom || ''))
      ? String(rule.effectiveFrom) : DEFAULT_COMMISSION_BONUS_RULE.effectiveFrom,
    minUnits: Math.max(1, Math.round(Number(rule?.minUnits) || DEFAULT_COMMISSION_BONUS_RULE.minUnits)),
    bonusPerUnit: Math.max(0, Math.round(Number(
      rule?.bonusPerUnit === undefined || rule?.bonusPerUnit === null || rule?.bonusPerUnit === ''
        ? DEFAULT_COMMISSION_BONUS_RULE.bonusPerUnit
        : rule.bonusPerUnit,
    ) || 0)),
    mode: 'all-units',
  };
}

/** 公告「3 台以上每台 3,000」：當月達門檻後，當月每台都計算獎金。 */
export function calculateProgressiveCommissionBonus(unitCount, rule, monthKey = '') {
  const normalized = normalizeCommissionBonusRule(rule);
  const units = Math.max(0, Math.round(Number(unitCount) || 0));
  if (!normalized.enabled || units < normalized.minUnits) return 0;
  if (monthKey && `${monthKey}-01` < normalized.effectiveFrom.slice(0, 7) + '-01') return 0;
  return units * normalized.bonusPerUnit;
}

const money = (value) => Math.max(0, Math.round(Number(value) || 0));

const LEGACY_DISCOUNT_ITEM_SUFFIX = /(?:優惠(?:折扣)?|折扣|補助|減免|折抵|預購)$/u;

function isLegacyDiscountItem(row, price) {
  const kind = String(row?.kind || '').toLowerCase();
  const catalogId = String(row?.catalogId || '');
  const name = String(row?.name || '').trim();
  if (price < 0 || kind === 'discount' || kind === 'subsidy' || catalogId.startsWith('qs-')) return true;
  // 早期版本把整單優惠存成正數的普通列；只修復沒有型錄 id、名稱明確以優惠語意結尾的舊資料。
  return price > 0 && !catalogId && (!kind || kind === 'other') && LEGACY_DISCOUNT_ITEM_SUFFIX.test(name);
}

export function normalizeDiscount(row, fallbackName = '專案優惠') {
  const normalizedName = String(row?.name || fallbackName).trim() || fallbackName;
  const inferredFunding = /(?:業務|去尾數|自行吸收|自付)/u.test(normalizedName)
    ? 'sales' : 'company';
  const funding = row?.funding === 'company' || row?.funding === 'sales'
    ? row.funding
    : row?.affectsProfit === false ? 'company'
      : row?.affectsProfit === true ? 'sales' : inferredFunding;
  return {
    id: row?.id || '',
    name: normalizedName === '業務優惠' ? '優惠' : normalizedName,
    amount: money(row?.amount ?? Math.abs(Number(row?.price) || 0)),
    funding,
  };
}

/** 公司活動／補助不扣業務固定傭金；只有業務自行讓利才影響內部利潤。 */
export function discountAffectsProfit(row) {
  return normalizeDiscount(row).funding === 'sales';
}

/** 舊版曾把客戶優惠誤存進其他成本；辨識後移回優惠，不再重複侵蝕利潤。 */
function partitionOtherCosts(rows = []) {
  const otherCosts = [];
  const legacyDiscounts = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const amount = money(row?.amount);
    if (isLegacyDiscountItem({ ...row, price: amount, kind: 'other' }, amount)) {
      legacyDiscounts.push(normalizeDiscount(row, row?.name || '優惠折扣'));
    } else {
      otherCosts.push({
        id: row?.id,
        name: String(row?.name || '其他成本'),
        amount,
      });
    }
  }
  return { otherCosts, legacyDiscounts };
}

export function normalizeQuoteItems(items = []) {
  const positive = [];
  const legacyDiscounts = [];
  for (const row of Array.isArray(items) ? items : []) {
    const price = Number(row?.price) || 0;
    if (isLegacyDiscountItem(row, price)) {
      legacyDiscounts.push(normalizeDiscount(row, row?.name || '優惠折抵'));
      continue;
    }
    positive.push({
      ...row,
      price: money(price),
      kind: row?.kind || (row?.name === '車輛售價' ? 'vehicle' : 'other'),
      catalogId: row?.catalogId || null,
      discounts: (Array.isArray(row?.discounts) ? row.discounts : [])
        .map((discount) => normalizeDiscount(discount)),
    });
  }
  return { items: positive, legacyDiscounts };
}

/**
 * 後台新增的客製報價品項以 quote 為唯一客戶端來源。
 * 成本不寫進 quote，只靠相同 id 留在 pricing record，避免客戶輸出洩漏內部成本。
 */
export function replaceBackendCustomQuoteItems(quote, rows = []) {
  const normalized = normalizeQuoteItems(quote?.items || []);
  const regularItems = normalized.items.filter((item) => !item.backendCustom);
  const customItems = (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.id && String(row.name || '').trim() && Number(row.salePrice) > 0)
    .map((row) => ({
      id: row.id,
      catalogId: row.catalogId || null,
      optionLabel: row.catalogId ? (choiceLabelOf(row) || String(row.choiceLabel || '')) : '',
      optionValue: row.catalogId ? String(row.optionValue || '') : '',
      kind: 'addon',
      name: String(row.name).trim(),
      price: money(row.salePrice),
      pending: false,
      gift: false,
      description: String(row.description || '').trim(),
      note: String(row.note || '').trim(),
      discounts: [],
      backendCustom: true,
    }));
  return { ...quote, items: [...regularItems, ...customItems] };
}

function customHistoryEntry(row, defaults = {}) {
  const name = String(row?.name || '').trim();
  if (!name) return null;
  const salePrice = money(row?.salePrice);
  const inferredDiscount = row?.discount ?? row?.pricingDiscount
    ?? Math.max(0, salePrice - money(row?.netPrice ?? salePrice));
  const discount = Math.min(salePrice, money(inferredDiscount));
  const costKnown = row?.costKnown != null
    ? !!row.costKnown : row?.cost !== '' && row?.cost != null;
  const cost = costKnown ? money(row.cost) : null;
  const recordedAt = row?.recordedAt ?? defaults.recordedAt ?? '';
  const sourceRecordId = row?.sourceRecordId || defaults.sourceRecordId || '';
  const sourceItemId = row?.sourceItemId || row?.id || defaults.sourceItemId || '';
  return {
    id: row?.historyId || (String(row?.id || '').startsWith('custom-history:')
      ? row.id : `custom-history:${sourceRecordId}:${sourceItemId}:${recordedAt}`),
    sourceRecordId,
    sourceItemId,
    quoteId: row?.quoteId || defaults.quoteId || null,
    clientId: row?.clientId || defaults.clientId || null,
    customerName: String(row?.customerName || defaults.customerName || '').trim(),
    model: String(row?.model || defaults.model || '').trim(),
    name,
    note: String(row?.note || defaults.note || '').trim(),
    salePrice,
    discount,
    netPrice: Math.max(0, salePrice - discount),
    cost,
    costKnown,
    profit: costKnown ? Math.max(0, salePrice - discount) - cost : null,
    recordedAt,
  };
}

function sameCustomHistoryValue(left, right) {
  return left?.name === right?.name
    && left?.note === right?.note
    && left?.salePrice === right?.salePrice
    && left?.discount === right?.discount
    && left?.costKnown === right?.costKnown
    && left?.cost === right?.cost;
}

export function normalizeCustomItemHistory(rows = []) {
  const unique = new Map();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const row = customHistoryEntry(raw);
    if (!row) continue;
    const key = row.id || `${row.sourceRecordId}\u0000${row.sourceItemId}\u0000${row.recordedAt}`;
    unique.set(key, row);
  }
  return [...unique.values()].sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
}

/**
 * 客製項目採追加快照：重開同一張報價且內容沒有變時不重複寫入；
 * 售價、優惠或成本有變時，保留舊值並新增一筆紀錄。
 */
export function appendCustomItemHistory(record, rows = [], metadata = {}) {
  const existing = (Array.isArray(record?.customItemHistory) ? record.customItemHistory : [])
    .map((row) => customHistoryEntry(row)).filter(Boolean);
  const latestBySource = new Map();
  [...existing].sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)))
    .forEach((row) => latestBySource.set(`${row.sourceRecordId}\u0000${row.sourceItemId}`, row));
  const recordedAt = metadata.recordedAt || new Date().toISOString();
  const additions = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.id || !String(row.name || '').trim() || Number(row.salePrice) <= 0) continue;
    const next = customHistoryEntry(row, {
      sourceRecordId: record?.id || '',
      sourceItemId: row.id,
      quoteId: record?.quoteId,
      clientId: record?.clientId,
      customerName: metadata.customerName,
      model: record?.model,
      recordedAt,
    });
    const key = `${next.sourceRecordId}\u0000${next.sourceItemId}`;
    if (sameCustomHistoryValue(latestBySource.get(key), next)) continue;
    additions.push(next);
    latestBySource.set(key, next);
  }
  return [...existing, ...additions];
}

/** 彙整所有案件的客製快照；舊資料沒有快照時，以當前已儲存的客製列補一筆。 */
export function collectCustomItemHistory(records = []) {
  const sourceRecords = Array.isArray(records) ? records : [];
  const result = sourceRecords.flatMap((record) => (
    Array.isArray(record?.customItemHistory) ? record.customItemHistory : []
  )).map((row) => customHistoryEntry(row)).filter(Boolean);
  const latestStoredBySource = new Map();
  [...result].sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)))
    .forEach((row) => latestStoredBySource.set(`${row.sourceRecordId}\u0000${row.sourceItemId}`, row));
  for (const record of sourceRecords) {
    for (const line of (record?.lines || []).filter((row) => row.backendCustom)) {
      const sourceKey = `${record.id || ''}\u0000${line.id || ''}`;
      const fallback = customHistoryEntry(line, {
        sourceRecordId: record?.id || '',
        sourceItemId: line.id,
        quoteId: record?.quoteId,
        clientId: record?.clientId,
        model: record?.model,
        recordedAt: record?.updatedAt || record?.capturedAt || '',
      });
      if (fallback && !sameCustomHistoryValue(latestStoredBySource.get(sourceKey), fallback)) {
        result.push(fallback);
        latestStoredBySource.set(sourceKey, fallback);
      }
    }
  }
  const unique = new Map();
  for (const row of result) {
    const key = `${row.sourceRecordId}\u0000${row.sourceItemId}\u0000${row.recordedAt}\u0000${row.name}\u0000${row.salePrice}\u0000${row.discount}\u0000${row.cost}`;
    unique.set(key, row);
  }
  return normalizeCustomItemHistory([...unique.values()]);
}

/**
 * 明確儲存的整單優惠優先；舊版優惠列只有在名稱與金額未重複時才補入，避免同一筆折扣重算兩次。
 */
export function mergeQuoteDiscounts(explicitRows = [], legacyRows = []) {
  const explicit = (Array.isArray(explicitRows) ? explicitRows : [])
    .map((row) => normalizeDiscount(row)).filter((row) => row.amount > 0);
  const seen = new Set(explicit.map((row) => `${row.name}\u0000${row.amount}`));
  const legacy = (Array.isArray(legacyRows) ? legacyRows : [])
    .map((row) => normalizeDiscount(row)).filter((row) => {
      if (row.amount <= 0) return false;
      const key = `${row.name}\u0000${row.amount}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return [...explicit, ...legacy];
}

export function includedQuoteItems(items = [], excludeVehiclePrice = false) {
  return items.filter((item) => !excludeVehiclePrice || item.kind !== 'vehicle');
}

export function calculateQuoteTotals(items = [], generalDiscounts = []) {
  let originalTotal = 0;
  let itemDiscountTotal = 0;
  let giftValueTotal = 0;
  const itemTotals = {};
  const overDiscountedItemIds = [];

  for (const item of items) {
    const price = money(item?.price);
    if (item?.gift) {
      giftValueTotal += price;
      itemTotals[item.id] = {
        original: price,
        requestedDiscount: 0,
        discount: 0,
        net: 0,
        giftValue: price,
      };
      continue;
    }
    const requestedDiscount = (item?.discounts || [])
      .reduce((sum, row) => sum + money(row?.amount), 0);
    const appliedDiscount = Math.min(price, requestedDiscount);
    originalTotal += price;
    itemDiscountTotal += appliedDiscount;
    if (requestedDiscount > price) overDiscountedItemIds.push(item.id);
    itemTotals[item.id] = {
      original: price,
      requestedDiscount,
      discount: appliedDiscount,
      net: Math.max(0, price - appliedDiscount),
      giftValue: 0,
    };
  }

  const generalDiscountTotal = generalDiscounts
    .reduce((sum, row) => sum + money(row?.amount), 0);
  const profitDiscountTotal = generalDiscounts
    .filter(discountAffectsProfit)
    .reduce((sum, row) => sum + money(row?.amount), 0);
  const discountTotal = itemDiscountTotal + generalDiscountTotal;
  return {
    originalTotal,
    giftValueTotal,
    itemDiscountTotal,
    generalDiscountTotal,
    profitDiscountTotal,
    discountTotal,
    customerBenefitTotal: discountTotal + giftValueTotal,
    total: Math.max(0, originalTotal - discountTotal),
    itemTotals,
    overDiscountedItemIds,
  };
}

export const PRICING_DISCOUNT_NAME = '優惠';

function isPricingDiscount(row) {
  return row?.name === PRICING_DISCOUNT_NAME || row?.name === '業務優惠'
    || String(row?.id || '').startsWith('pricing-discount:');
}

/**
 * 把後台利潤試算的單項優惠寫回客戶報價。
 * 每個品項只保留一筆單項優惠，避免前台與後台各自折扣後被重複加總。
 */
export function applyPricingDiscountsToQuote(quote, lineDiscounts = {}, lineGifts = {}) {
  const normalized = normalizeQuoteItems(quote?.items || []);
  const items = normalized.items.map((item) => {
    if (!Object.prototype.hasOwnProperty.call(lineDiscounts, item.id)) return item;
    const amount = Math.min(money(lineDiscounts[item.id]), money(item.price));
    const previous = (item.discounts || []).find((row) => isPricingDiscount(row));
    const pricingDiscount = amount > 0 ? [{
      id: previous?.id || `pricing-discount:${item.id}`,
      name: PRICING_DISCOUNT_NAME,
      amount,
    }] : [];
    const hasGiftControl = Object.prototype.hasOwnProperty.call(lineGifts, item.id);
    const requestedGift = hasGiftControl ? !!lineGifts[item.id] : !!item.gift;
    return {
      ...item,
      // 後台將贈送折扣改成非全額時，即視為取消贈送，避免標示與金額不一致。
      gift: requestedGift && amount >= money(item.price),
      discounts: pricingDiscount,
    };
  });
  const generalDiscounts = mergeQuoteDiscounts(quote?.generalDiscounts, normalized.legacyDiscounts);
  const totals = calculateQuoteTotals(items, generalDiscounts);
  return {
    ...quote,
    items,
    generalDiscounts,
    originalTotal: totals.originalTotal,
    itemDiscountTotal: totals.itemDiscountTotal,
    generalDiscountTotal: totals.generalDiscountTotal,
    profitDiscountTotal: totals.profitDiscountTotal,
    discountTotal: totals.discountTotal,
    giftValueTotal: totals.giftValueTotal,
    customerBenefitTotal: totals.customerBenefitTotal,
    total: totals.total,
  };
}

/**
 * 後台 pricing record 是單項優惠的主資料；沒有舊紀錄的品項才採用報價上既有優惠總額。
 * 這也會把舊版多筆單項優惠安全合併為同一筆單項優惠。
 */
export function synchronizeQuoteDiscounts(quote, pricingRecord = null) {
  if (!quote) return quote;
  const recordLines = new Map((pricingRecord?.lines || []).map((line) => [line.id, line]));
  const lineDiscounts = Object.fromEntries(normalizeQuoteItems(quote.items || []).items.map((item) => {
    const central = recordLines.get(item.id);
    const amount = central
      ? Math.max(0, money(central.salePrice) - money(central.netPrice))
      : item.gift ? money(item.price) : (item.discounts || []).reduce((sum, row) => sum + money(row?.amount), 0);
    return [item.id, Math.min(money(item.price), amount)];
  }));
  return applyPricingDiscountsToQuote(quote, lineDiscounts);
}

export function normalizeCostCatalog(row) {
  const previousVersion = Number(row?.version) || 0;
  const savedModels = row?.models || {};
  const models = { ...DEFAULT_MODEL_COMMISSIONS };
  for (const [id, entry] of Object.entries(savedModels)) {
    const normalized = typeof entry === 'object' && entry != null ? { ...entry } : {};
    if (previousVersion < 11 && Number(normalized.commission) === V10_MODEL_COMMISSIONS[id]) {
      normalized.commission = DEFAULT_MODEL_COMMISSIONS[id]?.commission;
    }
    if (normalized.commission == null && DEFAULT_MODEL_COMMISSIONS[id]) {
      normalized.commission = DEFAULT_MODEL_COMMISSIONS[id].commission;
    }
    models[id] = normalized;
  }
  const versionedAddons = {
    ...(!row ? DEFAULT_ADDON_COSTS : {}),
    ...(row && previousVersion < 2 ? SUPPLIER_ADDON_COSTS : {}),
    ...(row && previousVersion < 3 ? V3_ADDON_COSTS : {}),
    ...(row && previousVersion < 5 ? V5_ADDON_COSTS : {}),
    ...(row && previousVersion < 6 ? V6_ADDON_COSTS : {}),
    ...(row && previousVersion < 8 ? V8_ADDON_COSTS : {}),
    ...(row && previousVersion < 9 ? V9_ADDON_COSTS : {}),
    ...(row && previousVersion < 11 ? V11_ADDON_COSTS : {}),
    ...(row && previousVersion < 12 ? V12_ADDON_COSTS : {}),
    ...(row && previousVersion < 13 ? V13_ADDON_COSTS : {}),
    ...(row && previousVersion < 14 ? V14_ADDON_COSTS : {}),
    ...(row && previousVersion < 15 ? V15_ADDON_COSTS : {}),
    ...(row && previousVersion < 16 ? V16_ADDON_COSTS : {}),
    ...(row && previousVersion < 17 ? V17_ADDON_COSTS : {}),
    ...(row && previousVersion < 18 ? V18_ADDON_COSTS : {}),
    ...(row && previousVersion < 19 ? V19_ADDON_COSTS : {}),
    ...(row && previousVersion < 23 ? V23_ADDON_COSTS : {}),
    ...(row && previousVersion < 24 ? V24_ADDON_COSTS : {}),
    ...(row && previousVersion < 25 ? V25_ADDON_COSTS : {}),
    ...(row && previousVersion < 26 ? V26_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 27 ? V27_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 28 ? V28_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 30 ? V30_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 31 ? V31_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 32 ? V32_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 33 ? V33_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 35 ? V35_FILL_ADDON_COSTS : {}),
    ...(row && previousVersion < 36 ? PAINT_COMBO_COSTS : {}),
    ...(row && previousVersion < 21 ? V21_ADDON_COSTS : {}), // 只補沒有的（在使用者已填之前展開）
    ...(row?.addons || {}),
    // 2027 配件清單是最終標準：舊成本表升級時，這幾項直接換成清單的成本
    ...(row && previousVersion < 20 ? V20_ADDON_COSTS : {}),
    ...(row && previousVersion < 22 ? V22_ADDON_COSTS : {}),
    ...(row && previousVersion < 26 ? V26_ADDON_COSTS : {}),
    ...(row && previousVersion < 29 ? V29_ADDON_COSTS : {}),
    ...(row && previousVersion < 34 ? V34_ADDON_COSTS : {}),
  };
  const migratedAddons = row && previousVersion < 7 ? migrateV7Costs(versionedAddons) : versionedAddons;
  return {
    ...EMPTY_COST_CATALOG,
    ...(row || {}),
    version: COST_CATALOG_VERSION,
    models,
    addons: (row && previousVersion < 10 ? migrateV10TailgateCosts(migratedAddons) : migratedAddons),
    commissionBonusRule: normalizeCommissionBonusRule(row?.commissionBonusRule),
  };
}

function ownCost(map, key) {
  if (!key || !Object.prototype.hasOwnProperty.call(map || {}, key)) return null;
  const value = Number(map[key]?.cost ?? map[key]);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

function ownCommission(map, key) {
  if (!key || !Object.prototype.hasOwnProperty.call(map || {}, key)) return null;
  const value = Number(map[key]?.commission);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

/** 保險／貸款／租賃三個獨立收益管道（每台自己填，沒有就空白），算進利潤。 */
export const EXTRA_INCOME_CHANNELS = [['insurance', '保險'], ['loan', '貸款'], ['lease', '租賃']];
export function extraIncomeTotal(extra) {
  return EXTRA_INCOME_CHANNELS.reduce((sum, [key]) => sum + (Math.max(0, Number(extra?.[key]) || 0)), 0);
}

function calculatePricingSnapshot(lines, otherCosts, generalDiscountTotal, saleTotal = null,
  profitDiscountTotal = generalDiscountTotal, extraIncome = 0) {
  const complete = lines.length > 0 && lines.every((line) => line.costKnown);
  const knownCostTotal = lines.reduce((sum, line) => (
    line.kind === 'vehicle' ? sum : sum + (line.cost ?? 0)
  ), 0) + otherCosts.reduce((sum, row) => sum + row.amount, 0);
  const commissionTotal = lines.reduce((sum, line) => (
    line.kind === 'vehicle' && line.costKnown ? sum + (line.cost ?? 0) : sum
  ), 0);
  const accessoryProfitTotal = lines.reduce((sum, line) => (
    line.kind !== 'vehicle' && line.costKnown
      ? sum + money(line.netPrice) - money(line.cost) : sum
  ), 0);
  const otherCostTotal = otherCosts.reduce((sum, row) => sum + row.amount, 0);
  const calculatedSaleTotal = Math.max(0,
    lines.reduce((sum, line) => sum + money(line.netPrice), 0) - money(generalDiscountTotal));
  const resolvedSaleTotal = saleTotal == null ? calculatedSaleTotal : money(saleTotal);
  // 公司公告的是每台固定傭金；牌價、活動價與客戶成交價的差額不再反扣傭金。
  const knownProfit = commissionTotal + accessoryProfitTotal
    - money(profitDiscountTotal) - otherCostTotal + extraIncome;
  // 成交金額若後續被手動修改，差額同樣會直接增減整台利潤。
  const saleAdjustment = resolvedSaleTotal - calculatedSaleTotal;
  return {
    complete,
    knownCostTotal,
    costTotal: complete ? knownCostTotal : null,
    commissionTotal,
    accessoryProfitTotal,
    otherCostTotal,
    extraIncomeTotal: extraIncome,
    saleTotal: resolvedSaleTotal,
    profit: complete ? knownProfit + saleAdjustment : null,
  };
}

/** 已成交的舊快照可能仍把預購／優惠列當成商品；開啟時轉回整單優惠並重算。 */
export function normalizePricingRecord(record) {
  if (!record || !Array.isArray(record.lines)) return record;
  const legacyDiscountLines = record.lines.filter((line) => isLegacyDiscountItem({
    ...line,
    price: line.salePrice,
  }, Number(line.salePrice) || 0));
  const partitionedCosts = partitionOtherCosts(record.otherCosts);
  if (legacyDiscountLines.length === 0 && partitionedCosts.legacyDiscounts.length === 0) return record;

  const legacyDiscountTotal = legacyDiscountLines.reduce((sum, line) => sum + money(line.salePrice), 0);
  const removedIds = new Set(legacyDiscountLines.map((line) => line.id));
  const lines = record.lines.filter((line) => !removedIds.has(line.id));
  const otherCosts = partitionedCosts.otherCosts;
  const originalTotal = lines.reduce((sum, line) => (
    line.gift ? sum : sum + money(line.salePrice)
  ), 0);
  const itemDiscountTotal = lines.reduce((sum, line) => (
    line.gift ? sum : sum + Math.max(0, money(line.salePrice) - money(line.netPrice))
  ), 0);
  const giftValueTotal = lines.reduce((sum, line) => (
    line.gift ? sum + money(line.salePrice) : sum
  ), 0);
  // 若新版欄位已經有整單優惠，取較大值避免同一筆優惠再加一次。
  const generalDiscounts = mergeQuoteDiscounts(
    record.generalDiscounts,
    [...legacyDiscountLines.map((line) => normalizeDiscount(line)), ...partitionedCosts.legacyDiscounts],
  );
  const namedDiscountTotal = generalDiscounts.reduce((sum, row) => sum + money(row.amount), 0);
  const generalDiscountTotal = Math.max(money(record.generalDiscountTotal), legacyDiscountTotal, namedDiscountTotal);
  const discountTotal = itemDiscountTotal + generalDiscountTotal;
  const saleTotal = Math.max(0, originalTotal - discountTotal);
  const profitDiscountTotal = generalDiscounts.length > 0
    ? generalDiscounts.filter(discountAffectsProfit).reduce((sum, row) => sum + money(row.amount), 0)
    : money(record.profitDiscountTotal ?? generalDiscountTotal);
  const snapshot = calculatePricingSnapshot(lines, otherCosts, generalDiscountTotal, saleTotal, profitDiscountTotal, extraIncomeTotal(record.extraIncome));
  const keepKnownLineEntries = (source = {}) => Object.fromEntries(
    Object.entries(source || {}).filter(([id]) => !removedIds.has(id)),
  );
  return {
    ...record,
    lines,
    lineCosts: keepKnownLineEntries(record.lineCosts),
    lineCostSources: keepKnownLineEntries(record.lineCostSources),
    supplierSelections: keepKnownLineEntries(record.supplierSelections),
    otherCosts,
    generalDiscounts,
    originalTotal,
    itemDiscountTotal,
    generalDiscountTotal,
    profitDiscountTotal,
    companyFundedDiscountTotal: Math.max(0, generalDiscountTotal - profitDiscountTotal),
    giftValueTotal,
    customerBenefitTotal: discountTotal + giftValueTotal,
    discountTotal,
    saleTotal,
    costComplete: snapshot.complete,
    knownCostTotal: snapshot.knownCostTotal,
    costTotal: snapshot.costTotal,
    commissionTotal: snapshot.commissionTotal,
    accessoryProfitTotal: snapshot.accessoryProfitTotal,
    otherCostTotal: snapshot.otherCostTotal,
    profit: snapshot.profit,
    belowCost: snapshot.profit != null && snapshot.profit < 0,
  };
}

/** 同供應商有指定車型成本時，該車型優先於其「全部車型」成本。 */
export function applicableSupplierCosts(costCatalog, addonId, modelId) {
  const costId = sharedAddonCostId(addonId);
  const entries = (costCatalog?.addons?.[costId] || costCatalog?.addons?.[addonId])?.supplierCosts;
  if (!Array.isArray(entries)) return [];
  const valid = entries.filter((row) => {
    const cost = Number(row?.cost);
    return row?.id && String(row.supplier || '').trim()
      && row.cost !== '' && row.cost != null && Number.isFinite(cost) && cost >= 0;
  });
  const exactSuppliers = new Set(valid.filter((row) => modelId && row.modelId === modelId)
    .map((row) => String(row.supplier).trim().toLowerCase()));
  return valid.filter((row) => row.modelId === modelId
    || (!row.modelId && !exactSuppliers.has(String(row.supplier).trim().toLowerCase())))
    .map((row) => ({ ...row, supplier: String(row.supplier).trim(), cost: money(row.cost) }));
}

/** 未指定供應商先採適用成本最高者；有供應商資料卻沒有適用車型時視為缺成本。 */
export function resolveAddonCost(costCatalog, addonId, modelId, supplierId = null, tailgateAccessoriesIncluded = false) {
  if (tailgateAccessoriesIncluded) {
    const base = resolveAddonCost(costCatalog, addonId, modelId, supplierId);
    const accessories = TAILGATE_INCLUDED_IDS.map((id) => resolveAddonCost(costCatalog, id, modelId).cost);
    const extra = accessories.every((cost) => cost != null) ? accessories.reduce((sum, cost) => sum + cost, 0) : null;
    return { ...base, cost: base.cost != null && extra != null ? base.cost + extra : null };
  }
  const costId = sharedAddonCostId(addonId);
  const entry = costCatalog?.addons?.[costId] || costCatalog?.addons?.[addonId];
  if (Array.isArray(entry?.supplierCosts) && entry.supplierCosts.length > 0) {
    const options = applicableSupplierCosts(costCatalog, costId, modelId);
    const selected = options.find((row) => row.id === supplierId);
    const conservative = options.reduce((highest, row) => (!highest || row.cost > highest.cost ? row : highest), null);
    const chosen = selected || conservative;
    return {
      cost: chosen?.cost ?? null,
      supplierId: selected?.id || null,
      supplierName: selected?.supplier || null,
      source: selected ? 'supplier' : 'supplier-max',
      options,
    };
  }
  return {
    cost: ownCost(costCatalog?.addons, costId) ?? ownCost(costCatalog?.addons, addonId),
    supplierId: null,
    supplierName: null,
    source: costId === addonId ? 'catalog' : 'catalog-shared',
    options: [],
  };
}

export function buildPricingRecord({ quote, costCatalog, existing = null, kind = 'quote', dealId = null }) {
  const catalog = normalizeCostCatalog(costCatalog);
  const normalized = normalizeQuoteItems(quote?.items || []);
  // 待廠商報價項目尚未形成售價或成本，不納入目前金額與安全底線判斷。
  const items = normalized.items.filter((item) => !item.pending && (money(item.price) > 0 || item.gift));
  const partitionedCosts = partitionOtherCosts(existing?.otherCosts);
  const existingDiscounts = mergeQuoteDiscounts(existing?.generalDiscounts, partitionedCosts.legacyDiscounts);
  const generalDiscounts = mergeQuoteDiscounts(
    mergeQuoteDiscounts(quote?.generalDiscounts, normalized.legacyDiscounts),
    existingDiscounts,
  );
  const totals = calculateQuoteTotals(items, generalDiscounts);
  const existingCosts = existing?.lineCosts || {};
  const existingSources = existing?.lineCostSources || {};
  // 舊紀錄可能沒有 modelId；此時沿用舊手填成本，避免升級時覆蓋既有資料。
  const sameModel = !existing?.modelId || existing.modelId === (quote?.modelId || null);
  const lines = items.map((item) => {
    const previousLine = existing?.lines?.find((line) => line.id === item.id);
    const sameItem = !previousLine || (previousLine.catalogId === (item.catalogId || null)
      && previousLine.kind === (item.kind || 'other'));
    const hasExistingCost = sameModel && sameItem
      && Object.prototype.hasOwnProperty.call(existingCosts, item.id);
    const preservedManual = item.kind !== 'vehicle' && hasExistingCost
      && (!existingSources[item.id] || existingSources[item.id] === 'manual');
    const preservedCommission = item.kind === 'vehicle' && hasExistingCost
      && String(existingSources[item.id] || '').startsWith('commission');
    let cost = preservedManual ? money(existingCosts[item.id]) : null;
    let costSource = preservedManual ? 'manual' : null;
    let supplierId = null;
    let supplierName = null;
    if (item.kind === 'vehicle') {
      cost = preservedCommission
        ? money(existingCosts[item.id])
        : ownCommission(catalog.models, quote?.modelId || item.catalogId);
      costSource = preservedCommission ? existingSources[item.id] : 'commission-catalog';
    }
    if (!preservedManual && item.kind === 'addon') {
      const componentIds = item.bundlePricingMode === 'components' && Array.isArray(item.bundleIncludedIds)
        ? item.bundleIncludedIds.filter(Boolean)
        : [];
      if (componentIds.length > 0) {
        const componentCosts = componentIds.map((addonId) => resolveAddonCost(catalog, addonId, quote?.modelId));
        cost = componentCosts.every((resolved) => resolved.cost != null)
          ? componentCosts.reduce((sum, resolved) => sum + resolved.cost, 0)
          : null;
        costSource = 'bundle-components';
      } else {
        const resolved = resolveAddonCost(catalog, item.catalogId, quote?.modelId,
          sameModel && sameItem ? existing?.supplierSelections?.[item.id] : null, !!item.tailgateAccessoriesIncluded);
        cost = resolved.cost != null ? resolved.cost * Math.max(1, Math.floor(Number(item.quantity) || 1)) : null; // 數量×單位成本
        costSource = resolved.source;
        supplierId = resolved.supplierId;
        supplierName = resolved.supplierName;
      }
    }
    const discounts = (item.discounts || []).map((row) => normalizeDiscount(row));
    const totalDiscount = totals.itemTotals[item.id]?.discount || 0;
    // 所有舊版單項優惠都併為一筆；前台與後台不再各自保留一套折扣。
    const pricingDiscount = totalDiscount;
    return {
      id: item.id,
      catalogId: item.catalogId || null,
      kind: item.kind || 'other',
      name: item.name || '',
      note: String(item.note || '').trim(),
      gift: !!item.gift,
      salePrice: money(item.price),
      netPrice: totals.itemTotals[item.id]?.net || 0,
      discounts,
      baseDiscountTotal: 0,
      pricingDiscount,
      cost,
      costKnown: cost != null,
      costSource,
      valueType: item.kind === 'vehicle' ? 'commission' : 'cost',
      supplierId,
      supplierName,
      backendCustom: !!item.backendCustom,
      ...(item.tailgateAccessoriesIncluded ? { tailgateAccessoriesIncluded: true } : {}),
    };
  });
  const otherCosts = partitionedCosts.otherCosts;
  const snapshot = calculatePricingSnapshot(
    lines, otherCosts, totals.generalDiscountTotal, totals.total, totals.profitDiscountTotal,
    extraIncomeTotal(existing?.extraIncome),
  );
  const id = kind === 'deal' ? `deal:${dealId}` : `quote:${quote?.id}`;
  return {
    id,
    kind,
    clientId: quote?.clientId || existing?.clientId || null,
    quoteId: quote?.id || existing?.quoteId || null,
    dealId: dealId || existing?.dealId || null,
    extraIncome: existing?.extraIncome || {},
    modelId: quote?.modelId || existing?.modelId || null,
    model: quote?.model || existing?.model || '',
    lines,
    lineCosts: Object.fromEntries(lines.filter((line) => line.costKnown).map((line) => [line.id, line.cost])),
    lineCostSources: Object.fromEntries(lines.filter((line) => line.costKnown).map((line) => [line.id, line.costSource])),
    supplierSelections: Object.fromEntries(lines.filter((line) => line.supplierId).map((line) => [line.id, line.supplierId])),
    otherCosts,
    saleTotal: snapshot.saleTotal,
    originalTotal: totals.originalTotal,
    itemDiscountTotal: totals.itemDiscountTotal,
    generalDiscountTotal: totals.generalDiscountTotal,
    profitDiscountTotal: totals.profitDiscountTotal,
    companyFundedDiscountTotal: totals.generalDiscountTotal - totals.profitDiscountTotal,
    giftValueTotal: totals.giftValueTotal,
    customerBenefitTotal: totals.customerBenefitTotal,
    generalDiscounts,
    customItemHistory: Array.isArray(existing?.customItemHistory) ? existing.customItemHistory : [],
    discountTotal: totals.discountTotal,
    costComplete: snapshot.complete,
    costTotal: snapshot.costTotal,
    knownCostTotal: snapshot.knownCostTotal,
    commissionTotal: snapshot.commissionTotal,
    accessoryProfitTotal: snapshot.accessoryProfitTotal,
    otherCostTotal: snapshot.otherCostTotal,
    profit: snapshot.profit,
    belowCost: snapshot.profit != null && snapshot.profit < 0,
    capturedAt: existing?.capturedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function updatePricingCosts(record, lineCosts = {}, otherCosts = [], lineDiscounts = null) {
  record = normalizePricingRecord(record);
  const lines = (record?.lines || []).map((line) => {
    const has = Object.prototype.hasOwnProperty.call(lineCosts, line.id);
    const cost = has ? money(lineCosts[line.id]) : null;
    const hasPricingDiscount = lineDiscounts != null
      && Object.prototype.hasOwnProperty.call(lineDiscounts, line.id);
    const baseDiscountTotal = lineDiscounts != null ? 0 : money(line.baseDiscountTotal
      ?? Math.max(0, money(line.salePrice) - money(line.netPrice) - money(line.pricingDiscount)));
    const pricingDiscount = Math.min(
      hasPricingDiscount ? money(lineDiscounts[line.id]) : money(line.pricingDiscount),
      Math.max(0, money(line.salePrice) - baseDiscountTotal),
    );
    return {
      ...line,
      baseDiscountTotal,
      pricingDiscount,
      netPrice: Math.max(0, money(line.salePrice) - baseDiscountTotal - pricingDiscount),
      cost,
      costKnown: has,
      costSource: has ? (record?.lineCostSources?.[line.id] || line.costSource || 'manual') : null,
      supplierId: record?.supplierSelections?.[line.id] || null,
      supplierName: record?.supplierSelections?.[line.id] ? line.supplierName : null,
    };
  });
  const normalizedOther = otherCosts.map((row) => ({
    id: row.id,
    name: String(row.name || '其他成本'),
    amount: money(row.amount),
  }));
  const calculatedOriginalTotal = lines.reduce((sum, line) => (
    line.gift ? sum : sum + money(line.salePrice)
  ), 0);
  const calculatedItemDiscountTotal = lines.reduce((sum, line) => (
    line.gift ? sum : sum + Math.max(0, money(line.salePrice) - money(line.netPrice))
  ), 0);
  const editingQuoteDiscounts = lineDiscounts != null;
  const originalTotal = editingQuoteDiscounts ? calculatedOriginalTotal : money(record?.originalTotal ?? calculatedOriginalTotal);
  const itemDiscountTotal = editingQuoteDiscounts ? calculatedItemDiscountTotal : money(record?.itemDiscountTotal);
  const generalDiscountTotal = money(record?.generalDiscountTotal);
  const profitDiscountTotal = money(record?.profitDiscountTotal ?? generalDiscountTotal);
  const discountTotal = itemDiscountTotal + generalDiscountTotal;
  const giftValueTotal = lines.reduce((sum, line) => (
    line.gift ? sum + money(line.salePrice) : sum
  ), 0);
  const saleTotal = editingQuoteDiscounts
    ? Math.max(0, originalTotal - discountTotal)
    : money(record?.saleTotal);
  const snapshot = calculatePricingSnapshot(
    lines, normalizedOther, generalDiscountTotal, saleTotal, profitDiscountTotal,
    extraIncomeTotal(record?.extraIncome),
  );
  return {
    ...record,
    lines,
    lineCosts: Object.fromEntries(lines.filter((line) => line.costKnown).map((line) => [line.id, line.cost])),
    lineCostSources: Object.fromEntries(lines.filter((line) => line.costKnown).map((line) => [line.id, line.costSource])),
    supplierSelections: Object.fromEntries(lines.filter((line) => line.supplierId).map((line) => [line.id, line.supplierId])),
    otherCosts: normalizedOther,
    originalTotal,
    itemDiscountTotal,
    discountTotal,
    giftValueTotal,
    customerBenefitTotal: discountTotal + giftValueTotal,
    profitDiscountTotal,
    companyFundedDiscountTotal: Math.max(0, generalDiscountTotal - profitDiscountTotal),
    saleTotal,
    costComplete: snapshot.complete,
    knownCostTotal: snapshot.knownCostTotal,
    costTotal: snapshot.costTotal,
    commissionTotal: snapshot.commissionTotal,
    accessoryProfitTotal: snapshot.accessoryProfitTotal,
    otherCostTotal: snapshot.otherCostTotal,
    profit: snapshot.profit,
    belowCost: snapshot.profit != null && snapshot.profit < 0,
    updatedAt: new Date().toISOString(),
  };
}

export function pricingSafetyStatus(record) {
  // 全部都還在等廠商報價時沒有目前售價，也沒有可被壓低到成本以下的金額。
  if (Array.isArray(record?.lines) && record.lines.length === 0 && money(record.saleTotal) === 0) return 'ok';
  if (!record?.costComplete) return 'incomplete';
  if (record.belowCost) return 'belowCost';
  return 'ok';
}
