import dayjs from 'dayjs';
import { visibleDeals } from './dealVisibility.js';
import { PAINT_COMBO_ADDONS, PAINT_LEGACY_UPGRADES } from './paintCombos.js';
import { quoteVehicleModels } from './vehicles.js';
import { TAILGATE_INCLUDED_IDS, TAILGATE_INCLUDED_TEXT } from './addonRules.js';

// 莫蘭迪色調（低彩度，深淺主題皆可讀）
export const STATUS_COLOR = {
  ok: '#7d9b76',
  warn: '#bf8a5e',
  hot: '#c0764f',
  cold: '#b26b6b',
};

export const STATUS_LABEL = {
  ok: '追蹤中',
  warn: '待聯繫',
  hot: '久未聯繫',
  cold: '長期未聯繫',
};

export const CUSTOMER_KIND_LABEL = {
  purchase: '買車客戶',
  modification: '改裝客戶',
  both: '買車＋改裝',
  unclassified: '待分類',
};

/**
 * 客戶看板分類優先採用業務手動指定值；舊客戶則由既有案件自動判斷。
 * 客戶與案件保持分離，切換看板分類不會改寫或刪除任何案件。
 */
export function getClientCustomerKind(client, cases = []) {
  if (client?.customerKind === 'purchase' || client?.customerKind === 'modification') return client.customerKind;
  const types = new Set((cases || [])
    .filter((item) => !item.deletedAt && item.clientId === client?.id)
    .map((item) => item.type)
    .filter((type) => type === 'purchase' || type === 'modification'));
  if (types.has('purchase') && types.has('modification')) return 'both';
  if (types.has('purchase')) return 'purchase';
  if (types.has('modification')) return 'modification';
  return 'unclassified';
}

/** 追蹤規則預設值：超過 coldDays 天未聯繫 → 🟠久未聯繫；超過 deadDays 天 → 🔴長期未聯繫 */
export const DEFAULT_THRESHOLDS = { coldDays: 180, deadDays: 365 };

/** 清理使用者輸入的門檻：至少 1 天，且 deadDays 不小於 coldDays */
export function normalizeThresholds(t) {
  const coldDays = Math.max(1, Math.round(Number(t?.coldDays)) || DEFAULT_THRESHOLDS.coldDays);
  const deadDays = Math.max(coldDays, Math.round(Number(t?.deadDays)) || DEFAULT_THRESHOLDS.deadDays);
  return { coldDays, deadDays };
}

export function getClientStatus(client, thresholds) {
  const { coldDays, deadDays } = thresholds || DEFAULT_THRESHOLDS;
  const now = dayjs();
  const created = dayjs(client.createdAt);
  const lastContact = client.lastContact ? dayjs(client.lastContact) : null;
  const nextDate = client.nextDate ? dayjs(client.nextDate) : null;

  const daysSinceCreated = now.diff(created, 'day');
  const daysSinceContact = lastContact ? now.diff(lastContact, 'day') : null;

  if (!lastContact && daysSinceCreated >= deadDays) return 'cold';
  if (!lastContact && daysSinceCreated >= coldDays) return 'hot';
  if (daysSinceContact !== null && daysSinceContact >= deadDays) return 'cold';
  if (daysSinceContact !== null && daysSinceContact >= coldDays) return 'hot';
  if (nextDate && !nextDate.isAfter(now, 'day')) return 'warn';
  return 'ok';
}

export function clientMatchesFilter(client, filter, thresholds) {
  const { coldDays } = thresholds || DEFAULT_THRESHOLDS;
  const now = dayjs();
  const lastContact = client.lastContact ? dayjs(client.lastContact) : null;
  const created = dayjs(client.createdAt);

  if (filter === 'all') return true;
  if (filter === 'pending') {
    const nextDate = client.nextDate ? dayjs(client.nextDate) : null;
    return nextDate != null && !nextDate.isAfter(now, 'day');
  }
  if (filter === 'cold') {
    const daysSinceCreated = now.diff(created, 'day');
    const daysSinceContact = lastContact ? now.diff(lastContact, 'day') : null;
    if (!lastContact && daysSinceCreated >= coldDays) return true;
    if (daysSinceContact !== null && daysSinceContact >= coldDays) return true;
    return false;
  }
  // catId filter
  if (filter.startsWith('cat:')) return client.catId === filter.slice(4);
  // stageId filter
  if (filter.startsWith('stage:')) return client.stageId === filter.slice(6);
  // industry filter
  if (filter.startsWith('ind:')) return client.industry === filter.slice(4);
  return true;
}

