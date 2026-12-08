import { calculateQuoteTotals } from './pricing.js';
import { DEFAULT_QUOTE_PRESETS } from './crm.js';

const money = (value) => Math.max(0, Math.round(Number(value) || 0));
export const DEFAULT_QUOTE_MODEL_YEAR = 2027;

/** LINE 報價用：以「萬」為單位，最多保留兩位小數。 */
export function formatWan(value) {
  const amount = money(value) / 10000;
  return `${Number(amount.toFixed(2))}萬`;
}

/**
 * LINE 文字的金額：整百元用「萬」（例 105.06 萬）；
 * 不是整百元（例 1,050,569）就寫完整元數，避免四捨五入後和報價圖金額不一致。
 */
function formatLineWan(value) {
  const amount = money(value);
  if (amount % 100 !== 0) return `${formatTwd(amount)} 元`;
  return formatWan(amount).replace('萬', ' 萬');
}

function formatTwd(value) {
  return money(value).toLocaleString('zh-TW');
}

export function formatVehicleSpec(value) {
  return String(value || '').trim()
    .replace(/^(?:2WD\s*)/iu, '')
    .replace(/(?:2027\s*年式\s*)?(?:KIA\s*)?(?:卡旺\s*)?(?:K2500\s*)?/iu, '')
    .replace(/(大單廂|單廂|雙廂)\s*(\d+)\s*人座/gu, '$1 $2 人座')
    .replace(/(\d+)\s*速\s*(手自排|手排)/gu, '$1 速$2')
    .replace(/人座\s+(?=\d+\s*速)/u, '人座｜')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 把型錄用的長名稱縮成 LINE 讀起來自然的版本。 */
export function compactQuoteItemName(value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (!name) return '';
  if (/^H架\s*[（(]兩支一組[）)]$/.test(name)) return 'H架兩隻';
  if (/^H架\s*[（(]一支[）)]$/.test(name)) return 'H架一隻';

  const liftgate = name.match(/^(?:滑特)?升降尾門\s*[（(]([^）)]+)[）)]$/);
  if (liftgate) return `${liftgate[1].replace(/尺/g, '呎')}升降尾門`;

  const packageName = name.match(/^(.+?)\s*[（(]([^）)]+)[）)]$/);
  if (packageName && (packageName[2].length >= 9 || /[\/／…+]/.test(packageName[2]))) {
    return packageName[1].trim();
  }
  return name.replace(/尺/g, '呎');
}

// LINE 報價分區：依配件在型錄裡的分類歸到 5 個區塊（順序即顯示順序）。
const SECTION_DEFS = [
  { key: 'body', title: '🚚 車輛本體' },
  { key: 'bed', title: '📦 車斗配備' },
  { key: 'chassis', title: '🔧 底盤懸吊・煞車' },
  { key: 'look', title: '✨ 外觀燈光' },
  { key: 'inside', title: '🪑 車內配備' },
  { key: 'other', title: '🧩 其他配件' },
  { key: 'fee', title: '📄 其他費用' },
];
const CATEGORY_SECTION = {
  '配備版本': 'body',
  '貨斗底板': 'bed', '客製車體': 'bed', '帆布': 'bed', '客製帆布': 'bed', '升降帆布': 'bed', '冷凍冷藏箱': 'bed', '電動歐翼': 'bed', '露營箱體': 'bed', '金屬製研': 'bed',
  '底盤強化': 'chassis',
  '燈組': 'look', '外觀空力': 'look', '車身改色': 'look', '防刮漆料': 'look', '烤漆周邊': 'look', '鋁圈': 'look',
  '駕駛科技': 'inside', '音響': 'inside', '配件': 'inside', '周邊配件': 'inside',
};
const CATALOG_BY_ID = new Map((DEFAULT_QUOTE_PRESETS.addons || []).map((addon) => [addon.id, addon]));

function sectionKeyOf(item) {
  if (item.kind === 'vehicle') return 'body';
  const cat = String(CATALOG_BY_ID.get(item.catalogId)?.cat || '');
  if (CATEGORY_SECTION[cat]) return CATEGORY_SECTION[cat];
  if (/尾門|隔熱紙/.test(cat)) return cat.includes('隔熱紙') ? 'look' : 'bed';
  return item.kind === 'other' ? 'fee' : 'other';
}

