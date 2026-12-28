// 車型／車色標籤、第幾台（使用者 2026-12-07：車型跟顏色要標籤化一目了然；同一人買第二台、第三台要分開算）
import { findDealForCase } from './cases.js';

/** 從車型文字拆出標籤：車廂、變速、驅動（不寫幾人座，車廂已看得出來，使用者 2026-12-07）。例：「雙廂6人座 5速手自排」→ ['雙廂','手自排'] */
export function modelTags(text = '') {
  const s = String(text || '');
  const tags = [];
  const cab = s.match(/大單廂|雙廂|單廂/);
  if (cab) tags.push(cab[0]);
  const trans = s.match(/手自排|自排|手排/);
  if (trans) tags.push(trans[0]);
  const drive = s.match(/4WD|四驅|2WD|兩驅/i);
  if (drive) tags.push(drive[0].toUpperCase());
  return tags;
}

/** 這個案件的車型文字：成交那張報價 → 案件最新的報價 → 案件名稱。 */
export function caseModelText(caseItem, { deals = [], quotes = [] } = {}) {
  if (!caseItem) return '';
  const deal = findDealForCase(deals, caseItem);
  const wonQuote = deal && (deal.quoteSnapshot || quotes.find((q) => q.id === deal.quoteId));
  if (wonQuote?.model) return wonQuote.model;
  if (deal?.model) return deal.model;
  const ids = new Set(caseItem.quoteIds || []);
  const latest = quotes.filter((q) => !q.archivedAt && q.model && (q.caseId === caseItem.id || ids.has(q.id)))
    .sort((a, b) => String(b.updatedAt || b.date || '').localeCompare(String(a.updatedAt || a.date || '')))[0];
  return latest?.model || caseItem.title || '';
}

/** 車色：案件上自己填的 → 卡旺選配表的「車色」。沒有就空白（不猜）。 */
export function caseColor(caseItem) {
  return String(caseItem?.carColor || caseItem?.optionSheet?.color || '').trim();
}

const SWATCH = [
  [/珍珠白|白/, '#f4f4f2'], [/黑/, '#1f1f1f'], [/銀/, '#c0c4c8'], [/灰|鐵/, '#7d8288'],
  [/紅/, '#b3262e'], [/藍/, '#2f5aa8'], [/綠/, '#3c7a4a'], [/黃|金/, '#d4a72c'], [/橘/, '#e07a2c'], [/棕|咖啡/, '#7a5233'],
];
/** 顏色名稱對應的色點（對不到回傳空字串，畫面就不畫色點）。 */
export function colorSwatch(name = '') {
  const hit = SWATCH.find(([re]) => re.test(String(name)));
  return hit ? hit[1] : '';
}

/**
 * 每位客戶的購車案件依成交日排序，算出第幾台：Map(caseId → { nth, total })。
 * 只算「買車」且已成交（有成交紀錄）的案件；改裝與還沒成交的不算。
 */
export function purchaseOrdinals(cases = [], deals = []) {
  const byClient = new Map();
  for (const item of cases) {
    if (!item || item.deletedAt || item.type === 'modification' || !item.clientId) continue;
    const deal = findDealForCase(deals, item);
    if (!deal) continue;
    const list = byClient.get(item.clientId) || [];
    list.push({ id: item.id, at: String(deal.date || deal.createdAt || item.createdAt || '') });
    byClient.set(item.clientId, list);
  }
  const out = new Map();
  for (const list of byClient.values()) {
    list.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    list.forEach((row, i) => out.set(row.id, { nth: i + 1, total: list.length }));
  }
  return out;
}

/**
 * 星星（使用者 2026-12-09）：客戶「已交車」的買車案件幾台就幾顆星；改裝、還沒交車、回收筒的不算。
 * 回傳 Map(clientId → 台數)。
 */
export function deliveredCarCounts(cases = []) {
  const out = new Map();
  for (const item of cases) {
    if (!item || item.deletedAt || item.type === 'modification' || !item.clientId || item.status !== 'completed') continue;
    out.set(item.clientId, (out.get(item.clientId) || 0) + 1);
  }
  return out;
}
/** 星星文字：5 台以內照顆數畫，超過寫「⭐×N」避免擠掉名字。 */
export function starText(count = 0) {
  const n = Number(count) || 0;
  if (n <= 0) return '';
  return n <= 5 ? '⭐'.repeat(n) : `⭐×${n}`;
}

/** 原廠車色只有白色、藍色兩種（使用者 2026-12-07）。 */
export const BASE_COLORS = ['白色', '藍色'];

/** 烤漆改色：{ on, color }。沒設定回傳 { on:false, color:'' }。 */
export function caseRepaint(caseItem) {
  const r = caseItem?.repaint;
  if (!r || !r.on) return { on: false, color: '' };
  return { on: true, color: String(r.color || '').trim() };
}

/** 標籤上的烤漆文字：「烤漆改色：消光黑」／沒寫顏色就「烤漆改色」。 */
export function repaintLabel(caseItem) {
  const r = caseRepaint(caseItem);
  if (!r.on) return '';
  return r.color ? `烤漆改色：${r.color}` : '烤漆改色';
}

const isBodyPaint = (item = {}) => {
  const name = String(item.name || '');
  const id = String(item.catalogId || '');
  if (item.cat === '烤漆周邊' || /^qa-paint-(logo|wheel-cap|cargo-box)$/.test(id) || /Logo|標誌|輪胎蓋|車廂烤漆/i.test(name)) return false;
  return item.cat === '車身改色' || /^qa-paint/.test(id) || /烤漆|改色|珍珠漆/.test(name);
};

/**
 * 報價裡有沒有車身烤漆改色（成交那張優先，否則最新一張）。
 * 回傳 { found, color }，color 取該項的規格或備註（沒有就空白，不猜）。
 */
export function quoteRepaintHint(caseItem, { deals = [], quotes = [] } = {}) {
  if (!caseItem) return { found: false, color: '' };
  const deal = findDealForCase(deals, caseItem);
  let quote = deal && (deal.quoteSnapshot || quotes.find((q) => q.id === deal.quoteId));
  if (!quote) {
    const ids = new Set(caseItem.quoteIds || []);
    quote = quotes.filter((q) => !q.archivedAt && (q.caseId === caseItem.id || ids.has(q.id)))
      .sort((a, b) => String(b.updatedAt || b.date || '').localeCompare(String(a.updatedAt || a.date || '')))[0];
  }
  const hits = (quote?.items || []).filter(isBodyPaint);
  if (!hits.length) return { found: false, color: '' };
  const color = hits.map((it) => String(it.optionValue || it.note || '').trim()).find(Boolean) || '';
  return { found: true, color };
}
