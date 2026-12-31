// 退訂的成交仍留在 IndexedDB / 雲端備份；所有畫面與業績一律排除。
// 初次啟動、雲端同步／匯入備份重載、即時更新必須使用同一個判斷。
export function isVisibleDeal(deal) {
  return Boolean(deal && !deal.cancelledAt);
}

export function visibleDeals(deals = []) {
  return deals.filter(isVisibleDeal);
}

/** 只整理載入後的記憶體狀態，不修改原始資料或刪除退訂歷史。 */
export function loadedDealState(payload = {}) {
  return { ...payload, ...(Array.isArray(payload.deals) ? { deals: visibleDeals(payload.deals) } : {}) };
}