function warrantyText(item) {
  const months = Number(CATALOG_BY_ID.get(item.catalogId)?.warrantyMonths) || 0;
  if (!months) return '';
  return months % 12 === 0 ? `${months / 12} 年保固` : `${months} 個月保固`;
}

/**
 * 套餐原價與套餐優惠（使用者 2026-12-08：要以實際價格為準、不准騙人；有贈品要把贈品價格算進去）。
 * 原價＝套裝內含配件「目前實際售價」加總（不足套餐價時以套餐價計）＋這個套餐附送的贈品價格；
 * 套餐價以扣項前計（客人不要的另寫「不含」）。海報市場價不算。
 * 套餐附送的贈品：贈品項目 giftFrom＝套餐，或品項在套餐的 gifts 清單裡（每個贈品只算給一個套餐）。
 */
export function quoteBenefits(items = [], totals = {}, lookup = (id) => CATALOG_BY_ID.get(id)) {
  const list = Array.isArray(items) ? items : [];
  const gifts = list.filter((it) => it?.gift && !it.pending && money(it.price) > 0);
  const usedGifts = new Set();
  const packages = [];
  for (const item of list) {
    if (!item || item.gift || item.pending || item.kind === 'vehicle' || !item.catalogId) continue;
    const pkg = lookup(item.catalogId);
    const includes = Array.isArray(pkg?.includes) ? pkg.includes : [];
    if (!includes.length && !(pkg?.gifts || []).length) continue;
    const deducted = (Array.isArray(item.deductions) ? item.deductions : []).reduce((sum, row) => sum + money(row?.amount), 0);
    const base = money(item.price) + deducted;
    const parts = includes.map((id) => lookup(id));
    const partsKnown = includes.length > 0 && parts.every((part) => part && !part.pendingPrice);
    const partsTotal = partsKnown ? parts.reduce((sum, part) => sum + money(part.price), 0) : base;
    const ownGifts = gifts.filter((g) => !usedGifts.has(g) && (g.giftFrom === item.catalogId || (pkg.gifts || []).includes(g.catalogId)));
    ownGifts.forEach((g) => usedGifts.add(g));
    const giftValue = ownGifts.reduce((sum, g) => sum + money(g.price), 0);
    const componentSaving = Math.max(0, partsTotal - base);
    const saving = componentSaving + giftValue;
    if (saving <= 0) continue;
    packages.push({ item, base, giftValue, componentSaving, saving, list: base + saving, giftIds: ownGifts.map((g) => g.id) });
  }
  const packageSavingTotal = packages.reduce((sum, row) => sum + row.saving, 0);
  const componentSavingTotal = packages.reduce((sum, row) => sum + row.componentSaving, 0);
  const packageGiftTotal = packages.reduce((sum, row) => sum + row.giftValue, 0);
  const giftValueTotal = money(totals.giftValueTotal);
  const otherGiftTotal = Math.max(0, giftValueTotal - packageGiftTotal);
  return {
    packages, packageSavingTotal, packageGiftTotal, otherGiftTotal,
    originalWithGifts: money(totals.originalTotal) + giftValueTotal + componentSavingTotal,
    benefitTotal: packageSavingTotal + money(totals.discountTotal) + otherGiftTotal,
    byItemId: new Map(packages.map((row) => [row.item.id, row])),
    giftOwner: new Map(packages.flatMap((row) => row.giftIds.map((id) => [id, row.item]))),
  };
}

