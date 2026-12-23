import dayjs from 'dayjs';
import { SALES_ONLY_SOURCES, findDealForCase, getCasePipelineStageId, isAwaitingCar, isOpenCase, carMonthLabel } from './cases.js';
import { missingStockItems, stockAlert } from './stock.js';
import { getCurrentWorkflowStep, normalizeDeliveryWorkflow } from './delivery.js';

/**
 * 「交車」頁：已訂車、還沒交車的案件一台一列（使用者 2026-12-23）。
 * 只整理既有資料、不另外存東西：車到了沒／還差幾樣配件／下一步／哪天交車。
 * 下一步跟「今天」讀同一份工作佇列（queue＝buildWorkQueue 的結果），兩邊不會講不一樣的話。
 */
export function deliveryBoard({ cases = [], deals = [], quotes = [], queue = [], today = null } = {}) {
  const todayString = today || dayjs().format('YYYY-MM-DD');
  const work = new Map();
  queue.forEach((row) => {
    if (!row.caseId || SALES_ONLY_SOURCES.includes(row.sourceType)) return;
    work.set(row.caseId, [...(work.get(row.caseId) || []), row]);
  });
  const rows = cases
    .filter((item) => !item.deletedAt && isOpenCase(item) && ['won', 'delivery'].includes(getCasePipelineStageId(item, { deals, quotes })))
    .map((item) => {
      const deal = findDealForCase(deals, item);
      const awaiting = isAwaitingCar(item);
      const missing = deal ? missingStockItems(deal) : [];
      const workflow = normalizeDeliveryWorkflow(deal || {});
      const finalStep = workflow.find((step) => step.id === 'delivery' && !['done', 'na'].includes(step.status));
      // 交車日：自己填的優先，其次是施工進度「交車」那步填的日期；都沒有就是還沒排，不猜。
      const deliveryDate = item.desiredDeliveryDate || (awaiting ? '' : finalStep?.plannedDate) || ''; // 車還沒到，流程上的日期不算數
      const days = deliveryDate ? dayjs(deliveryDate).startOf('day').diff(dayjs(todayString).startOf('day'), 'day') : null;
      return {
        id: item.id, item, deal, awaiting, deliveryDate, days,
        carText: carStatusText(item, todayString),
        missing: missing.length, missingNames: missing.map((row) => row.name),
        urgent: Boolean(item.urgent) || Boolean(deal && stockAlert(deal, item, new Date(`${todayString}T00:00:00`)).deliveryRisk),
        next: nextStep({ deal, awaiting, workflow, rows: work.get(item.id) || [] }),
      };
    });
  // 交車日近的在前；沒排日期的在後；車還沒到的最後（依預計到貨月份）
  return rows.sort((a, b) => (a.days == null) - (b.days == null) || (a.days ?? 0) - (b.days ?? 0)
    || Number(a.awaiting) - Number(b.awaiting) || Number(b.urgent) - Number(a.urgent)
    || String(a.item.expectedCarMonth || '9999').localeCompare(String(b.item.expectedCarMonth || '9999'))
    || String(a.item.clientName || '').localeCompare(String(b.item.clientName || ''), 'zh-Hant'));
}

/** 車到了沒。沒標過就說沒標，改裝案件沒有「等車」這回事。 */
export function carStatusText(item, todayString = null) {
  if (item?.type === 'modification') return '';
  if (isAwaitingCar(item)) {
    const label = carMonthLabel(item.expectedCarMonth, todayString);
    return label ? `等車中・預計 ${label}` : '等車中';
  }
  if (item?.carArrivedAt) return `車到了 ${dayjs(item.carArrivedAt).format('M/D')}`;
  return '還沒標車況';
}

function nextStep({ deal, awaiting, workflow, rows }) {
  if (!deal?.quoteId) return { text: '先指定是哪張報價成交', due: '', tone: 'warn' };
  // 「交車將近尚缺配件」已經有急字和還差幾樣，不重複寫；車還沒到、也還沒到該問的日期，就只寫等車到
  const useful = rows.filter((row) => !String(row.id).startsWith('stock-risk:') && !(row.sourceType === 'car-arrival' && row.group === 'next'));
  const actionable = useful.find((row) => row.state !== 'waiting');
  if (actionable) return { text: actionable.title, due: actionable.due || '', tone: actionable.group === 'overdue' ? 'danger' : '' };
  if (awaiting) return { text: '等車到', due: '', tone: '' };
  const blocked = useful.find((row) => row.sourceType === 'delivery');
  if (blocked) return { text: `${blocked.title}（${blocked.waitingOn || '等待中'}）`, due: blocked.due || '', tone: 'warn' };
  if (!workflow.length) return { text: '還沒建立施工進度', due: '', tone: 'warn' };
  const current = getCurrentWorkflowStep(workflow);
  return { text: current?.label || '施工都完成了', due: current?.plannedDate || '', tone: '' };
}