export function sortClients(clients, sortKey) {
  const pinned = clients.filter((c) => c.pinned);
  const rest = clients.filter((c) => !c.pinned);

  const sorted = rest.slice().sort((a, b) => {
    if (sortKey === 'nextDate') {
      const da = a.nextDate || '9999-99-99';
      const db_ = b.nextDate || '9999-99-99';
      return da.localeCompare(db_);
    }
    if (sortKey === 'lastContact') {
      const da = a.lastContact || '0000-00-00';
      const db_ = b.lastContact || '0000-00-00';
      return db_.localeCompare(da);
    }
    if (sortKey === 'name') return a.name.localeCompare(b.name, 'zh-TW');
    if (sortKey === 'intent') return (b.intentLevel || 0) - (a.intentLevel || 0);
    // default: createdAt desc
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  return [...pinned, ...sorted];
}

export const CAT_COLORS = [
  '#bf8a5e', '#7d9b76', '#7291a8', '#9382a5',
  '#b58a96', '#6f9a9c', '#9a9a6f',
];

export const FIELD_COLORS = [
  '#bf8a5e', '#7d9b76', '#7291a8', '#9382a5',
  '#b26b6b', '#6f9a9c', '#9a9a6f', '#b58a96',
  '#8f7a68', '#8a919b',
];

export const FIELD_COLOR_NAMES = [
  '橘', '綠', '藍', '紫', '紅', '青', '橄', '粉', '棕', '灰',
];

export function generateId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 電話正規化：只留數字，方便比對（0912-345-678 與 0912345678 視為相同） */
export function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

/**
 * 找出可能重複的客戶：同電話（正規化後相同）優先，其次同姓名。
 * excludeId 用於編輯時排除自己。回傳第一個相符的客戶或 null。
 */
export function findDuplicateClient(clients, { name, phone }, excludeId = null) {
  const np = normalizePhone(phone);
  const nm = String(name || '').trim();
  if (np.length >= 6) {
    const byPhone = clients.find((c) => c.id !== excludeId && normalizePhone(c.phone) === np);
    if (byPhone) return { client: byPhone, reason: 'phone' };
  }
  if (nm) {
    const byName = clients.find((c) => c.id !== excludeId && (c.name || '').trim() === nm);
    if (byName) return { client: byName, reason: 'name' };
  }
  return null;
}

// ── 業務流程事件（客戶時間軸）────────────────────────────────────────────────
export const EVENT_TYPES = {
  contact:   { icon: '✅', label: '已聯繫',   color: '#7d9b76' },
  missed:    { icon: '📵', label: '未接',     color: '#b26b6b' },
  line:      { icon: '💬', label: 'LINE 摘要', color: '#6f9a9c' },
  quote:     { icon: '💲', label: '報價',     color: '#bf8a5e', hasAmount: true },
  visit:     { icon: '🚚', label: '看車試乘', color: '#7291a8' },
  loan:      { icon: '🏦', label: '貸款補件', color: '#9382a5' },
  order:     { icon: '📝', label: '下訂',     color: '#c0764f', hasAmount: true },
  delivery:  { icon: '🔑', label: '交車',     color: '#7d9b76' },
  aftercare: { icon: '🤝', label: '售後回訪', color: '#9a9a6f' },
  deal:      { icon: '🏆', label: '建立成交案', color: '#a99760' },
  occasion:  { icon: '🎉', label: '紀念日',   color: '#b58a96' },
};

/** 客戶詳情頁快速記錄事件的按鈕順序（已聯繫/未接另有專屬按鈕） */
export const QUICK_EVENT_KEYS = ['line', 'quote', 'visit', 'loan', 'order', 'delivery', 'aftercare'];

/** 交車後自動建立的售後回訪天數 */
export const DELIVERY_FOLLOWUP_DAYS = [3, 7, 30];

/**
 * 自訂日期欄位的紀念日提醒。
 * 欄位（type='date'）可設 recur：'yearly' 每年重複｜'once' 一次性｜'count' 從該日期起連續 N 年。
 * 回傳指定日期當天到期的 [{ field, client, years }]，years = 距原日期的年數。
 */
export function getOccasionsOnDate(clients, customFields, dateStr) {
  const out = [];
  const dateFields = customFields.filter(
    (f) => f.type === 'date' && f.recur && f.recur !== 'none'
  );
  if (dateFields.length === 0) return out;
  const year = Number(dateStr.slice(0, 4));
  const monthDay = dateStr.slice(5);
  for (const f of dateFields) {
    for (const c of clients) {
      const v = c.customFieldValues?.[f.id];
      if (!v || v.length < 10) continue;
      if (f.recur === 'once') {
        if (v === dateStr) out.push({ field: f, client: c, years: 0 });
        continue;
      }
      if (v.slice(5) !== monthDay) continue;
      const years = year - Number(v.slice(0, 4));
      if (years < 0) continue;
      if (f.recur === 'count' && years >= Math.max(1, Number(f.recurCount) || 1)) continue;
      out.push({ field: f, client: c, years });
    }
  }
  return out;
}

// ── 商用車報價：Kia 卡旺車型／配備／補助折抵選單（設定可編輯）──────────────
// _catalog 版本標記：用於自動升級尚未客製的舊型錄（見 resolveQuotePresets）
export const QUOTE_CATALOG_VERSION = 'kavan-2026-v88';
// 分類「客製帆布」改名「帆布」（使用者 2026-11-20）；舊選單升級時一併改名
const LEGACY_CANVAS_CATEGORY = '客製帆布';

const PREVIOUS_SAFETY_PACKAGE_DESC = '安卓四錄整合多媒體（台灣美邁、9吋安卓觸控螢幕、高清四錄影監控&360度環景、無線Carplay、卡旺專用底座）；六輪胎壓偵測器（6輪數據獨立顯示、太陽能與usb供電）';
const PREVIOUS_SAFETY_PACKAGE_DESC_V2 = '安卓四錄整合多媒體（台灣美邁、9吋安卓觸控螢幕、高清四錄影監控 & 360度環景、無線 CarPlay、卡旺專用底座）；6輪胎壓偵測器（6輪數據獨立顯示、太陽能與 USB 供電）';
const SAFETY_PACKAGE_DESC = '安卓整合多媒體（台灣美邁、9吋安卓觸控螢幕、無線 CarPlay、卡旺專用底座）；四錄影監控 或 360度環景（二選一）；6輪胎壓偵測器（6輪數據獨立顯示、太陽能與 USB 供電）';
const OLD_SAFETY_PACKAGE_NAME = '安全科技版（安卓四錄+360環景+六輪胎壓）';
const NEW_SAFETY_PACKAGE_NAME = '安全科技版（9吋安卓機 四錄／環景擇一＋6輪胎壓）';

const SWIFT_TAILGATE_CATEGORY = '滑特(升降尾門)';
const DOUBLE_FOLD_TAILGATE_CATEGORY = '雙折尾門';
const TAILGATE_CYLINDER_CATEGORY = '升降尾門的油壓缸';
const TAILGATE_ACCESSORY_CATEGORY = '尾門配件';
const WINDOW_FILM_CATEGORIES = [
  '隔熱紙（前擋／全車型）', '隔熱紙（單廂）', '隔熱紙（大單廂）', '隔熱紙（雙廂）',
];
const BODY_BUILD_CATEGORIES = ['帆布', '升降帆布', '冷凍冷藏箱', '電動歐翼', '露營箱體'];
const PERIPHERAL_ACCESSORY_CATEGORY = '周邊配件';
const TAILGATE_PRICE_BY_SIZE_ID = {
  '35': 40000,
  '40': 43000,
  '45': 43000,
  '50': 48000,
  '55': 48000,
};

// 報價配備分類顯示順序
export const QUOTE_ADDON_CATS = [
  '配備版本', '駕駛科技', '貨斗底板', SWIFT_TAILGATE_CATEGORY, DOUBLE_FOLD_TAILGATE_CATEGORY, TAILGATE_CYLINDER_CATEGORY, '客製車體', ...BODY_BUILD_CATEGORIES, '外觀空力', '燈組', '音響', '配件', PERIPHERAL_ACCESSORY_CATEGORY, ...WINDOW_FILM_CATEGORIES, '底盤強化', '金屬製研', '車身改色', '防刮漆料', '烤漆周邊', '鋁圈',
];

export const QUOTE_ADDON_SECTIONS = [
  {
    key: 'tailgate-system',
    label: '尾門系統',
    categories: [SWIFT_TAILGATE_CATEGORY, DOUBLE_FOLD_TAILGATE_CATEGORY, TAILGATE_CYLINDER_CATEGORY],
  },
  { key: 'window-film', label: '隔熱紙', categories: WINDOW_FILM_CATEGORIES },
  { key: 'body-color', label: '車身顏色', categories: ['車身改色', '防刮漆料', '烤漆周邊'] },
  { key: 'body-build', label: '車體打造', categories: BODY_BUILD_CATEGORIES },
  { key: 'peripheral-accessories', label: '周邊配件', categories: [PERIPHERAL_ACCESSORY_CATEGORY] },
];

// 三面帆布上一版預設售價（成本＋利潤 3,000）；升級時只有「還是這個價」的才換成新預設（成本＋5,000），使用者改過的不動
const CANVAS_PREVIOUS_PRICES = {
  'qa-canvas-single-standard': 17500, 'qa-canvas-single-lowered': 18500, 'qa-canvas-single-raised': 21000,
  'qa-canvas-large-standard': 17500, 'qa-canvas-large-lowered': 18500, 'qa-canvas-large-raised': 21000,
  'qa-canvas-double-standard': 12500, 'qa-canvas-double-lowered': 13500, 'qa-canvas-double-raised': 16500,
};

// 貨斗橡膠墊上一版預設售價（成本＋利潤 3,000）；升級時只有「還是這個價」的才換成新預設，使用者改過的不動
const RUBBER_PREVIOUS_PRICES = {
  'qa-floor-rubber-full-s': 8200, 'qa-floor-rubber-full-l': 7800, 'qa-floor-rubber-full-d': 7000,
  'qa-floor-rubber-only-s': 5600, 'qa-floor-rubber-only-l': 5400, 'qa-floor-rubber-only-d': 5000,
};

function withTailgateAccessories(item) {
  if (!/^qa-tailgate-(?:25|30|35|40|45|50|55|60-special|double-fold-(?:35|40|45|50|55|60))$/.test(item.id)) return item;
  const base = Number(item.price) || 0;
  return {
    ...item,
    price: item.tailgateAccessoriesIncluded || item.pendingPrice || base <= 0 ? base : base + 3000,
    tailgateAccessoriesIncluded: true,
    desc: String(item.desc || '').includes(TAILGATE_INCLUDED_TEXT)
      ? item.desc : [item.desc, TAILGATE_INCLUDED_TEXT].filter(Boolean).join('；'),
    locks: [...new Set([...(item.locks || []), ...TAILGATE_INCLUDED_IDS])],
  };
}

const VENDOR_QUOTE_ADDONS = [
  { id: 'qa-floor-rubber-full-s', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－全封（單廂）', price: 7200, desc: '材質厚度 5mm；橡膠墊鋪滿、邊縫用矽利康封死' },
  { id: 'qa-floor-rubber-full-l', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－全封（大單廂）', price: 6800, desc: '材質厚度 5mm；橡膠墊鋪滿、邊縫用矽利康封死' },
  { id: 'qa-floor-rubber-full-d', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－全封（雙廂）', price: 6000, desc: '材質厚度 5mm；橡膠墊鋪滿、邊縫用矽利康封死' },
  { id: 'qa-floor-rubber-only-s', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－只鋪底面（單廂）', price: 4600, desc: '材質厚度 5mm；螺絲鎖固，保留透氣空隙' },
  { id: 'qa-floor-rubber-only-l', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－只鋪底面（大單廂）', price: 4400, desc: '材質厚度 5mm；螺絲鎖固，保留透氣空隙' },
  { id: 'qa-floor-rubber-only-d', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗橡膠墊－只鋪底面（雙廂）', price: 4000, desc: '材質厚度 5mm；螺絲鎖固，保留透氣空隙' },
  { id: 'qa-floor-galvanized', cat: '貨斗底板', group: 'g-cargo-floor', name: '錏花板（鍍鋅鐵板） 台語：灰板(花紋的)', price: 0, pendingPrice: true, desc: '材質厚度 5mm；依貨斗尺寸與施工規格向廠商確認價格' },
  { id: 'qa-floor-galvanized-flat', cat: '貨斗底板', group: 'g-cargo-floor', name: '錏花平板（鍍鋅鋼板） 台語：灰板(沒花紋的)', price: 0, pendingPrice: true, desc: '材質厚度 5mm；依貨斗尺寸與施工規格向廠商確認價格' },
  { id: 'qa-floor-stainless', cat: '貨斗底板', group: 'g-cargo-floor', name: '貨斗白鐵底板', price: 0, pendingPrice: true, desc: '材質厚度 5mm；依貨斗尺寸與施工規格向廠商確認價格' },
  { id: 'qa-tailgate-25', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（2.5尺）', price: 37000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-30', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（3尺）', price: 40000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-35', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（3.5尺）', price: 40000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-40', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（4尺）', price: 43000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-45', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（4.5尺）', price: 43000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-50', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（5尺）', price: 48000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-55', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（5.5尺）', price: 48000, desc: '選定尾門尺寸後，再依載重需求選擇雙缸或四缸油壓缸；實際配置仍依施工內容確認' },
  { id: 'qa-tailgate-60-special', cat: SWIFT_TAILGATE_CATEGORY, group: 'g-tailgate-size', name: '升降尾門（6尺特規）', price: 0, pendingPrice: true, desc: '6尺屬特殊規格，需依車型、載重、平台尺寸與施工內容向廠商確認價格' },
  { id: 'qa-tailgate-double-cylinder', cat: TAILGATE_CYLINDER_CATEGORY, name: '雙缸油壓缸（800～1,000kg）', price: 8000, desc: '搭配升降尾門尺寸選用；實際承重仍依車型、平台與施工內容確認' },
  { id: 'qa-tailgate-four-cylinder', cat: TAILGATE_CYLINDER_CATEGORY, name: '四缸油壓缸（約1,200kg 特製規格）', price: 0, pendingPrice: true, desc: '需確認載重、平台尺寸、車體與四缸配置後向廠商報價' },
  ...[
    ['35', '3.5'], ['40', '4'], ['45', '4.5'], ['50', '5'], ['55', '5.5'], ['60', '6'],
  ].map(([id, size]) => ({
    id: `qa-tailgate-double-fold-${id}`, cat: DOUBLE_FOLD_TAILGATE_CATEGORY, group: 'g-tailgate-double-fold-size',
    name: `雙折尾門（${size}尺）`, price: TAILGATE_PRICE_BY_SIZE_ID[id] || 0,
    pendingPrice: !TAILGATE_PRICE_BY_SIZE_ID[id],
    desc: TAILGATE_PRICE_BY_SIZE_ID[id]
      ? '單折／雙折同尺寸同價；價格只依尾門尺寸區分，實際承重與施工規格仍需確認'
      : '6尺屬特殊規格，需依車型、載重、平台尺寸與施工內容向廠商確認價格',
  })),
  { id: 'qa-truck-air-deflector', cat: '客製車體', name: '貨車導流板', price: 3500, pendingPrice: false, desc: '依車型、車頭與車體尺寸安裝；售價 3,500 元' },
  { id: 'qa-h-rack-single', cat: '客製車體', name: 'H架（一支）', price: 5000, pendingPrice: false, desc: '單支 H 架；實際高度與固定方式依載運需求確認' },
  { id: 'qa-h-rack-pair', cat: '客製車體', name: 'H架（兩支一組）', price: 9000, pendingPrice: false, desc: '兩支 H 架一組；實際高度、間距與固定方式依載運需求確認' },
].map(withTailgateAccessories);

// 2026 卡旺配件表與 2025/11 商用車隔熱紙表中，原選單尚未拆開列出的品項。
// 這裡只放客戶可見的名稱、售價與規格；業務價／成本另外存在內部成本資料，不進客戶報價。
const SUPPLIER_SHEET_ADDONS = [
  { id: 'qa-android-surround', cat: '駕駛科技', name: '9吋安卓機＋四錄／環景（擇一）＋專用底座', price: 35000, warrantyMonths: 12, choiceLabel: '影像系統', choices: ['四錄', '環景'], desc: '四錄、環景二選一；內含中央置物盒；1 年保固' },
  { id: 'qa-tpms-6', cat: '駕駛科技', name: '6輪胎壓偵測器', price: 5000, warrantyMonths: 12, desc: '1 年保固' },
  { id: 'qa-cruise', cat: '駕駛科技', name: '定速巡航', price: 8000, warrantyMonths: 48, desc: '4 年保固' },
  { id: 'qa-media-controls', cat: '駕駛科技', name: '多媒體音控', price: 12000, warrantyMonths: 48, desc: '4 年保固' },
  { id: 'qa-audio-65', cat: '音響', name: '6.5吋音響升級', price: 5000, warrantyMonths: 12, desc: '含專用線組；12 個月保固' },
  { id: 'qa-tweeter', cat: '音響', name: '高音喇叭', price: 3000, warrantyMonths: 12, desc: '含專用線組；12 個月保固' },
  { id: 'qa-star-led-head', cat: '燈組', name: 'LED 頭燈組', price: 4000, warrantyMonths: 6, desc: '6 個月保固' },
  { id: 'qa-star-led-tail', cat: '燈組', name: 'LED 尾燈組', price: 2500, warrantyMonths: 6, desc: '6 個月保固' },
  { id: 'qa-cargo-led-marker', cat: '燈組', name: '貨斗LED定位燈（一組4條 前後）', price: 3590, choiceLabel: '燈光顏色', choices: ['藍紫', '白', '紅'], desc: '貨斗LED定位燈；一組4條（前後）；藍紫／白／紅三色擇一' },
  { id: 'qa-star-led-fog', cat: '燈組', name: 'LED 霧燈', price: 1800, warrantyMonths: 6, choiceLabel: '燈光顏色', choices: ['黃金光', '白光'], desc: '黃金光／白光擇一；6 個月保固' },
  { id: 'qa-magnetic-work-light', cat: '燈組', name: '磁吸工作燈', price: 589, allowQuantity: true, desc: '磁吸式工作燈' },
  { id: 'qa-puddle-lamp', cat: '燈組', name: 'LED 側邊照地燈', price: 3500, warrantyMonths: 6, desc: '含防水快速開關；6 個月保固' },
  { id: 'qa-haash-golden-side-lamp', cat: '燈組', name: 'HAASH 黃金側邊燈', price: 4680, desc: '側邊警示燈＋照地警戒線；倒車時輔助從螢幕看清車輪軌跡；專用白鐵燈架' },
  { id: 'qa-interior-led-single', cat: '燈組', group: 'g-interior-led', name: 'LED 室內燈＋牌照燈組（單廂）', price: 600, warrantyMonths: 6, desc: '6 個月保固' },
  { id: 'qa-interior-led-double', cat: '燈組', group: 'g-interior-led', name: 'LED 室內燈＋牌照燈組（雙廂）', price: 700, warrantyMonths: 6, desc: '6 個月保固' },
  { id: 'qa-phone-basic', cat: '配件', name: '一般手機架組', price: 1300 },
  { id: 'qa-phone-a-pillar', cat: '配件', name: 'A柱手機架組', price: 1500 },
  { id: 'qa-rear', cat: '金屬製研', name: '車尾後防撞桿', price: 7500, desc: '要變更／尾門升降帆無法裝' },
  { id: 'qa-rear-dr-rgb', cat: '金屬製研', name: 'DR 漫反射後防撞桿（RGB 幻彩變色）', price: 13800, warrantyMonths: 6, desc: '二次照明警示燈；RGB幻彩變色；APP控色；原車孔位對鎖；鍍鋅鐵製；合法變更申請（變更須依監理規定辦理）；需變更；尾門車無法安裝' },
  { id: 'qa-boss-mudflap', cat: '金屬製研', name: 'BOSS 白鐵擋泥板', price: 3580, desc: '304厚白鐵；鏡面拋光；原廠孔位；直上安裝；高辨識度；強化防護；耐操耐磨；附BO$$貼紙' },
  { id: 'qa-android-flagship', cat: '駕駛科技', name: '12.3吋安卓旗艦機（四錄／環景擇一，含K2500專用底座）', price: 43800, warrantyMonths: 12, choiceLabel: '影像系統', choices: ['四錄', '環景'], locks: ['qa-pkg2-flagship-upgrade'], desc: '12.3吋超寬螢幕；1080P四錄高清；8GB RAM / 128GB ROM；MTK八核心；4G SIM卡聯網；無線CarPlay；K2500專用底座；建議完工價；內含中央置物盒；1 年保固' },
  { id: 'qa-pkg2-flagship-upgrade', cat: '配備版本', parentId: 'qa-pkg2', parentIds: ['qa-pkg2', 'qa-double-cab-package', 'qa-single-cab-package', 'qa-tier-entry', 'qa-tier-plus', 'qa-tier-top'], name: '安全科技版升級：9吋改 12.3吋安卓四錄旗艦機（補價差）', price: 9800, locks: ['qa-android-flagship'],
    desc: '安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、入門／進階／高階套餐、雙廂旗艦套裝、單廂旗艦套裝皆可加購）；旗艦機為四錄，影像系統請選四錄' },
  { id: 'qa-reverse-radar', cat: '駕駛科技', name: '倒車雷達', price: 3500, desc: '倒車雷達' },
  { id: 'qa-alu-step', cat: '金屬製研', name: '鋁合金腳踏板', price: 1880, desc: '鋁合金腳踏板' },
  { id: 'qa-toolbox-side', cat: '客製車體', name: '貨斗側掛工具箱', price: 8680, desc: '韓國進口；側掛收納；尾門車無法安裝' },
  { id: 'qa-toolbox-side-small', cat: '客製車體', name: '貨斗側掛工具箱（小）', price: 7000, desc: '側掛收納；尾門車無法安裝' },
  { id: 'qa-side-dr-yellow', cat: '金屬製研', name: 'DR 側邊防撞桿（黃光）', price: 25800, warrantyMonths: 6, desc: '單廂、大單廂適用，限 2WD；含 DR 漫反射側邊照地燈；原車鎖點安裝；保護原車電池與油桶；平整踏面；6 個月保固' },
  { id: 'qa-reverse-buzzer', cat: '駕駛科技', name: '倒車蜂鳴器（無三向）聲音自選', price: 1600, warrantyMonths: 6, desc: '無開關；聲音自選；6 個月保固' },
  { id: 'qa-grille-chrome', cat: '外觀空力', name: '電鍍水箱護罩', price: 3680, desc: '亮面電鍍；車頭中網' },
  { id: 'qa-gps-a18', cat: '駕駛科技', name: '4G GPS 車輛定位器（A18 4G LITE）', price: 9900,
    desc: '即時定位／歷史軌跡（最長180天軌跡回放）／電子圍籬／異常警報（超速提醒、震動警報、防拆提醒、進出圍欄通知）／電量顯示；定位 GPS／4G／Wi-Fi／LBS；電壓 DC 9–90V；尺寸 74×30×13.4mm；備用電池 50mAh；4G 網卡贈送 2 年（俊宇客戶再加碼贈送 1 年，合計 3 年）；GPS 車機永久保固；合約到期續約約 $300／月；專案優惠價 9,900 元' },
  { id: 'qa-film-fsk-front', cat: WINDOW_FILM_CATEGORIES[0], group: 'g-film-front', name: 'FSK 隔熱紙－前擋（KS78）', price: 8000, desc: '料號 99PVYPUFSKB122；單廂／大單廂／雙廂' },
  { id: 'qa-film-fsk-body-s', cat: WINDOW_FILM_CATEGORIES[1], group: 'g-film-body', name: 'FSK 隔熱紙－車身（KS20／KS40・單廂）', price: 6000, desc: '料號 99PVYPUFSKB120S' },
  { id: 'qa-film-fsk-body-l', cat: WINDOW_FILM_CATEGORIES[2], group: 'g-film-body', name: 'FSK 隔熱紙－車身（KS20／KS40・大單廂）', price: 7000, desc: '料號 99PVYPUFSKB120L' },
  { id: 'qa-film-fsk-body-d', cat: WINDOW_FILM_CATEGORIES[3], group: 'g-film-body', name: 'FSK 隔熱紙－車身（KS20／KS40・雙廂）', price: 11000, desc: '料號 99PVYPUFSKB120D' },
  { id: 'qa-film-smith-front', cat: WINDOW_FILM_CATEGORIES[0], group: 'g-film-front', name: 'Smith 隔熱紙－前擋（BELLA-70）', price: 5500, desc: '料號 99PVYPUT122；單廂／大單廂／雙廂' },
  { id: 'qa-film-smith-body-s', cat: WINDOW_FILM_CATEGORIES[1], group: 'g-film-body', name: 'Smith 隔熱紙－車身（BELLA-05／15／30／40／70・單廂）', price: 4500, desc: '料號 99PVYPUT120S' },
  { id: 'qa-film-smith-body-l', cat: WINDOW_FILM_CATEGORIES[2], group: 'g-film-body', name: 'Smith 隔熱紙－車身（BELLA-05／15／30／40／70・大單廂）', price: 5500, desc: '料號 99PVYPUT120L' },
  { id: 'qa-film-smith-body-d', cat: WINDOW_FILM_CATEGORIES[3], group: 'g-film-body', name: 'Smith 隔熱紙－車身（BELLA-05／15／30／40／70・雙廂）', price: 8500, desc: '料號 99PVYPUT120D' },
  { id: 'qa-film-3m-front', cat: WINDOW_FILM_CATEGORIES[0], group: 'g-film-front', name: '3M 隔熱紙－前擋（P70）', price: 7000, desc: '料號 99PVY3M35C；單廂／大單廂／雙廂' },
  { id: 'qa-film-3m-body-s', cat: WINDOW_FILM_CATEGORIES[1], group: 'g-film-body', name: '3M 隔熱紙－車身（P18／35／40／70・單廂）', price: 5000, desc: '料號 99PVY3M20CS' },
  { id: 'qa-film-3m-body-l', cat: WINDOW_FILM_CATEGORIES[2], group: 'g-film-body', name: '3M 隔熱紙－車身（P18／35／40／70・大單廂）', price: 6000, desc: '料號 99PVY3M20CL' },
  { id: 'qa-film-3m-body-d', cat: WINDOW_FILM_CATEGORIES[3], group: 'g-film-body', name: '3M 隔熱紙－車身（P18／35／40／70・雙廂）', price: 10000, desc: '料號 99PVY3M20CD' },
  // 米其林變色膜（使用者 2026-12-10）：前擋 12,000／成本 7,000；特仕版內含的前擋隔熱紙可補差額 9,000 升級（兩者互鎖，避免重複收費）
  { id: 'qa-film-michelin-front', cat: WINDOW_FILM_CATEGORIES[0], group: 'g-film-front', name: '米其林變色膜 隔熱紙－前擋', price: 12000, locks: ['qa-pkg1-film-upgrade'], desc: '前擋隔熱紙；米其林變色膜' },
  { id: 'qa-pkg1-film-upgrade', cat: '配備版本', parentId: 'qa-pkg1', parentIds: ['qa-pkg1', 'qa-double-cab-package', 'qa-single-cab-package', 'qa-tier-entry', 'qa-tier-plus', 'qa-tier-top'], name: '特仕版升級：前擋隔熱紙改米其林變色膜（補價差）', price: 9000, locks: ['qa-film-michelin-front'], desc: '特仕版內的前擋隔熱紙，升級為米其林變色膜，補價差 9,000 元（特仕版、入門／進階／高階套餐、雙廂旗艦套裝、單廂旗艦套裝皆可加購）' },
];

const LATEST_CATALOG_ADDONS = [
  {
    id: 'qa-travel-crossbar-single', cat: '金屬製研', name: 'Travel 鋁合金行李橫桿（單支）', price: 6500,
    desc: '單支計價；適用車型與固定方式依實車確認',
  },
  {
    id: 'qa-travel-crossbar', cat: '金屬製研', name: 'Travel 鋁合金行李橫桿（兩支一組）', price: 12000,
    desc: '兩支一組；法規認證合法變更；雙廂專用',
  },
  // 入門／進階／高階套餐（使用者 2026-12-08 海報）：卡旺價＝內含配件原價加總；海報市場價已依使用者 2026-12-08 要求刪除（不顯示）；
  // gifts＝選了就自動帶入的贈品（gift:true，取消版本時一起拿掉）。三個版本擇一（group），與雙廂／單廂套裝互鎖。
  {
    id: 'qa-tier-entry', cat: '配備版本', group: 'g-kavan-tier', name: '入門套餐（特仕版＋安全科技版）', price: 70000,
    choiceLabel: '影像系統', choices: ['四錄', '環景'],
    desc: '特仕版：前後行車紀錄器、GPS測速、PVC踏墊、深黑晴雨窗、倒車蜂鳴器、貨斗橡膠墊（全封）、奈米隔熱紙；安全科技版：九吋安卓機、無線CarPlay、四錄或環景二選一、6輪胎壓偵測。加贈好禮（價值 2,469 元）：卡旺方向盤套、專用避光墊、專用遮陽簾',
    // LINE 文字列出套餐內容（使用者 2026-12-08：要介紹套餐裡有什麼）
    lineContents: ['特仕版：前後行車紀錄器、GPS測速、PVC踏墊、深黑晴雨窗、倒車蜂鳴器、貨斗橡膠墊（全封）、奈米隔熱紙', '安全科技版：九吋安卓機、無線CarPlay、四錄或環景二選一、6輪胎壓偵測'],
    includes: ['qa-pkg1', 'qa-pkg2'],
    gifts: ['qa-steering-leather-cover', 'qa-dashboard-mat', 'qa-k2500-sunshade'],
    locks: ['qa-double-cab-package', 'qa-single-cab-package'],
  },
  {
    id: 'qa-tier-plus', cat: '配備版本', group: 'g-kavan-tier', name: '進階套餐（入門套餐＋多功能方向盤＋音響升級）', price: 99500,
    choiceLabel: '影像系統', choices: ['四錄', '環景'],
    desc: '含入門套餐全部配備；多功能方向盤（定速巡航＋音控鍵）；音響升級（四顆喇叭升級組：6.5吋碳纖維中低音＋高音喇叭、音質處理器＋專用線組）。加贈好禮（價值 5,969 元）：入門套餐好禮全部＋LED側邊照地燈',
    // LINE 文字列出套餐內容（使用者 2026-12-08：要介紹套餐裡有什麼）
    lineContents: ['特仕版：前後行車紀錄器、GPS測速、PVC踏墊、深黑晴雨窗、倒車蜂鳴器、貨斗橡膠墊（全封）、奈米隔熱紙', '安全科技版：九吋安卓機、無線CarPlay、四錄或環景二選一、6輪胎壓偵測', '多功能方向盤：定速巡航＋音控鍵', '音響升級：四顆喇叭升級組（6.5吋碳纖維中低音＋高音喇叭、音質處理器＋專用線組）'],
    includes: ['qa-pkg1', 'qa-pkg2', 'qa-pkg3', 'qa-tlsound'],
    gifts: ['qa-steering-leather-cover', 'qa-dashboard-mat', 'qa-k2500-sunshade', 'qa-puddle-lamp'],
    locks: ['qa-double-cab-package', 'qa-single-cab-package'],
  },
  {
    id: 'qa-tier-top', cat: '配備版本', group: 'g-kavan-tier', name: '高階套餐（進階套餐＋GTR魚眼大燈＋雙手機架＋尿素桶防撞桿）', price: 136900,
    choiceLabel: '影像系統', choices: ['四錄', '環景'],
    choiceGroups: [
      { label: '影像系統', choices: ['四錄', '環景'] },
      { label: '手機架固定方式', choices: ['重力', '磁吸'] },
      { label: '尿素桶防撞桿顏色', choices: ['橘色', '黑色'] },
    ],
    desc: '含進階套餐全部配備；GTR魚眼大燈（黑化）；雙手機架組（重力或磁吸）；尿素桶防撞桿（橘色或黑色）。加贈好禮（價值 12,349 元）：進階套餐好禮全部＋GUDE警示喇叭＋BOSS白鐵擋泥板',
    // LINE 文字列出套餐內容（使用者 2026-12-08：要介紹套餐裡有什麼）
    lineContents: ['特仕版：前後行車紀錄器、GPS測速、PVC踏墊、深黑晴雨窗、倒車蜂鳴器、貨斗橡膠墊（全封）、奈米隔熱紙', '安全科技版：九吋安卓機、無線CarPlay、四錄或環景二選一、6輪胎壓偵測', '多功能方向盤：定速巡航＋音控鍵', '音響升級：四顆喇叭升級組（6.5吋碳纖維中低音＋高音喇叭、音質處理器＋專用線組）', 'GTR魚眼大燈（黑化）', '雙手機架組（重力或磁吸）', '尿素桶防撞桿（橘色或黑色）'],
    includes: ['qa-pkg1', 'qa-pkg2', 'qa-pkg3', 'qa-tlsound', 'qa-gtr', 'qa-phone', 'qa-urea'],
    gifts: ['qa-steering-leather-cover', 'qa-dashboard-mat', 'qa-k2500-sunshade', 'qa-puddle-lamp', 'qa-speaker', 'qa-boss-mudflap'],
    locks: ['qa-double-cab-package', 'qa-single-cab-package'],
  },
  {
    id: 'qa-double-cab-package', cat: '配備版本', name: '雙廂旗艦套裝（17項配備）', price: 250000,
    // 套裝內含的配件有顏色／規格要跟客戶確認，每一組都要選（choiceLabel／choices 保留第一組給舊程式用）
    choiceLabel: '影像系統', choices: ['四錄', '環景'],
    choiceGroups: [
      { label: '影像系統', choices: ['四錄', '環景'] },
      { label: '後照鏡顏色', choices: ['黑', '白'] },
      { label: 'X7魚眼霧燈顏色', choices: ['黃金眼', '6000K 白光'] },
      { label: '尿素桶防撞桿顏色', choices: ['橘色', '黑色'] },
      { label: '手機架固定方式', choices: ['重力', '磁吸'] },
      { label: 'OMEGA鋁圈配色', choices: ['全銀', '內黑'] },
    ],
    desc: '雙廂專用。方案價 250,000 元，原配件價值 271,200 元；包含特仕版、多功能方向盤、安全科技版（四錄／環景二選一）、LED後照鏡、GTR魚眼頭燈、X7魚眼霧燈、TS避震、音響升級、延長側踏、Travel橫桿、尿素桶防撞桿、雙手機架、室內牌照燈、側邊照地燈、OMEGA鋁圈、HALO光環尾燈及KDM擾流前下巴',
    includes: [
      'qa-pkg1', 'qa-pkg3', 'qa-pkg2', 'qa-mirror1', 'qa-gtr', 'qa-fog', 'qa-ts', 'qa-tlsound',
      'qa-side', 'qa-travel-crossbar', 'qa-urea', 'qa-phone', 'qa-interior-led-double', 'qa-puddle-lamp',
      'qa-omega', 'qa-tail', 'qa-lip',
    ],
    locks: ['qa-tier-entry', 'qa-tier-plus', 'qa-tier-top'],
  },
  {
    // 單廂旗艦套裝（使用者 2026-12-08）：雙廂高階套裝拿掉雙廂專用的滑行側踏、Travel 橫桿，室內牌照燈換單廂版，加 BOSS 白鐵擋泥板
    id: 'qa-single-cab-package', cat: '配備版本', name: '單廂旗艦套裝（16項配備）', price: 225000,
    choiceLabel: '影像系統', choices: ['四錄', '環景'],
    choiceGroups: [
      { label: '影像系統', choices: ['四錄', '環景'] },
      { label: '後照鏡顏色', choices: ['黑', '白'] },
      { label: 'X7魚眼霧燈顏色', choices: ['黃金眼', '6000K 白光'] },
      { label: '尿素桶防撞桿顏色', choices: ['橘色', '黑色'] },
      { label: '手機架固定方式', choices: ['重力', '磁吸'] },
      { label: 'OMEGA鋁圈配色', choices: ['全銀', '內黑'] },
    ],
    desc: '單廂／大單廂適用。方案價 225,000 元，原配件價值 243,780 元；包含特仕版、多功能方向盤、安全科技版（四錄／環景二選一）、LED後照鏡、GTR魚眼頭燈、X7魚眼霧燈、TS避震、音響升級、尿素桶防撞桿、雙手機架、室內牌照燈、側邊照地燈、OMEGA鋁圈、HALO光環尾燈、KDM擾流前下巴及BOSS白鐵擋泥板',
    includes: [
      'qa-pkg1', 'qa-pkg3', 'qa-pkg2', 'qa-mirror1', 'qa-gtr', 'qa-fog', 'qa-ts', 'qa-tlsound',
      'qa-urea', 'qa-phone', 'qa-interior-led-single', 'qa-puddle-lamp',
      'qa-omega', 'qa-tail', 'qa-lip', 'qa-boss-mudflap',
    ],
    locks: ['qa-tier-entry', 'qa-tier-plus', 'qa-tier-top'],
  },
];

const PAINT_ACCESSORY_ADDONS = [
  { id: 'qa-paint-logo', cat: '烤漆周邊', name: 'Logo', price: 1500 },
  { id: 'qa-paint-wheel-cap', cat: '烤漆周邊', name: '輪胎蓋', price: 3000 },
  { id: 'qa-paint-deflector', cat: '烤漆周邊', name: '順風板烤漆', price: 5500 }, // 使用者 2026-12-29：售價 5,500，成本不變
  { id: 'qa-paint-cargo-box', cat: '烤漆周邊', name: '車廂烤漆', price: 12000, pendingPrice: false, desc: '車廂烤漆，不含全車車身改色' },

];

const PERIPHERAL_ACCESSORY_ADDONS = [
  { id: 'qa-k2500-sunshade', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '卡旺專用遮陽簾', price: 1280, desc: '雙層車窗遮陽簾；網紗層＋隱私層' },
  { id: 'qa-steering-leather-cover', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '卡旺方向盤皮革套', price: 600,
    choiceLabel: '款式', choices: ['石墨灰【NAPPA皮革款】', '硫石紅【NAPPA皮革款】', '岩石棕色【NAPPA皮革款】', '紅色縫線【透氣牛皮+系列】'],
    desc: '專用版型；多款可選（石墨灰／硫石紅／岩石棕色 NAPPA 皮革款、紅色縫線透氣牛皮+系列）' },
  { id: 'qa-dashboard-mat', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '卡旺專用避光墊', price: 589, desc: '反折射避光墊；2021年後卡旺適用' },
  { id: 'qa-double-cab-storage-box', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '雙廂貨車置物盒', price: 389, desc: '雙廂貨車專用' },
  { id: 'qa-keyless-fuel-cap', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '免鑰匙油箱蓋', price: 599, desc: '柴油油箱蓋' },
  // 2026-11-20 使用者提供的配件海報（車室細節升級／車室舒適升級）；成本還沒提供（顯示待補成本）
  { id: 'qa-hana-ac-filter', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: 'Hanafilter 冷氣濾網', price: 990, desc: '卡旺專用；韓國製造' },
  { id: 'qa-shift-knob-cover', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '自排排檔桿保護蓋', price: 1480, desc: '碳纖維紋路排檔飾蓋；自排車款' },
  { id: 'qa-dual-fast-charger', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '45W車用快充頭', price: 2180, warrantyMonths: 6, desc: '12V–24V；Type-C 45W＋USB 18W；6 個月保固' },
  { id: 'qa-armrest-pillow', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '中央扶手靠枕', price: 820, desc: '黑色菱格紋；側邊收納袋' },
  { id: 'qa-cooling-seat-cushion', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '涼感果凍坐墊', price: 649, desc: '黑色前座款；1 顆' },
  {
    id: 'qa-side-led-housing', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '側邊 LED 方向燈殼', price: 1190,
    desc: '霧白側邊燈殼 2 顆，內含橘色鹵素燈泡',
  },
  { id: 'qa-side-led-bulb', cat: PERIPHERAL_ACCESSORY_CATEGORY, name: '側邊 LED 方向燈【燈芯】', price: 249 },
];

const BODY_BUILD_ADDONS = [
  { id: 'qa-canvas-single-standard', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－單廂標準高', price: 19500, desc: '斗上高度約 148 cm；實際高度及 2WD／4WD 適用性於施工前確認' },
  { id: 'qa-canvas-single-lowered', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－單廂降低版', price: 20500, desc: '最低斗上高度約 130 cm，平頂且不修改原有頭立；實際適用性於施工前確認' },
  { id: 'qa-canvas-single-raised', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－單廂加高 1 台尺', price: 23000, desc: '標準高增加約 30.3 cm，推估斗上高度約 178 cm；實際完工高度於施工前確認' },
  { id: 'qa-canvas-large-standard', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－大單廂標準高', price: 19500, desc: '斗上高度約 148 cm；實際高度及 2WD／4WD 適用性於施工前確認' },
  { id: 'qa-canvas-large-lowered', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－大單廂降低版', price: 20500, desc: '最低斗上高度約 130 cm，平頂且不修改原有頭立；實際適用性於施工前確認' },
  { id: 'qa-canvas-large-raised', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－大單廂加高 1 台尺', price: 23000, desc: '標準高增加約 30.3 cm，推估斗上高度約 178 cm；實際完工高度於施工前確認' },
  { id: 'qa-canvas-double-standard', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－雙廂標準高', price: 14500, desc: '斗上高度約 148 cm；實際高度及 2WD／4WD 適用性於施工前確認' },
  { id: 'qa-canvas-double-lowered', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－雙廂降低版', price: 15500, desc: '最低斗上高度約 130 cm，平頂且不修改原有頭立；實際適用性於施工前確認' },
  { id: 'qa-canvas-double-raised', cat: '帆布', group: 'g-custom-canvas', name: '三面帆布－雙廂加高 1 台尺', price: 18500, desc: '標準高增加約 30.3 cm，推估斗上高度約 178 cm；實際完工高度於施工前確認' },
  {
    id: 'qa-custom-canvas', cat: '帆布', group: 'g-custom-canvas', name: '特殊訂製帆布', price: 0, pendingPrice: true,
    desc: '特殊高度、材質、開門方式或施工內容需另向廠商詢價',
  },
  {
    id: 'qa-lift-canvas', cat: '升降帆布', name: '升降帆布', price: 130000,
    choiceLabel: '規格', choices: ['卡旺單廂・特殊電動升降（炬方鐵架帆布參考規格）'],
    desc: '規格：卡旺單廂・共用尾門馬達（3尺）；帆布墨綠；後掀門；側邊單折鐵架（單截拚）；特殊電動升降（上可掀下可放）。高度：降低（平車頭）195cm、升 80cm，斗內高 110–195cm；更高可再做（降 235cm、升 90cm、斗內高 150–240cm，但旁邊鐵架與尾門空洞會變大）。加價：帆布換色（黑／灰）+4,000、室內燈（4盞含開關）+5,000、鍊目+50／顆。代辦變更+2,500。以上未稅。價格待確認（廠商參考報價 120,000）。',
  },
  {
    id: 'qa-refrigerated-box', cat: '冷凍冷藏箱', name: '冷凍冷藏箱', price: 0, pendingPrice: true,
    desc: '依箱體尺寸、使用溫層、冷凍機組、供電方式與施工規格確認後報價',
  },
  {
    id: 'qa-electric-gullwing', cat: '電動歐翼', name: '電動歐翼', price: 0, pendingPrice: true,
    desc: '依箱體尺寸、開啟方向、電動機構與施工規格確認後報價',
  },
  {
    id: 'qa-camper-box', cat: '露營箱體', name: '露營箱體', price: 0, pendingPrice: true,
    desc: '依箱體尺寸、內裝、水電配置與設備需求確認後報價',
  },
];

const REQUIRED_QUOTE_ADDONS = [
  ...VENDOR_QUOTE_ADDONS,
  ...SUPPLIER_SHEET_ADDONS,
  ...LATEST_CATALOG_ADDONS,
  ...PAINT_COMBO_ADDONS,
  ...PAINT_ACCESSORY_ADDONS,
  ...PERIPHERAL_ACCESSORY_ADDONS,
  ...BODY_BUILD_ADDONS,
];

// v16 以前的內建值：只有仍等於舊預設的項目才自動套用最新版清單，
// 使用者自行改過名稱或售價的項目一律保留。
const V16_PREVIOUS_ADDON_DEFAULTS = {
  'qa-travel-crossbar': [12000, 'Travel 鋁合金行李橫桿'],
  'qa-android-surround': [35000, '安卓＋四錄＆環景＋專用底座'],
  'qa-tpms-6': [5000, '6輪胎壓偵測器'],
  'qa-android-flagship': [43800, '12.3吋安卓四錄旗艦機（含K2500專用底座）'],
  'qa-interior-led-double': [600, 'LED 室內燈＋牌照燈組（雙廂）'],
  'qa-cruise': [8000, '定速巡航'],
  'qa-media-controls': [12000, '多媒體音控'],
  'qa-star-led-head': [4000, '卡旺之星 LED 頭燈組'],
  'qa-star-led-tail': [2500, '卡旺之星 LED 尾燈組'],
  'qa-star-led-fog': [1800, '卡旺之星 LED 霧燈'],
  'qa-puddle-lamp': [3500, '側邊照地燈 2P'],
  'qa-turn': [1000, '改裝側邊方向燈殼（白）'],
  'qa-gtr': [27000, 'GTR大燈升級（三階切線）'],
  'qa-tail': [11800, 'LED光環尾燈組（卡旺專用原車直上）'],
  'qa-fog': [5800, '卡旺專用魚眼霧燈（黃金眼/6000K白光）'],
  'qa-mirror1': [8500, 'LED韓版後照鏡（方向燈+全視線）'],
  'qa-mirror2': [5000, '後照鏡組-全視線鏡片'],
  'qa-tlsound': [8800, 'TLSOUND音響升級（4顆碳纖維喇叭+高音+處理器）'],
  'qa-speaker': [2800, '專用喇叭改裝'],
  'qa-ts': [29800, 'TS氮氣液壓避震器（卡旺強化避震王）'],
  'qa-block': [7500, '抗震模塊4顆'],
  'qa-atc': [15000, 'ATC防傾桿'],
  'qa-leaf': [12000, '彈簧鋼板避震彈簧'],
  'qa-urea': [5000, '尿素桶防撞桿'],
  'qa-skid': [12000, '4WD專用鋁合金下護板'],
  'qa-rear': [7000, '車尾防撞鋼樑（2WD專用）'],
  'qa-roof': [15000, '車頂行李架/籃（單廂/大單廂專用）'],
};

const V26_PREVIOUS_ADDON_DESCRIPTIONS = {
  'qa-double-cab-package': '雙廂專用。型錄方案價 250,000 元，原配件價值標示 275,000 元；包含特仕版、多功能方向盤、安全科技版（四錄／環景二選一）、LED後照鏡、GTR魚眼頭燈、X7魚眼霧燈、TS避震、音響升級、延長側踏、Travel橫桿、尿素桶防撞桿、雙手機架、室內牌照燈、側邊照地燈、OMEGA鋁圈、HALO光環尾燈及KDM擾流前下巴',
  'qa-pkg2-flagship-upgrade': ['安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、入門／進階／高階套餐、雙廂旗艦套餐、單廂旗艦套裝皆可加購）；旗艦機為四錄，影像系統請選四錄', '安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、入門／進階／高階套餐、雙廂高階套裝、單廂旗艦套裝皆可加購）；旗艦機為四錄，影像系統請選四錄', '安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、入門／進階／高階版、雙廂高階套裝、單廂旗艦套裝皆可加購）；旗艦機為四錄，影像系統請選四錄', '安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、雙廂高階套裝皆可加購）；旗艦機為四錄，影像系統請選四錄', '安全科技版內的 9吋安卓機，升級為 12.3吋安卓四錄旗艦機（含K2500專用底座），補價差 9,800 元（安全科技版、雙廂高階套裝、單廂旗艦套裝皆可加購）；旗艦機為四錄，影像系統請選四錄'],
  'qa-star-led-fog': '黃金／白光；6 個月保固',
  'qa-puddle-lamp': '有裝防水快速開關；6 個月保固',
  'qa-side-dr-yellow': '大單廂專用；6 個月保固',
  'qa-tail': '原車尾燈模組3D開模、KIA K2500卡旺專用型。符合驗車規範：後尾燈-煞車燈-後方向燈-雙倒車燈-反光片；6 個月保固',
  'qa-omega': ['OMEGA WHEELS。減重22公斤 & 載重值+300公斤', '全銀輪圈／內黑配色擇一。OMEGA WHEELS。減重22公斤 & 載重值+300公斤'],
  // 2027 卡旺配件清單（2026-11-20）新增的備註
  'qa-rear-dr-rgb': '二次照明警示燈；RGB幻彩變色；APP控色；原車孔位對鎖；鍍鋅鐵製；合法變更申請（變更須依監理規定辦理）',
  'qa-boss-mudflap': '304厚白鐵；鏡面拋光；原廠孔位；直上安裝；高辨識度；強化防護；耐操耐磨',
  'qa-android-flagship': ['12.3吋超寬螢幕；1080P四錄高清；8GB RAM / 128GB ROM；MTK八核心；4G SIM卡聯網；無線CarPlay；K2500專用底座；建議完工價', '12.3吋超寬螢幕；1080P四錄高清；8GB RAM / 128GB ROM；MTK八核心；4G SIM卡聯網；無線CarPlay；K2500專用底座；建議完工價；中央置物盒另加 500 元；1 年保固'],
  'qa-android-surround': '四錄、環景二選一；中央置物盒另加 500 元；1 年保固',
  'qa-urea': '原車鎖點結構穩固、保護尿素桶防止破損',
  // 2027 清單（2026-12-04）更新的說明
  'qa-toolbox-side': '韓國進口；側掛收納',
  'qa-roof': ['單廂、大單廂專用', '雙廂專用'],
  'qa-mirror1': 'LED 方向燈＋全視線鏡片；6 個月保固',
  'qa-rear': '需變更；尾門車無法安裝',
  // 配件海報（2026-11-20）補的說明；原本沒有說明的用空字串
  'qa-k2500-sunshade': '', 'qa-dashboard-mat': '', 'qa-keyless-fuel-cap': '', 'qa-steering-leather-cover': ['', '專用版型；多款可選'],
  'qa-skid': '適用六期卡旺；原車鎖點結構穩固、防止跳石汙漬擊中中冷器',
  'qa-ext': '貨斗延長+350mm',
};

export const DEFAULT_QUOTE_PRESETS = {
  _catalog: QUOTE_CATALOG_VERSION,
  addonCategories: QUOTE_ADDON_CATS,
  // 車型與售價（報價單「選車型」下拉帶入車輛售價）
  models: quoteVehicleModels(),
  // 選購配備（一鍵帶入報價項目；cat 分類、desc 產品介紹皆依原廠型錄圖片文字）
  addons: [
    ...REQUIRED_QUOTE_ADDONS,
    // 配備版本升級
    { id: 'qa-pkg1', cat: '配備版本', name: '特仕版套件（行車紀錄器/GPS/踏墊/晴雨窗/隔熱紙…）', price: 30000,
      locks: ['qa-floor-rubber-full-s', 'qa-floor-rubber-full-l', 'qa-floor-rubber-full-d', 'qa-floor-rubber-only-s', 'qa-floor-rubber-only-l', 'qa-floor-rubber-only-d'], // 特仕版已含貨斗橡膠墊 5mm，不可再單選橡膠墊（含依車型分的全封／只鋪底面 6 種）
      lineContents: ['前後行車紀錄器、GPS測速、PVC踏墊、深黑晴雨窗、倒車蜂鳴器、貨斗橡膠墊（全封）、奈米隔熱紙'],
      desc: '電子式前後行車紀錄器、GPS天眼測速、PVC格紋防水踏墊、Kia卡旺深黑晴雨窗(組)、專用倒車蜂鳴器、貨斗橡膠墊5mm加厚、SmithBella奈米隔熱紙' },
    { id: 'qa-pkg2', cat: '配備版本', name: NEW_SAFETY_PACKAGE_NAME, price: 40000, choiceLabel: '影像系統', choices: ['四錄', '環景'],
      lineContents: ['九吋安卓機、無線CarPlay、四錄或環景二選一、6輪胎壓偵測'],
      desc: SAFETY_PACKAGE_DESC,
      includes: ['qa-android-surround', 'qa-tpms-6'] },
    { id: 'qa-pkg3', cat: '配備版本', name: '原裝多功能方向盤（定速巡航/音控鍵）', price: 20000,
      lineContents: ['定速巡航＋音控鍵'],
      desc: '定速巡航套件；多媒體音控鍵（音量控制/切換/免持/Mode）',
      includes: ['qa-cruise', 'qa-media-controls'] },
    // 外觀空力（NLD灣岸）
    { id: 'qa-aero', cat: '外觀空力', name: 'NLD空力套裝（前下巴+鏡蓋+側燈殼）', price: 12000,
      desc: '前下巴套件+後照鏡飾蓋+改裝側邊方向燈殼(白)。台灣研發設計鋁製模具、3D原車掃描、ABS強化熱塑材質(硬度佳彈性好)、原車直上不破壞保險桿、三段式本體、KDM風格設計',
      includes: ['qa-lip', 'qa-mcover', 'qa-turn'],
      locks: ['qa-mirror1'] }, // LED 韓版後照鏡會換掉整支後照鏡，與鏡蓋重疊
    { id: 'qa-lip', cat: '外觀空力', name: '前下巴套件', price: 9500, desc: 'NLD灣岸空力套件' },
    { id: 'qa-mcover', cat: '外觀空力', name: '後照鏡飾蓋', price: 2800, desc: 'NLD灣岸空力套件', locks: ['qa-mirror1'] },
    { id: 'qa-turn', cat: '外觀空力', name: '側邊霧白方向燈殼', price: 1200, desc: 'KDM 灣岸空力套件' },
    // 燈組
    { id: 'qa-led', cat: '燈組', name: '全車LED燈組合（含霧燈/室內/牌照/側邊照地）', price: 15000, warrantyMonths: 6,
      desc: '卡旺全車LED燈組（日行燈/大燈/遠燈/前後方向燈/後霧燈+倒車燈）、LED霧燈、LED室內燈+牌照燈（CANBUS解碼王）、極光側邊照地燈',
      includes: ['qa-star-led-head', 'qa-star-led-tail', 'qa-star-led-fog', 'qa-puddle-lamp'] },
    { id: 'qa-gtr', cat: '燈組', name: 'GTR-plus 魚眼大燈（黑化）', price: 28900, warrantyMonths: 12,
      desc: '精準照明、三階切線、完美無損。雙切驗車模式、日行燈換白光；安裝不破壞頭燈結構，12 個月保固' },
    { id: 'qa-tail', cat: '燈組', name: 'HALO 光環尾燈組（卡旺專用原車直上）', price: 11800, warrantyMonths: 6,
      desc: '原車尾燈模組3D開模、KIA K2500卡旺專用型；前方向燈需一併更換 LED。符合驗車規範：後尾燈-煞車燈-後方向燈-雙倒車燈-反光片；6 個月保固' },
    { id: 'qa-fog', cat: '燈組', name: 'X7 魚眼霧燈（黃金眼/6000K白光）', price: 5800, warrantyMonths: 6, choiceLabel: '燈光顏色', choices: ['黃金眼', '6000K 白光'],
      desc: 'SD 次世代魚眼霧燈、光型集中且照射度廣。黃金眼色系／6000K 白光色系；6 個月保固' },
    { id: 'qa-mirror1', cat: '燈組', group: 'g-mirror', name: 'LED 韓版後照鏡', price: 8500, warrantyMonths: 6, choiceLabel: '後照鏡顏色', choices: ['黑', '白'], locks: ['qa-mcover', 'qa-aero'], desc: 'LED 方向燈＋全視線鏡片；可烤漆顏色；6 個月保固' },
    { id: 'qa-mirror2', cat: '燈組', group: 'g-mirror', name: '全視線後照鏡', price: 5000, desc: '塑料黑、整片全視線鏡片' },
    // 音響
    { id: 'qa-tlsound', cat: '音響', name: '音響喇叭升級 4P', price: 9500, warrantyMonths: 12,
      desc: '6.5吋碳纖維中低音喇叭＋音質處理器＋專用線組、韓國原裝卡旺高音喇叭＋高音電容＋專用線組，組合含 4 顆喇叭；1 年保固',
      includes: ['qa-audio-65', 'qa-tweeter'] },
    { id: 'qa-speaker', cat: '音響', name: 'GUDE 警示喇叭', price: 2800, warrantyMonths: 6, desc: '6 個月保固' },
    // 配件
    { id: 'qa-phone', cat: '配件', name: '雙手機架組合（兩隻）', price: 3000, choiceLabel: '固定方式', choices: ['重力', '磁吸'], desc: '卡旺中控專用底座、A柱手把原車孔位底座；重力&磁吸二選一', includes: ['qa-phone-basic', 'qa-phone-a-pillar'] },
    // 底盤強化
    { id: 'qa-ts', cat: '底盤強化', name: 'TS 氮氣液壓避震器組', price: 29800, warrantyMonths: 24,
      desc: '含四輪定位乙次；韓國原裝 11mm 專用強化版、16 段舒適阻尼調整；2 年保固' },
    { id: 'qa-spring', cat: '底盤強化', name: '彈簧鋼板', price: 5500, desc: '增加支撐力、防止車尾下垂' },
    { id: 'qa-block', cat: '底盤強化', name: '抗震優力膠', price: 7800, desc: '吸收鋼板間的撞擊震動、防止左右側傾與下垂' },
    { id: 'qa-atc', cat: '底盤強化', name: 'ATC 防傾桿', price: 18500, desc: '2WD；優力膠套換紅色強化版' },
    { id: 'qa-leaf', cat: '底盤強化', name: '強化支撐彈簧', price: 15500, desc: '支撐力及載重能力提高、強化載重行駛穩定性' },
    // 金屬製研
    { id: 'qa-urea', cat: '金屬製研', name: '尿素桶防撞桿', price: 5500, choiceLabel: '顏色', choices: ['橘色', '黑色'], desc: '原車鎖點結構穩固、保護尿素桶防止破損；橘色／黑色' },
    { id: 'qa-side', cat: '金屬製研', name: '雙廂專用滑行側踏組', price: 18900, desc: '原車鎖點結構穩固、雙廂專用側邊登車踏板' },
    { id: 'qa-skid', cat: '金屬製研', name: '4WD 專用鋁合金下護板', price: 12500, desc: '適用六期卡旺；原車鎖點結構穩固、防止跳石汙漬擊中中冷器；噴砂橘' },
    { id: 'qa-roof', cat: '金屬製研', name: '車頂行李籃', price: 15500, desc: '雙廂專用；快拆式' },
    { id: 'qa-ext', cat: '金屬製研', name: '貨斗延伸護欄（+350mm）', price: 8500, desc: '貨斗延長+350mm；尾門展開・延伸護欄' },
    // 防刮漆料（roberlo）
    { id: 'qa-rob1', cat: '防刮漆料', group: 'g-roberlo', name: 'roberlo防刮漆料（2~2.5呎尾門）', price: 9000, desc: '標準色為消光黑、使用年限長達5年以上' },
    { id: 'qa-rob2', cat: '防刮漆料', group: 'g-roberlo', name: 'roberlo防刮漆料（3~3.5呎尾門）', price: 10000, desc: '標準色為消光黑、使用年限長達5年以上' },
    { id: 'qa-rob3', cat: '防刮漆料', group: 'g-roberlo', name: 'roberlo防刮漆料（4~4.5呎尾門）', price: 11000, desc: '標準色為消光黑、使用年限長達5年以上' },
    // 鋁圈
    { id: 'qa-omega', cat: '鋁圈', name: 'OMEGA鋁圈升級', price: 33800, choiceLabel: '配色', choices: ['全銀', '內黑'], desc: '2WD；全銀輪圈／內黑配色擇一。OMEGA WHEELS。減重22公斤 & 載重值+300公斤' },
  ],
  subsidies: [
    { id: 'qs-1', name: '汰舊換新補助', amount: 50000, funding: 'company' },
    { id: 'qs-2', name: '貨物稅減免', amount: 50000, funding: 'company' },
  ],
};

// 貸款期數與對應年利率（後台可改；報價單選期數時用該期年利率自動算月付款、但不顯示利率）
// 預設年利率取自常見市場區間，業務可依實際銀行核貸調整
export const DEFAULT_LOAN_TERMS = [
  { months: 12, rate: 4.5 },
  { months: 24, rate: 4.5 },
  { months: 36, rate: 4.5 },
  { months: 48, rate: 4.5 },
  { months: 60, rate: 4.5 },
  { months: 72, rate: 4.5 },
  { months: 84, rate: 4.5 },
];

const LEGACY_DEFAULT_LOAN_RATES = new Map([
  [12, 2.88], [24, 3], [36, 3.25], [48, 3.5], [60, 3.75], [72, 4.2],
]);

/** 把舊版內建利率升級成目前業務統一使用的 4.5% 概算；使用者自行改過的值則保留。 */
export function resolveLoanTerms(terms) {
  if (!Array.isArray(terms) || terms.length === 0) return DEFAULT_LOAN_TERMS;
  const isLegacyDefault = terms.length === LEGACY_DEFAULT_LOAN_RATES.size
    && terms.every((term) => LEGACY_DEFAULT_LOAN_RATES.get(Number(term.months)) === Number(term.rate));
  const previousDefaultMonths = [12, 24, 36, 48, 60, 72];
  const isPrevious45Default = terms.length === previousDefaultMonths.length
    && terms.every((term) => previousDefaultMonths.includes(Number(term.months)) && Number(term.rate) === 4.5);
  if (isLegacyDefault || isPrevious45Default) return DEFAULT_LOAN_TERMS;
  const valid = terms
    .map((term) => ({ months: Math.round(Number(term.months)), rate: Number(term.rate) || 0 }))
    .filter((term) => term.months > 0 && term.months <= 84);
  return valid.length > 0 ? valid : DEFAULT_LOAN_TERMS;
}

// 舊版通用預設配備名稱（用於判斷使用者是否從未客製過報價選單）
const LEGACY_ADDON_NAMES = ['框式車斗', '篷式車斗', '冷凍廂', '升降尾門', '貨斗加高'];

const LEGACY_TAILGATE_SIZE_SPLITS = {
  'qa-tailgate-30-35': ['qa-tailgate-30', 'qa-tailgate-35'],
  'qa-tailgate-40-45': ['qa-tailgate-40', 'qa-tailgate-45'],
  'qa-tailgate-50-55': ['qa-tailgate-50', 'qa-tailgate-55'],
};

/** 分類名稱同時用於舊報價的「沒有選配」紀錄；改名時保留舊名稱對照。 */
export function renameAddonCategory(presets, oldName, requestedName) {
  const name = String(requestedName || '').trim();
  const categories = [...new Set([...(presets.addonCategories || []),
    ...(presets.addons || []).map((item) => item.cat || '其他')])];
  const aliases = presets.addonCategoryAliases || {};
  if (!name || name === oldName || !categories.includes(oldName)
    || categories.includes(name) || Object.prototype.hasOwnProperty.call(aliases, name)) return presets;
  return {
    ...presets,
    addonCategories: categories.map((category) => category === oldName ? name : category),
    addons: (presets.addons || []).map((item) => item.cat === oldName ? { ...item, cat: name } : item),
    addonCategoryAliases: {
      ...Object.fromEntries(Object.entries(aliases).map(([previous, current]) =>
        [previous, current === oldName ? name : current])),
      [oldName]: name,
    },
  };
}

export function canonicalAddonCategories(names = [], aliases = {}) {
  return [...new Set(names.map((name) => aliases[name] || name))];
}

/** 取得套餐直接與間接包含的配備 id；防止巢狀套餐重複計價。 */
export function bundledAddonIds(addons = [], bundleId = '') {
  const byId = new Map((Array.isArray(addons) ? addons : []).map((addon) => [addon.id, addon]));
  const found = [];
  const visited = new Set([bundleId]);
  function visit(id) {
    const addon = byId.get(id);
    for (const childId of Array.isArray(addon?.includes) ? addon.includes : []) {
      if (!childId || visited.has(childId)) continue;
      visited.add(childId);
      found.push(childId);
      visit(childId);
    }
  }
  visit(bundleId);
  return found;
}

/** 舊報價若同時存有套餐與內含單品，自動保留套餐並移除重複單品。 */
export function removeBundledQuoteItems(items = [], addons = []) {
  const rows = Array.isArray(items) ? items : [];
  const selectedIds = new Set(rows.map((item) => item?.catalogId).filter(Boolean));
  const included = new Set();
  for (const addon of Array.isArray(addons) ? addons : []) {
    if (!selectedIds.has(addon.id) || !Array.isArray(addon.includes)) continue;
    for (const id of bundledAddonIds(addons, addon.id)) included.add(id);
  }
  return rows.filter((item) => !included.has(item?.catalogId));
}

/**
 * 解析儲存的報價選單：
 * - 沒有存過 → 用原廠型錄
 * - 舊版且未客製（配備仍為通用預設）→ 自動升級為卡旺原廠型錄
 * - 已客製 → 保留使用者資料，僅補上新的 models 欄位（新增欄位、不覆蓋）
 */
export function resolveQuotePresets(row) {
  if (!row || !Array.isArray(row.addons)) return DEFAULT_QUOTE_PRESETS;
  const cargoFloorCategory = (row.addonCategoryAliases || {})['貨斗底板'] || '貨斗底板';
  const normalizeCurrentAddon = (item) => {
    if (item.id === 'qa-lighting-custom' || TAILGATE_INCLUDED_IDS.includes(item.id) || PAINT_LEGACY_UPGRADES.includes(item.id)) return null;
    // 舊型錄只更新選購定義；單筆歷史報價並不在此修改。
    const paint = PAINT_COMBO_ADDONS.find((entry) => entry.id === item.id);
    if (paint && ![QUOTE_CATALOG_VERSION, 'kavan-2026-v87', 'kavan-2026-v86', 'kavan-2026-v85'].includes(row._catalog)) item = { ...item, ...paint, cat: row.addonCategoryAliases?.[paint.cat] || paint.cat };
    if (item.id === 'qa-paint-deflector' && ![QUOTE_CATALOG_VERSION, 'kavan-2026-v87', 'kavan-2026-v86'].includes(row._catalog)) item = { ...item, price: 5500 };
    if (item.id === 'qa-cargo-led-marker' && ![QUOTE_CATALOG_VERSION, 'kavan-2026-v87'].includes(row._catalog)) item = { ...item, price: 3590 };
    if (item.id === 'qa-side-dr-yellow' && row._catalog !== QUOTE_CATALOG_VERSION) {
      const latest = REQUIRED_QUOTE_ADDONS.find((addon) => addon.id === item.id);
      const previous = String(item.desc || '');
      // 更新舊型錄的適用範圍，保留自行改過的價格、額外備註及歷史報價。
      const oldDefaults = ['', '大單廂專用；6 個月保固', '大單廂專用；含 DR 漫反射側邊照地燈；原車鎖點安裝；保護原車電池與油桶；平整踏面；6 個月保固'];
      const desc = oldDefaults.includes(previous) ? latest.desc : previous.includes('大單廂專用')
        ? previous.replaceAll('大單廂專用', '單廂、大單廂適用，限 2WD')
        : previous.includes('單廂、大單廂適用，限 2WD') ? previous : '單廂、大單廂適用，限 2WD；' + previous;
      item = { ...item, desc };
    }
    item = withTailgateAccessories(item);
    // 已經沒在賣（使用者 2026-12-10）：DR 車尾後防撞桿（紅光）、煞車劃線碟＋競技來令片。舊報價單裡已選的照原樣顯示，成本項保留供舊報價／成交算利潤。
    if (['qa-rear-dr', 'qa-brake-kit'].includes(item.id)) return null; // 車尾後防撞桿 qa-rear 使用者 12-10 說還有賣，已恢復
    if (item.id === 'qa-android-console-box') return null; // 9吋、12.3吋安卓機都內含中央置物盒（使用者 2026-12-04），加購品項已刪
    if (item.id === 'qa-pkg2-console-box') return null; // 已併入獨立的「加購中央置物盒」
    if (item.id === 'qa-floor-rubber') return null; // 通用的「貨斗橡膠底板」已刪除（使用者 2026-11-20），只留依車型的 6 種橡膠墊
    const isCargoFloor = item.id?.startsWith('qa-floor-')
      || ['貨斗底板', cargoFloorCategory].includes(item.cat);
    if (!isCargoFloor || String(item.desc || '').includes('5mm')) return item;
    return {
      ...item,
      desc: `材質厚度 5mm${item.desc ? `；${item.desc}` : ''}`,
    };
  };
  if ([QUOTE_CATALOG_VERSION, 'kavan-2026-v87', 'kavan-2026-v86', 'kavan-2026-v85'].includes(row._catalog) && Array.isArray(row.addonCategories)) {
    return {
      ...row,
      _catalog: QUOTE_CATALOG_VERSION,
      models: quoteVehicleModels(),
      addons: row.addons.map(normalizeCurrentAddon).filter(Boolean),
    };
  }
  const names = row.addons.map((a) => a.name);
  const untouched = !row.models
    && names.length === LEGACY_ADDON_NAMES.length
    && names.every((n) => LEGACY_ADDON_NAMES.includes(n));
  if (untouched) return DEFAULT_QUOTE_PRESETS;
  const airDeflector = REQUIRED_QUOTE_ADDONS.find((item) => item.id === 'qa-truck-air-deflector');
  const galvanizedFloor = REQUIRED_QUOTE_ADDONS.find((item) => item.id === 'qa-floor-galvanized');
  const androidSurround = REQUIRED_QUOTE_ADDONS.find((item) => item.id === 'qa-android-surround');
  const cargoPaintPreset = REQUIRED_QUOTE_ADDONS.find((item) => item.id === 'qa-paint-cargo-box');
  let hasCargoPaintId = row.addons.some((item) => item.id === cargoPaintPreset.id);
  const splitAddons = row.addons.flatMap((item) => {
    if (item.name?.trim() === cargoPaintPreset.name && item.id !== cargoPaintPreset.id) {
      if (hasCargoPaintId) return [];
      hasCargoPaintId = true;
      return [{ ...item, ...cargoPaintPreset, cat: row.addonCategoryAliases?.[cargoPaintPreset.cat] || cargoPaintPreset.cat }];
    }
    const replacementIds = LEGACY_TAILGATE_SIZE_SPLITS[item.id];
    if (!replacementIds) return [item];
    return replacementIds.map((id) => {
      const replacement = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === id);
      return {
        ...item,
        ...replacement,
        price: Number.isFinite(Number(item.price)) ? Number(item.price) : replacement.price,
        tailgateAccessoriesIncluded: Number.isFinite(Number(item.price)) ? !!item.tailgateAccessoriesIncluded : replacement.tailgateAccessoriesIncluded,
        pendingPrice: item.pendingPrice ?? replacement.pendingPrice,
      };
    });
  });
  const migratedAddons = splitAddons.map((item) => {
    const isPreviousDefault = item.id === 'qa-truck-air-deflector'
      && item.pendingPrice === true
      && (Number(item.price) || 0) === 0;
    let migrated = isPreviousDefault ? { ...item, ...airDeflector } : item;
    // 貨斗橡膠底板（依車型）：上一版還是「待報價」的，換成有售價（成本＋利潤 3,000）的新預設；使用者改過價格的不動
    // 大單廂三面帆布：上一版還是待報價的，換成與單廂同價的新預設（單廂與大單廂價格一樣，使用者 2026-11-20）；改過價格的不動
    if (/^qa-canvas-large-(?:standard|lowered|raised)$/.test(migrated.id) && migrated.pendingPrice === true && (Number(migrated.price) || 0) === 0) {
      const canvasDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === migrated.id);
      if (canvasDefault) migrated = { ...migrated, price: canvasDefault.price, pendingPrice: canvasDefault.pendingPrice, desc: canvasDefault.desc };
    }
    // 方向盤套改 600（使用者 2026-11-20，以配件海報為準）：還是舊預設價 499 的換成 600，自己改過價格的不動
    if (migrated.id === 'qa-steering-leather-cover' && Number(migrated.price) === 499) migrated = { ...migrated, price: 600 };
    // 2027 清單（使用者 2026-12-08 決定照改）：單廂室內燈 500→600、DR 幻彩補保固 6 個月；自己改過的不動
    if (migrated.id === 'qa-interior-led-single' && Number(migrated.price) === 500) migrated = { ...migrated, price: 600 };
    if (migrated.id === 'qa-rear-dr-rgb' && migrated.warrantyMonths == null) migrated = { ...migrated, warrantyMonths: 6 };
    if (migrated.id === 'qa-single-cab-package' && typeof migrated.desc === 'string') migrated = { ...migrated, desc: migrated.desc.replace('原配件價值 243,680 元', '原配件價值 243,780 元') };
    // 「雙廂高階套裝」改名「雙廂旗艦套裝」（使用者 2026-12-08，照海報；中間短暫叫過「雙廂旗艦套餐」）：還是舊名的自動換
    if (migrated.id === 'qa-double-cab-package' && /^(雙廂高階套裝|雙廂旗艦套餐)/.test(migrated.name || '')) migrated = { ...migrated, name: migrated.name.replace(/^(雙廂高階套裝|雙廂旗艦套餐)/, '雙廂旗艦套裝') };
    // 「入門版／進階版／高階版」改名「入門套餐／進階套餐／高階套餐」（使用者 2026-12-08）：還是舊名的自動換
    if (/^qa-tier-/.test(migrated.id)) {
      const tierDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === migrated.id);
      if (tierDefault && /^(入門版|進階版|高階版)（/.test(migrated.name || '')) migrated = { ...migrated, name: tierDefault.name };
      if (tierDefault && /入門版|進階版|高階版/.test(migrated.desc || '')) migrated = { ...migrated, desc: tierDefault.desc };
    }
    // 45W 車用快充頭（使用者 2026-12-08）：舊預設名稱／價格 1,580 換成新的；自己改過的不動
    if (migrated.id === 'qa-dual-fast-charger') {
      const chargerDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === 'qa-dual-fast-charger');
      if (chargerDefault) {
        if (Number(migrated.price) === 1580) migrated = { ...migrated, price: chargerDefault.price };
        if (migrated.name === '雙孔車用快充頭') migrated = { ...migrated, name: chargerDefault.name };
        if (migrated.desc === '12V–24V；Type-C 45W＋USB 18W') migrated = { ...migrated, desc: chargerDefault.desc };
        if (migrated.warrantyMonths == null) migrated = { ...migrated, warrantyMonths: chargerDefault.warrantyMonths };
      }
    }
    // 升降帆布（炬方特殊規格）：上一版還是待報價的，換成有售價（成本 120,000＋利潤 10,000）的新預設；使用者自己填過價格的不動
    if (migrated.id === 'qa-lift-canvas' && migrated.pendingPrice === true && (Number(migrated.price) || 0) === 0) {
      const liftDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === 'qa-lift-canvas');
      if (liftDefault) migrated = { ...migrated, price: liftDefault.price, pendingPrice: false, desc: liftDefault.desc, choiceLabel: liftDefault.choiceLabel, choices: [...liftDefault.choices] };
    }
    // 三面帆布利潤抓 5,000（使用者 2026-11-20）：還是上一版預設價（成本＋3,000）的換成新預設；使用者自己改過的價格不動
    if (CANVAS_PREVIOUS_PRICES[migrated.id] != null && Number(migrated.price) === CANVAS_PREVIOUS_PRICES[migrated.id]) {
      const canvasDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === migrated.id);
      if (canvasDefault) migrated = { ...migrated, price: canvasDefault.price };
    }
    if (/^qa-floor-rubber-(?:full|only)-[sld]$/.test(migrated.id)) {
      const floorDefault = REQUIRED_QUOTE_ADDONS.find((candidate) => candidate.id === migrated.id);
      if (floorDefault) {
        // 還是待報價的 → 換成有售價的新預設；名稱還是上一版預設（貨斗橡膠底板－全封／只鋪）→ 改成「貨斗橡膠墊－全封／只鋪底面（車型）」；使用者自己改過的不動
        // 價格：待報價、或還是上一版預設（成本＋3,000）的，換成現在的預設（成本＋2,000）；使用者自己改過的價格不動
        const previousPrice = RUBBER_PREVIOUS_PRICES[migrated.id];
        if ((migrated.pendingPrice === true && (Number(migrated.price) || 0) === 0) || Number(migrated.price) === previousPrice) {
          migrated = { ...migrated, price: floorDefault.price, pendingPrice: floorDefault.pendingPrice };
        }
        if (/^貨斗橡膠底板－(?:全封|只鋪)/.test(String(migrated.name))) migrated = { ...migrated, name: floorDefault.name, desc: floorDefault.desc };
        // 說明還是上一版預設（寫了「特殊要求」）的 → 換成現在的說明（全封只是和只鋪底面並列的兩種做法，不是特殊要求）
        if (String(migrated.desc || '').includes('特殊要求：')) migrated = { ...migrated, desc: floorDefault.desc };
      }
    }
    if (migrated.id === 'qa-floor-galvanized'
      && migrated.name === '錏花板（鍍鋅鋼板） 台語：灰板') {
      migrated = { ...migrated, ...galvanizedFloor };
    }
    if (migrated.id === 'qa-android-surround'
      && migrated.desc === '中央置物盒另加 500 元；12 個月保固') {
      migrated = { ...migrated, desc: androidSurround.desc };
    }
    if (migrated.id === 'qa-pkg2' && migrated.name === OLD_SAFETY_PACKAGE_NAME) {
      migrated = { ...migrated, name: NEW_SAFETY_PACKAGE_NAME };
    }
    if (migrated.id === 'qa-pkg2' && [PREVIOUS_SAFETY_PACKAGE_DESC, PREVIOUS_SAFETY_PACKAGE_DESC_V2].includes(migrated.desc)) {
      migrated = { ...migrated, desc: SAFETY_PACKAGE_DESC };
    }
    if (migrated.id === 'qa-leaf' && migrated.name === '鋼板避震彈簧') {
      migrated = { ...migrated, name: '強化支撐彈簧' };
    }
    const tailgateDefault = REQUIRED_QUOTE_ADDONS.find((addon) => addon.id === migrated.id);
    const previousTailgateCategory = (row.addonCategoryAliases || {})['升降尾門'] || '升降尾門';
    if (tailgateDefault?.cat === '滑特(升降尾門)'
      && migrated.cat === '升降尾門'
      && migrated.name === `滑特${tailgateDefault.name}`) {
      migrated = { ...migrated, cat: tailgateDefault.cat, name: tailgateDefault.name };
    }
    if (tailgateDefault && /^qa-tailgate-(?:25|30|35|40|45|50|55)$/.test(migrated.id)
      && migrated.desc === '單缸油壓基本配置；實際配置仍依車型、載重與施工內容確認') {
      migrated = { ...migrated, desc: tailgateDefault.desc };
    }
    if (tailgateDefault && migrated.id.startsWith('qa-tailgate-double-fold-')
      && ['升降尾門', previousTailgateCategory, SWIFT_TAILGATE_CATEGORY].includes(migrated.cat)) {
      migrated = { ...migrated, cat: tailgateDefault.cat, group: tailgateDefault.group };
    }
    if (tailgateDefault && migrated.id.startsWith('qa-tailgate-double-fold-')
      && migrated.pendingPrice === true && (Number(migrated.price) || 0) === 0
      && migrated.desc === '實際尺寸、施工規格與價格待廠商確認') {
      migrated = {
        ...migrated,
        price: tailgateDefault.price,
        tailgateAccessoriesIncluded: tailgateDefault.tailgateAccessoriesIncluded,
        pendingPrice: tailgateDefault.pendingPrice,
        desc: tailgateDefault.desc,
      };
    }
    if (tailgateDefault && ['qa-tailgate-double-cylinder', 'qa-tailgate-four-cylinder'].includes(migrated.id)
      && ['升降尾門', previousTailgateCategory, '客製車體'].includes(migrated.cat)) {
      migrated = {
        ...migrated,
        cat: tailgateDefault.cat,
        name: tailgateDefault.name,
        desc: tailgateDefault.desc,
      };
    }
    if (tailgateDefault?.cat?.startsWith('隔熱紙（')
      && ['隔熱紙', (row.addonCategoryAliases || {}).隔熱紙].filter(Boolean).includes(migrated.cat)) {
      migrated = { ...migrated, cat: tailgateDefault.cat };
    }
    const previousDefault = V16_PREVIOUS_ADDON_DEFAULTS[migrated.id];
    const latestDefault = DEFAULT_QUOTE_PRESETS.addons.find((addon) => addon.id === migrated.id);
    if (latestDefault && [].concat(V26_PREVIOUS_ADDON_DESCRIPTIONS[migrated.id] ?? []).includes(migrated.desc || '')) {
      migrated = { ...migrated, desc: latestDefault.desc };
    }
    if (previousDefault && latestDefault
      && Number(migrated.price) === previousDefault[0]
      && migrated.name === previousDefault[1]) {
      migrated = { ...migrated, ...latestDefault, cat: migrated.cat };
    }
    // 套餐內含關係是防止重複計價的系統規則，不屬於可客製名稱／售價。
    if (Array.isArray(latestDefault?.includes)) {
      migrated = { ...migrated, includes: [...latestDefault.includes] };
    }
    // 「不可同時選」的重疊規則同樣是系統規則。
    if (Array.isArray(latestDefault?.locks)) {
      migrated = { ...migrated, locks: [...latestDefault.locks] };
    }
    if (latestDefault?.allowQuantity) migrated = { ...migrated, allowQuantity: true };
    // 版本附送的贈品也是系統資料（設定畫面不能改）
    if (Array.isArray(latestDefault?.gifts)) migrated = { ...migrated, gifts: [...latestDefault.gifts] };
    if (Array.isArray(latestDefault?.lineContents)) migrated = { ...migrated, lineContents: [...latestDefault.lineContents] };
    // 海報市場價已刪除（使用者 2026-12-08）：舊選單存的一律拿掉
    if (migrated.marketPrice) { const { marketPrice: _drop, ...rest } = migrated; migrated = rest; }
    // 可加購的上層套裝（parentIds）同為系統規則。
    if (Array.isArray(latestDefault?.parentIds)) {
      migrated = { ...migrated, parentIds: [...latestDefault.parentIds] };
    }
    // 保固與可選規格為系統結構資料；同名同價時可安全補上，不覆蓋使用者自訂名稱與價格。
    if (latestDefault && migrated.name === latestDefault.name && Number(migrated.price) === Number(latestDefault.price)) {
      if (latestDefault.warrantyMonths != null) migrated = { ...migrated, warrantyMonths: latestDefault.warrantyMonths };
      if (Array.isArray(latestDefault.choices)) migrated = {
        ...migrated,
        choiceLabel: latestDefault.choiceLabel || '規格',
        choices: [...latestDefault.choices],
        ...(Array.isArray(latestDefault.choiceGroups) ? { choiceGroups: latestDefault.choiceGroups.map((g) => ({ label: g.label, choices: [...g.choices] })) } : {}),
      };
    }
    return normalizeCurrentAddon(migrated);
  });
  const activeMigratedAddons = migratedAddons.filter(Boolean);
  const addonIds = new Set(activeMigratedAddons.map((item) => item.id));
  const addonNames = new Set(activeMigratedAddons.map((item) => item.name));
  const categoryAliases = { ...(row.addonCategoryAliases || {}) };
  // 舊選單的「客製帆布」分類改名「帆布」（使用者沒自己改過名才動；舊名記進 aliases 讓之後的預設品項對得上）
  const hasLegacyCanvas = (Array.isArray(row.addonCategories) && row.addonCategories.includes(LEGACY_CANVAS_CATEGORY))
    || activeMigratedAddons.some((item) => item.cat === LEGACY_CANVAS_CATEGORY);
  if (hasLegacyCanvas && !(LEGACY_CANVAS_CATEGORY in categoryAliases)) {
    categoryAliases[LEGACY_CANVAS_CATEGORY] = '帆布';
  }
  for (let i = 0; i < activeMigratedAddons.length; i += 1) {
    if (activeMigratedAddons[i].cat === LEGACY_CANVAS_CATEGORY && categoryAliases[LEGACY_CANVAS_CATEGORY] === '帆布') {
      activeMigratedAddons[i] = { ...activeMigratedAddons[i], cat: '帆布' };
    }
  }
  const newAddons = REQUIRED_QUOTE_ADDONS.filter((item) => !addonIds.has(item.id) && !addonNames.has(item.name))
    .map((item) => ({ ...item, cat: categoryAliases[item.cat] || item.cat }));
  const addons = [...activeMigratedAddons, ...newAddons]
    .map(normalizeCurrentAddon)
    .filter(Boolean);
  const previousTailgateCategory = categoryAliases['升降尾門'] || '升降尾門';
  const previousFilmCategory = categoryAliases.隔熱紙 || '隔熱紙';
  const originalCategories = [...new Set([...(Array.isArray(row.addonCategories) ? row.addonCategories : QUOTE_ADDON_CATS)]
    .map((category) => (category === LEGACY_CANVAS_CATEGORY && categoryAliases[LEGACY_CANVAS_CATEGORY] === '帆布' ? '帆布' : category)))];
  const storedCategories = originalCategories
    .filter((category) => !['升降尾門', previousTailgateCategory, '隔熱紙', previousFilmCategory].includes(category));
  const swiftCategory = categoryAliases['滑特(升降尾門)'] || '滑特(升降尾門)';
  if (!storedCategories.includes(swiftCategory)) {
    const floorIndex = storedCategories.indexOf(categoryAliases['貨斗底板'] || '貨斗底板');
    storedCategories.splice(floorIndex < 0 ? storedCategories.length : floorIndex + 1, 0, swiftCategory);
  }
  const doubleFoldCategory = categoryAliases[DOUBLE_FOLD_TAILGATE_CATEGORY] || DOUBLE_FOLD_TAILGATE_CATEGORY;
  if (!storedCategories.includes(doubleFoldCategory)) {
    storedCategories.splice(storedCategories.indexOf(swiftCategory) + 1, 0, doubleFoldCategory);
  }
  const tailgateCylinderCategory = categoryAliases[TAILGATE_CYLINDER_CATEGORY] || TAILGATE_CYLINDER_CATEGORY;
  if (!storedCategories.includes(tailgateCylinderCategory)) {
    storedCategories.splice(storedCategories.indexOf(doubleFoldCategory) + 1, 0, tailgateCylinderCategory);
  }
  const tailgateAccessoryCategory = categoryAliases[TAILGATE_ACCESSORY_CATEGORY] || TAILGATE_ACCESSORY_CATEGORY;
  // 舊尾門配件選單取消；若使用者另有自行新增的品項，不刪除該分類。
  if (!addons.some((addon) => addon.cat === tailgateAccessoryCategory)) {
    const index = storedCategories.indexOf(tailgateAccessoryCategory);
    if (index >= 0) storedCategories.splice(index, 1);
  }
  const missingFilmCategories = WINDOW_FILM_CATEGORIES.filter((category) => !storedCategories.includes(category));
  if (missingFilmCategories.length > 0) {
    const insertAt = storedCategories.indexOf('底盤強化');
    storedCategories.splice(insertAt < 0 ? storedCategories.length : insertAt, 0, ...missingFilmCategories);
  }
  // 車體打造分類：缺哪個就補在「前一個分類」後面（升降帆布排在帆布之後）
  BODY_BUILD_CATEGORIES.forEach((category, index) => {
    if (storedCategories.includes(category)) return;
    const previous = index > 0 ? BODY_BUILD_CATEGORIES[index - 1] : (categoryAliases['客製車體'] || '客製車體');
    const at = storedCategories.indexOf(previous);
    storedCategories.splice(at < 0 ? storedCategories.length : at + 1, 0, category);
  });
  const addonCategories = [...new Set([...storedCategories, ...addons.map((item) => item.cat || '其他')])];
  return {
    ...row,
    _catalog: QUOTE_CATALOG_VERSION,
    // 車價只有 VehicleVariant 一份來源；升級時不保留舊版或手動殘留的舊車價。
    models: quoteVehicleModels(),
    addons,
    addonCategories,
    addonCategoryAliases: { ...categoryAliases, 升降尾門: TAILGATE_CYLINDER_CATEGORY },
  };
}

/** 產業標籤建議（決定推什麼車斗） */
export const INDUSTRY_SUGGESTIONS = [
  '水電', '市場攤商', '物流貨運', '營造工程', '資源回收', '餐飲', '農牧', '園藝造景',
];

/** 本息平均攤還月付金；annualRate 為年利率 %（0 = 無息分期） */
export function calcMonthlyPayment(principal, annualRate, months) {
  const p = Number(principal) || 0;
  const n = Math.round(Number(months)) || 0;
  if (p <= 0 || n <= 0) return 0;
  const r = (Number(annualRate) || 0) / 100 / 12;
  if (r <= 0) return Math.round(p / n);
  const f = Math.pow(1 + r, n);
  return Math.round((p * r * f) / (f - 1));
}

/** 業績表金額加總 */
export function sumDeals(deals, dealFields) {
  const rows = visibleDeals(deals);
  const totals = { count: rows.length, amount: 0, fields: {} };
  for (const f of dealFields) totals.fields[f.id] = 0;
  for (const d of rows) {
    totals.amount += Number(d.amount) || 0;
    for (const f of dealFields) totals.fields[f.id] += Number(d.fields?.[f.id]) || 0;
  }
  return totals;
}

export function formatMoney(n) {
  return (Number(n) || 0).toLocaleString('zh-TW');
}

/** 將整數金額轉成報價單用的繁體中文大寫金額。 */
export function formatChineseTwd(value) {
  const numericValue = Number(value);
  const negative = Number.isFinite(numericValue) && numericValue < 0;
  let amount = Math.round(Math.abs(Number.isFinite(numericValue) ? numericValue : 0));
  if (amount === 0) return '新臺幣零元整';

  const digits = ['零', '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖'];
  const smallUnits = ['', '拾', '佰', '仟'];
  const largeUnits = ['', '萬', '億', '兆', '京'];
  const groups = [];

  while (amount > 0) {
    groups.push(amount % 10000);
    amount = Math.floor(amount / 10000);
  }

  const formatGroup = (group) => {
    let result = '';
    let needsZero = false;
    for (let position = 3; position >= 0; position -= 1) {
      const digit = Math.floor(group / (10 ** position)) % 10;
      if (digit === 0) {
        if (result) needsZero = true;
        continue;
      }
      if (needsZero) result += digits[0];
      result += `${digits[digit]}${smallUnits[position]}`;
      needsZero = false;
    }
    return result;
  };

  let result = '';
  let skippedEmptyGroup = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) {
      if (result) skippedEmptyGroup = true;
      continue;
    }
    if (result && (skippedEmptyGroup || group < 1000)) result += digits[0];
    result += `${formatGroup(group)}${largeUnits[index] || ''}`;
    skippedEmptyGroup = false;
  }

  return `新臺幣${negative ? '負' : ''}${result}元整`;
}

/** 簽約～交車常見待辦範本預設值（可在設定編輯，存於 settings.todoTemplate） */
export const DEFAULT_TODO_TEMPLATE = [
  '保險規劃確認',
  '貸款對保 / 補件',
  '監理站驗車領牌',
  '配件安裝確認',
  '交車前整備清潔',
];