/** 套餐內容（客人選的規格會換進去，例：雙手機架組（磁吸））。 */
function packageContentLines(item) {
  const catalog = CATALOG_BY_ID.get(item.catalogId);
  if (!catalog) return [];
  const picked = String(item.optionValue || '').split('；').map((part) => part.slice(part.indexOf('：') + 1).trim()).filter(Boolean);
  const withPick = (line) => line.replace(/（([^（）]+?或[^（）]+?)）/, (whole, alts) => {
    const hit = alts.split('或').map((x) => x.trim()).find((x) => picked.includes(x));
    return hit ? `（${hit}）` : whole;
  }).replace(/四錄或環景二選一/, (whole) => ['四錄', '環景'].find((x) => picked.includes(x)) || whole);
  if (Array.isArray(catalog.lineContents) && catalog.lineContents.length) return catalog.lineContents.map(withPick);
  if (Array.isArray(catalog.includes) && catalog.includes.length > 2) {
    return catalog.includes.map((id) => CATALOG_BY_ID.get(id)?.name).filter(Boolean);
  }
  return [];
}

const BAR = '━━━━━━━━━━';
const INDENT = '　';

/** 由報價單即時生成可直接貼到 LINE 的純文字報價（分區版）。 */
export function buildQuoteMessage({
  customerName = '',
  planName = '',
  model = '',
  modelYear = '',
  items = [],
  generalDiscounts = [],
  addons = null,
} = {}) {
  const presetById = Array.isArray(addons) ? new Map(addons.map((addon) => [addon.id, addon])) : null;
  const lookup = (id) => presetById?.get(id) || CATALOG_BY_ID.get(id);
  const selectedItems = (Array.isArray(items) ? items : [])
    .filter((item) => String(item?.name || '').trim() && (item?.pending || item?.gift || money(item?.price) > 0));
  const pricedItems = selectedItems.filter((item) => !item.pending && (item.gift || money(item.price) > 0));
  const discounts = (Array.isArray(generalDiscounts) ? generalDiscounts : [])
    .filter((row) => String(row?.name || '').trim() && money(row?.amount) > 0);
  const totals = calculateQuoteTotals(pricedItems, discounts);
  const benefits = quoteBenefits(pricedItems, totals, lookup);
  const lines = [`${String(customerName || '').trim()}您好，目前方案整理如下：`, ''];

  const plan = String(planName || '').trim();
  if (plan) lines.push(`【${plan}】`);
  const vehicle = selectedItems.find((item) => item.kind === 'vehicle' && !item.pending);
  if (vehicle) {
    const yearText = String(modelYear || DEFAULT_QUOTE_MODEL_YEAR).trim();
    const modelSpec = formatVehicleSpec(model);
    lines.push(`${yearText} 年式 KIA 卡旺 K2500`);
    if (modelSpec) lines.push(modelSpec);
    lines.push('');
  }

  const giftItems = pricedItems.filter((item) => item.gift);
  const bySection = new Map(SECTION_DEFS.map((def) => [def.key, []]));
  for (const item of selectedItems.filter((row) => !row.gift)) {
    if (item.kind === 'vehicle' && item.pending) continue;
    bySection.get(sectionKeyOf(item)).push(item);
  }

  const pushSection = (title, rows) => {
    lines.push(BAR, title, BAR, ...rows, '');
  };

  for (const def of SECTION_DEFS) {
    const sectionItems = bySection.get(def.key);
    if (!sectionItems.length) continue;
    const rows = [];
    for (const item of sectionItems) {
      if (item.kind === 'vehicle') {
        rows.push(`・車輛售價：${formatLineWan(item.price)}`);
        continue;
      }
      // 套餐的規格已寫進下面的內容，品名後只寫選的值（四錄／磁吸／橘色），不寫一長串組名
      const rawOption = String(item.optionValue || '').trim();
      const option = CATALOG_BY_ID.get(item.catalogId)?.lineContents?.length
        ? rawOption.split('；').map((part) => part.slice(part.indexOf('：') + 1).trim()).filter(Boolean).join('／')
        : rawOption;
      const name = `${compactQuoteItemName(item.name)}${option ? `（${option}）` : ''}`;
      const saving = benefits.byItemId.get(item.id);
      const listText = saving ? `（原價 ${formatLineWan(saving.list)}${saving.giftValue ? `，含贈品 ${formatTwd(saving.giftValue)} 元` : ''}）` : '';
      rows.push(item.pending ? `・${name}：待廠商報價` : `・${name}：+${formatLineWan(item.price)}${listText}`);
      // 海報市場價只是參考，單獨一行、不算進原價與優惠
      const marketPrice = money(lookup(item.catalogId)?.marketPrice);
      if (marketPrice > 0 && !item.pending) rows.push(`${INDENT}市場價：${formatLineWan(marketPrice)}`);
      // 套餐要介紹裡面有什麼：有寫好的內容（lineContents）就用；否則有內含配件的套裝列出內含品名
      for (const line of packageContentLines(item)) rows.push(`${INDENT}✔ ${line}`);
      const itemNote = String(item.note || '').trim();
      if (itemNote) rows.push(`${INDENT}備註：${itemNote}`);
      const cut = (Array.isArray(item.deductions) ? item.deductions : [])
        .filter((row) => String(row?.name || '').trim() && money(row?.amount) > 0);
      if (cut.length) {
        const cutTotal = cut.reduce((sum, row) => sum + money(row.amount), 0);
        rows.push(`${INDENT}不含：${cut.map((row) => String(row.name).trim()).join('＋')}（已扣 ${formatLineWan(cutTotal)}）`);
      }
    }
    pushSection(def.title, rows);
  }

  if (giftItems.length > 0) {
    pushSection('🎁 贈品', giftItems.map((item) => {
      const value = money(item.price);
      const extra = [value > 0 ? `價值 ${formatTwd(value)} 元` : '', warrantyText(item)].filter(Boolean).join('，');
      const option = String(item.optionValue || '').trim();
      const owner = benefits.giftOwner.get(item.id);
      const ownerText = owner ? `（${compactQuoteItemName(owner.name).replace(/[（(][^）)]*[）)]/g, '').trim()}附贈）` : '';
      return `・${compactQuoteItemName(item.name)}${option ? `（${option}）` : ''}${extra ? `（${extra}）` : ''}${ownerText}`;
    }));
  }

  // 原價總計含贈品價值；贈品價值再以「贈品優惠」扣回，最終成交價仍是不含贈品的應付金額。
  lines.push('----------', `原價總計：${formatLineWan(benefits.originalWithGifts)}`, '----------');

  const discountLines = [];
  // 套餐優惠排第一（原價 → 套餐價；套餐附送的贈品算在套餐優惠裡，不再重複算贈品優惠）
  for (const row of benefits.packages) {
    const label = compactQuoteItemName(row.item.name).replace(/[（(][^）)]*[）)]/g, '').trim();
    discountLines.push(`${label}優惠：-${formatLineWan(row.saving)}（原價 ${formatLineWan(row.list)} → ${formatLineWan(row.base)}${row.giftValue ? `，含贈品 ${formatTwd(row.giftValue)} 元` : ''}）`);
  }
  for (const item of pricedItems) {
    if (item.gift) continue;
    for (const row of Array.isArray(item.discounts) ? item.discounts : []) {
      const amount = money(row?.amount);
      if (!amount) continue;
      const discountName = String(row?.name || '優惠').trim() || '優惠';
      const label = discountName === '優惠' ? `${compactQuoteItemName(item.name)}優惠` : discountName;
      discountLines.push(`${label}：-${formatLineWan(amount)}`);
    }
  }
  for (const row of discounts) discountLines.push(`${String(row.name).trim()}：-${formatLineWan(row.amount)}`);
  if (benefits.otherGiftTotal > 0) discountLines.push(`贈品優惠：-${formatLineWan(benefits.otherGiftTotal)}`);
  const benefitKinds = [benefits.packageSavingTotal, totals.discountTotal, benefits.otherGiftTotal].filter((x) => x > 0).length;
  if (benefits.packageSavingTotal > 0) {
    if (benefitKinds >= 2) discountLines.push(`總優惠 ${formatTwd(benefits.benefitTotal)} 元`);
  } else if (totals.giftValueTotal > 0 && totals.discountTotal > 0) {
    discountLines.push(`專案優惠加上贈品優惠，總優惠 ${formatTwd(totals.customerBenefitTotal)} 元`);
  }
  if (discountLines.length) lines.push(...discountLines, '----------');

  const finalText = formatLineWan(totals.total);
  lines.push(`✅ 最終優惠成交價：${finalText}${finalText.endsWith('萬') ? '元' : ''}`);
  return lines.join('\n');
}
