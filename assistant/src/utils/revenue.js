import { visibleDeals } from './dealVisibility.js';

// 營業額（使用者 2026-12-18：單純看業務系統的營業額，扣掉車價與特仕版剩多少）
// 成交總額＝成交金額（已扣優惠，贈品不收錢不算）；車價＝報價裡的車輛品項；特仕版＝單買的特仕版套件 qa-pkg1。
// 配件與其他＝成交總額－車價－特仕版（優惠一併算在這裡扣）。
const PKG1 = 'qa-pkg1';

export function dealRevenue(deal = {}) {
  const items = Array.isArray(deal.quoteSnapshot?.items) ? deal.quoteSnapshot.items : [];
  const paid = items.filter((item) => !item.gift);
  const sum = (list) => list.reduce((total, item) => total + (Number(item.price) || 0), 0);
  const total = Number(deal.amount) || 0;
  const vehicle = sum(paid.filter((item) => item.kind === 'vehicle'));
  const pkg1 = sum(paid.filter((item) => item.catalogId === PKG1 || item.addonId === PKG1));
  return { total, vehicle, pkg1, others: total - vehicle - pkg1, hasQuote: items.length > 0 };
}

export function revenueSummary(deals = []) {
  const rows = visibleDeals(deals).map((deal) => ({ deal, ...dealRevenue(deal) }));
  const add = (key) => rows.reduce((total, row) => total + row[key], 0);
  return { rows, count: rows.length, total: add('total'), vehicle: add('vehicle'), pkg1: add('pkg1'), others: add('others'), missingQuote: rows.filter((row) => !row.hasQuote).length };
}
