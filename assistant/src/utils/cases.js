import dayjs from 'dayjs';
import { isVisibleDeal } from './dealVisibility.js';
import { getStageTiming, getWaitingOn, normalizeDeliveryWorkflow } from './delivery.js';
import { stockAlert, isFinishedStock } from './stock.js';

/** 沒排追蹤日、又這麼多天沒動靜的案件，視為「太久沒追」。 */
export const STALE_CASE_DAYS = 14;

// ── 等車中（2026-11-20）：成交了但車還沒到、到貨日不確定 ──────────────────────────────
// case.awaitingCar＝車還沒到；case.expectedCarMonth＝預計到貨月份 'YYYY-MM'（不用確切日期）；
// case.carCheckDate＝「還沒到，之後再問我」的下次提醒日；case.carArrivedAt＝車到了的日期（按「車到了」才寫）。
export function isAwaitingCar(item) {
  return Boolean(item?.awaitingCar) && !item?.carArrivedAt;
}

/** '2026-12' → '12 月'；跨年（不是今年）時加年份。 */
export function carMonthLabel(month, todayString = null) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!m) return '';
  const thisYear = dayjs(todayString || undefined).year();
  return `${Number(m[1]) === thisYear ? '' : `${m[1]} 年 `}${Number(m[2])} 月`;
}

/** 開始等車／改預計月份（不會動到其他欄位）。 */
export function startAwaitingCar(item, month = '') {
  return { ...item, awaitingCar: true, expectedCarMonth: month || item?.expectedCarMonth || '', carArrivedAt: '', carCheckDate: '' };
}

/** 車到了：記錄到貨日，之後施工步驟才開始排日期。 */
export function markCarArrived(item, date) {
  return { ...item, awaitingCar: false, carArrivedAt: date || dayjs().format('YYYY-MM-DD'), carCheckDate: '' };
}

/** 取消等車狀態（不記到貨日）。 */
export function stopAwaitingCar(item) {
  return { ...item, awaitingCar: false, carArrivedAt: '', carCheckDate: '' };
}

export const CASE_TYPE_LABEL = { purchase: '買車', modification: '改裝' };
export const CASE_STATUS_LABEL = { active: '進行中', waiting: '等待中', completed: '已完成', closed: '已結案（不追蹤）' };
/** 結案不追蹤的原因（一鍵選）。結案＝status 'closed'：不再進今天、不算進行中，可隨時重新追蹤。 */
export const CASE_CLOSE_REASONS = ['沒興趣了', '買別家了', '聯絡不上', '暫時不買'];
// 記錄聯繫視窗的紅色「放棄名單」（使用者 2026-12-09）：一按就結案不追蹤，原因記「放棄名單」，可在案件頁「不追蹤」重新追蹤。
export const ABANDON_REASON = '放棄名單';
/** 還在進行中的案件（沒交車完成、也沒結案不追蹤）。 */
// 聯繫後常用的幾種結果：一按就記好並排下次追蹤日（今天頁與案件頁共用）
export const CONTACT_PRESETS = [
  // 使用者 2026-12-09：拿掉「沒接・明天再打」「已傳 LINE・2 天後看」；已聯絡改 2 天後再追
  { label: '已聯絡・2 天後再追', result: '已聯絡', days: 2 },
  { label: '再考慮・7 天後', result: '客戶說再考慮', days: 7 },
];
// 建案時沒填名稱的預設標題；之後存報價時會自動換成車型，方便在清單上分辨。
export const DEFAULT_CASE_TITLES = ['買車案件', '改裝案件', '購車案件'];
/** 案件名稱還是預設值（使用者沒自己取名）時，用報價的車型命名；自己取過名的一律不動。 */
export function autoCaseTitle(caseItem, quote) {
  const current = String(caseItem?.title || '').trim();
  const model = String(quote?.model || '').trim();
  if (!model || (current && !DEFAULT_CASE_TITLES.includes(current))) return caseItem?.title || '';
  return caseItem?.type === 'modification' ? `改裝・${model}` : model;
}
/** 退訂（使用者 2026-12-09）：案件結案原因、回收筒卡片標「↩ 退訂」。 */
export const CANCEL_REASON = '退訂';
export const CANCEL_REASONS = ['客人反悔', '貸款沒過', '買別家', '其他'];
export const isOpenCase = (item) => !['completed', 'closed'].includes(item?.status);
export const FIRST_CASE_NUMBER = 100;
export const CASE_PIPELINE_STAGES = [
  { id: 'new', label: '新開發（報價）' },
  { id: 'follow_up', label: '有意願在追蹤' },
  { id: 'won', label: '已訂車' },
  { id: 'delivery', label: '安排交車事項' },
  { id: 'completed', label: '已完工交車' },
];

/** 買車、改裝共用階段代號與成交紀錄，只有畫面上的文字因案件種類而異。 */
export function casePipelineStageLabel(stageId, type = 'purchase') {
  if (type === 'modification') {
    const label = { won: '已成交(改裝)', delivery: '安排施工', completed: '已完工' }[stageId];
    if (label) return label;
  }
  if (type === 'all') {
    const label = { won: '已成交', delivery: '安排施工／交車', completed: '已完成' }[stageId];
    if (label) return label;
  }
  return CASE_PIPELINE_STAGES.find((stage) => stage.id === stageId)?.label || '新開發';
}

export function getCasePipelineStageId(item, { deals = [], quotes = [] } = {}) {
  const normalizedExplicit = item?.pipelineStage === 'quoted' ? 'new' : item?.pipelineStage;
  const explicit = CASE_PIPELINE_STAGES.findIndex((stage) => stage.id === normalizedExplicit);
  let derived = item?.status === 'completed' ? 4 : 0;
  const linkedDeal = deals.find((row) => !row.cancelledAt && (row.id === item?.dealId || row.caseId === item?.id));
  // 有成交至少是「已成交」，但已標記完成的案件不能被降回「已成交」。
  if (linkedDeal) derived = Math.max(derived, 2);
  return CASE_PIPELINE_STAGES[Math.max(explicit, derived, 0)].id;
}

export function assignCaseNumbers(items = [], nextNumber = FIRST_CASE_NUMBER) {
  const ordered = [...items].sort((a, b) => String(a.createdAt || a.updatedAt || a.id || '').localeCompare(String(b.createdAt || b.updatedAt || b.id || '')));
  const used = new Set();
  let cursor = Math.max(FIRST_CASE_NUMBER, Number.isInteger(Number(nextNumber)) ? Number(nextNumber) : FIRST_CASE_NUMBER);
  const byId = new Map();
  const changedIds = [];

  for (const item of ordered) {
    const requested = Number(item.caseNumber);
    let caseNumber = Number.isInteger(requested) && requested >= FIRST_CASE_NUMBER && !used.has(requested) ? requested : null;
    if (caseNumber == null) {
      while (used.has(cursor)) cursor += 1;
      caseNumber = cursor;
      cursor += 1;
    }
    used.add(caseNumber);
    cursor = Math.max(cursor, caseNumber + 1);
    const next = caseNumber === item.caseNumber ? item : { ...item, caseNumber };
    if (next !== item) changedIds.push(item.id);
    byId.set(item.id, next);
  }

  return {
    cases: items.map((item) => byId.get(item.id) || item),
    nextNumber: cursor,
    changedIds,
  };
}

export function getCaseStatusLabel(item) {
  return String(item?.stageLabel || '').trim() || CASE_STATUS_LABEL[item?.status] || '進行中';
}

export function getCasePipelineStage(item, { deals = [], quotes = [] } = {}) {
  const id = getCasePipelineStageId(item, { deals, quotes });
  return casePipelineStageLabel(id, item?.type);
}

/**
 * 案件階段最後異動時間。
 * 新資料使用 pipelineStageUpdatedAt；舊資料則從實際促成階段變化的報價／成交時間補足，
 * 最後才退回案件本身的更新或建立時間，避免改備註也被誤認成狀態更新。
 */
export function getCasePipelineUpdatedAt(item, { deals = [], quotes = [] } = {}) {
  if (!item) return '';
  const stageId = getCasePipelineStageId(item, { deals, quotes });
  const stageIndex = CASE_PIPELINE_STAGES.findIndex((stage) => stage.id === stageId);
  const explicitStage = item.pipelineStage === 'quoted' ? 'new' : item.pipelineStage;
  if (explicitStage === stageId && item.pipelineStageUpdatedAt && dayjs(item.pipelineStageUpdatedAt).isValid()) {
    return item.pipelineStageUpdatedAt;
  }
  const candidates = [item.pipelineStageUpdatedAt].filter(Boolean);

  if (stageId === 'new') {
    const quoteIds = new Set(item.quoteIds || []);
    quotes
      .filter((row) => row.caseId === item.id || quoteIds.has(row.id))
      .forEach((row) => candidates.push(row.createdAt || row.date || row.updatedAt));
  }
  if (stageIndex >= 2) {
    deals
      .filter((row) => row.caseId === item.id || row.id === item.dealId)
      .forEach((row) => candidates.push(row.createdAt || row.date || row.updatedAt));
  }

  const valid = candidates.filter((value) => value && dayjs(value).isValid());
  if (valid.length) return valid.sort((a, b) => dayjs(a).valueOf() - dayjs(b).valueOf()).at(-1);
  return item.updatedAt || item.createdAt || '';
}

export function getCasePipelineElapsedDays(item, options = {}, now = new Date()) {
  const enteredAt = getCasePipelineUpdatedAt(item, options);
  if (!enteredAt || !dayjs(enteredAt).isValid()) return null;
  return Math.max(1, dayjs(now).startOf('day').diff(dayjs(enteredAt).startOf('day'), 'day') + 1);
}

export function getCaseTotalElapsedDays(item, options = {}, now = new Date()) {
  const firstHistory = (item?.pipelineStageHistory || [])
    .map((entry) => entry.enteredAt).filter((value) => value && dayjs(value).isValid())
    .sort((a, b) => dayjs(a).valueOf() - dayjs(b).valueOf())[0];
  const startedAt = item?.createdAt || firstHistory || item?.pipelineStageUpdatedAt || item?.updatedAt;
  if (!startedAt || !dayjs(startedAt).isValid()) return null;
  const completed = getCasePipelineStageId(item, options) === 'completed';
  const endedAt = completed ? getCasePipelineUpdatedAt(item, options) : now;
  return Math.max(1, dayjs(endedAt).startOf('day').diff(dayjs(startedAt).startOf('day'), 'day') + 1);
}

/** 切換案件流程並留下每次真正進入階段的日期；自動串接可禁止倒退。 */
export function advanceCasePipeline(item = {}, stageId, enteredAt = new Date().toISOString(), { allowBackward = true } = {}) {
  const targetIndex = CASE_PIPELINE_STAGES.findIndex((stage) => stage.id === stageId);
  const currentIndex = CASE_PIPELINE_STAGES.findIndex((stage) => stage.id === item.pipelineStage);
  if (targetIndex < 0 || (!allowBackward && currentIndex > targetIndex)) return item;
  const history = Array.isArray(item.pipelineStageHistory) ? [...item.pipelineStageHistory] : [];
  const changed = currentIndex !== targetIndex || !item.pipelineStageUpdatedAt;
  if (changed && !history.some((entry) => entry.stageId === stageId && entry.enteredAt === enteredAt)) {
    history.push({ stageId, enteredAt });
  }
  return {
    ...item,
    pipelineStage: stageId,
    pipelineStageUpdatedAt: changed ? enteredAt : item.pipelineStageUpdatedAt,
    pipelineStageHistory: history,
  };
}

/** 記錄一次聯繫後案件要寫回的內容：新開發自動進「有意願在追蹤」、更新最近聯繫與下次追蹤日。 */
export function applyCaseContact(item, stageId, { nextDate = '', timestamp = new Date().toISOString() } = {}) {
  return {
    ...advanceCasePipeline(item, stageId === 'new' ? 'follow_up' : stageId, timestamp),
    lastContactAt: timestamp,
    nextFollowUpDate: stageId === 'completed' ? '' : nextDate,
    updatedAt: timestamp,
  };
}

/**
 * 報價圖／LINE 文字送出後自動記一筆（使用者不愛手動記錄）：
 * 只處理成交前、進行中的案件；同一天只記一次；已排了未來的追蹤日就不動，否則排 followDays 天後。
 * 回傳 null 表示不用記；否則回傳 { caseRow, nextDate }。
 */
export function planQuoteSent(item, stageId, todayString, followDate) {
  if (!item || item.deletedAt || !isOpenCase(item)) return null;
  if (!['new', 'follow_up'].includes(stageId)) return null;
  if (item.quoteSentOn === todayString) return null;
  const nextDate = item.nextFollowUpDate && item.nextFollowUpDate > todayString ? item.nextFollowUpDate : followDate;
  return { nextDate, caseRow: { ...applyCaseContact(item, stageId, { nextDate }), quoteSentOn: todayString } };
}

/**
 * 把使用者親自選擇的案件追蹤規劃換算成日期。
 * 沒選模式、日期或有效天數時回傳空字串，不替使用者偷偷帶預設值。
 */
export function resolveCaseFollowUpTarget({ mode, date, amount, unit, baseDate } = {}) {
  if (mode === 'date') {
    const value = String(date || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).isValid() ? value : '';
  }
  if (mode === 'relative') {
    const count = Number(amount);
    if (!Number.isInteger(count) || count < 1) return '';
    const base = dayjs(baseDate || undefined);
    if (!base.isValid()) return '';
    return base.add(count, unit === 'weeks' ? 'week' : 'day').format('YYYY-MM-DD');
  }
  return '';
}

export function inferCaseType(quote) {
  if (quote?.excludeVehiclePrice) return 'modification';
  // 沒有任何車輛品項（只有配件／費用）的報價也是改裝，不是買車。
  const items = Array.isArray(quote?.items) ? quote.items : [];
  if (items.length > 0 && !items.some((item) => item?.kind === 'vehicle')) return 'modification';
  return 'purchase';
}

/** 系統自動長出來的案件（舊資料轉換，或存報價／成交時順手建的），不是使用者在「新案件」自己建的。 */
export const isAutoSeededCase = (item) => ['legacy-deal', 'legacy-quote', 'deal', 'quote'].includes(item?.source);

/**
 * 找出「可能重複」的案件：同一位客戶有 2 筆以上案件，且其中有舊資料自動長出來的。
 * 只列出來讓使用者決定，不自動刪除。回傳 [{ clientId, clientName, autoCases, otherCases }]。
 */
export function findPossibleDuplicateCases(cases = []) {
  const byClient = new Map();
  for (const item of cases) {
    if (item.deletedAt || !item.clientId) continue;
    const list = byClient.get(item.clientId) || [];
    list.push(item);
    byClient.set(item.clientId, list);
  }
  const groups = [];
  for (const [clientId, list] of byClient) {
    const autoCases = list.filter(isAutoSeededCase);
    const otherCases = list.filter((row) => !isAutoSeededCase(row));
    if (list.length >= 2 && autoCases.length > 0 && otherCases.length > 0) {
      groups.push({ clientId, clientName: list[0].clientName || '', autoCases, otherCases });
    }
  }
  return groups;
}

export function buildLegacyCaseSeeds({ deals = [], quotes = [], clients = [], existingCases = [] } = {}) {
  const clientMap = new Map(clients.map((row) => [row.id, row]));
  const quoteMap = new Map(quotes.map((row) => [row.id, row]));
  const linkedQuoteIds = new Set(deals.map((row) => row.quoteId).filter(Boolean));
  const existingIds = new Set(existingCases.map((row) => row.id));
  // 舊資料的成交／報價關聯只記在案件上（case.dealId、case.quoteIds），也要算「已有案件」，
  // 否則會替同一筆成交或報價重複建立第二個案件（見 findDealForCase）。含已封存的案件。
  const caseDealIds = new Set(existingCases.map((row) => row.dealId).filter(Boolean));
  const caseQuoteIds = new Set(existingCases.flatMap((row) => row.quoteIds || []));
  const now = new Date().toISOString();
  const seeds = [];
  // 客戶已經有（未刪除的）案件時，不再替舊成交／舊報價另外長出新案件，避免同一筆生意重複出現。
  const hasLiveCase = (clientId) => Boolean(clientId) && existingCases.some((row) => row.clientId === clientId && !row.deletedAt);

  for (const deal of deals) {
    // 退訂歷史不是有效成交，即使原案件不在也不能重新長出已成交案件。
    if (!isVisibleDeal(deal)) continue;
    const id = `case:deal:${deal.id}`;
    if (deal.caseId && existingIds.has(deal.caseId)) continue;
    if (existingIds.has(id) || caseDealIds.has(deal.id)) continue;
    const quote = quoteMap.get(deal.quoteId);
    if (hasLiveCase(deal.clientId || quote?.clientId)) continue;
    const client = clientMap.get(deal.clientId);
    seeds.push({
      id,
      clientId: deal.clientId || quote?.clientId || null,
      clientName: deal.clientName || client?.name || quote?.customerName || '未命名客戶',
      type: inferCaseType(quote),
      title: deal.model || quote?.model || (inferCaseType(quote) === 'modification' ? '改車案件' : '購車案件'),
      status: 'active',
      dealId: deal.id,
      quoteIds: deal.quoteId ? [deal.quoteId] : [],
      source: 'legacy-deal',
      createdAt: deal.createdAt || deal.date || now,
      updatedAt: deal.updatedAt || deal.createdAt || deal.date || now,
      pipelineStageUpdatedAt: deal.updatedAt || deal.createdAt || deal.date || now,
    });
  }

  for (const quote of quotes) {
    if (quote.caseArchivedAt || quote.archivedAt) continue;
    // 沒有客戶的報價（只做報價）不自動長出「未命名客戶」案件；歸入客戶時才建立／併入案件。
    if (!quote.clientId) continue;
    if (quote.caseId && existingIds.has(quote.caseId)) continue;
    const id = `case:quote:${quote.id}`;
    if (linkedQuoteIds.has(quote.id) || existingIds.has(id) || caseQuoteIds.has(quote.id)) continue;
    if (hasLiveCase(quote.clientId)) continue;
    const client = clientMap.get(quote.clientId);
    seeds.push({
      id,
      clientId: quote.clientId || null,
      clientName: quote.customerName || client?.name || '未命名客戶',
      type: inferCaseType(quote),
      title: quote.model || (inferCaseType(quote) === 'modification' ? '改車報價' : '購車報價'),
      status: 'active',
      dealId: null,
      quoteIds: [quote.id],
      source: 'legacy-quote',
      createdAt: quote.createdAt || quote.date || now,
      updatedAt: quote.updatedAt || quote.createdAt || quote.date || now,
      pipelineStageUpdatedAt: quote.updatedAt || quote.createdAt || quote.date || now,
    });
  }
  return seeds;
}

function dueGroup(due, state, waitingOn, followUpReminder = false, todayString = null) {
  if (followUpReminder && due) {
    const value = dayjs(due).startOf('day');
    const current = dayjs(todayString || undefined).startOf('day');
    if (value.isBefore(current)) return 'overdue';
    if (value.isSame(current)) return 'today';
  }
  if (state === 'waiting' || waitingOn) return 'waiting';
  if (!due) return 'next';
  const value = dayjs(due).startOf('day');
  const current = dayjs(todayString || undefined).startOf('day');
  if (value.isBefore(current)) return 'overdue';
  if (value.isSame(current)) return 'today';
  return 'next';
}

/** 案件最後一次有動靜的時間（聯繫、修改或建立，取最新）。 */
export function getCaseLastTouchedAt(item) {
  return [item?.lastContactAt, item?.updatedAt, item?.createdAt]
    .filter((value) => value && dayjs(value).isValid())
    .sort((a, b) => dayjs(a).valueOf() - dayjs(b).valueOf()).at(-1) || '';
}

/**
 * 指定日期的「活動」：行事曆自建活動（含每年重複）。
 * 工作佇列（今天）與行事曆（任一天）都用這一個函式，兩邊才會一致。
 */
export function buildDayOccasionRows({ events = [], clients = [] } = {}, date) {
  if (!date) return [];
  const rows = [];
  const monthDay = date.slice(5);
  const clientMap = new Map(clients.map((row) => [row.id, row]));
  for (const event of events) {
    if (!event?.date) continue;
    const yearly = event.repeat === 'yearly';
    if (yearly ? event.date.slice(5) !== monthDay : event.date !== date) continue;
    const years = yearly ? Number(date.slice(0, 4)) - Number(event.date.slice(0, 4)) : 0;
    if (years < 0) continue;
    rows.push({
      id: `event:${event.id}:${date}`, sourceType: 'event', sourceId: event.id, title: event.title || '活動',
      due: date, time: event.time || '', state: 'todo', clientId: event.clientId || null,
      clientName: clientMap.get(event.clientId)?.name || '', note: yearly && years > 0 ? `滿 ${years} 年` : (event.note || ''),
      yearly, event,
    });
  }
  return rows;
}

/**
 * 「現在該做什麼」的唯一來源：工作頁、案件頁與行事曆都讀這一份。
 * 包含：案件追蹤日、案件工作、中央待辦、客戶待辦、客戶追蹤日（沒有同日案件追蹤時）、
 * 預計交車日、配件再追日、施工階段、今天的活動、太久沒追的案件。
 */
export function buildWorkQueue({ workItems = [], tasks = [], clients = [], deals = [], cases = [], deletedCases = [], events = [], quotes = null, today: todayOverride = null } = {}) {
  const todayString = todayOverride || dayjs().format('YYYY-MM-DD');
  // 回收筒的案件通常已從 cases 移到 deletedCases；舊版也可能只標 closed。
  // 放棄後不能把先前被案件遮住的客戶層 nextDate 當成新的追客提醒。
  const suppressedCases = [...cases, ...deletedCases].filter((row) => row.deletedAt || row.status === 'closed');
  const suppressedCaseIds = new Set(suppressedCases.map((row) => row.id));
  const suppressedClientIds = new Set(suppressedCases.map((row) => row.clientId).filter(Boolean));
  const suppressedDealIds = new Set(suppressedCases.map((row) => row.dealId).filter(Boolean));
  cases = cases.filter((row) => !suppressedCaseIds.has(row.id));
  const caseMap = new Map(cases.map((row) => [row.id, row]));
  // 已成交的案件（有成交紀錄）：今天頁要和「追客」分開放（使用者 2026-12-07）
  const wonCaseIds = new Set(cases.filter((row) => findDealForCase(deals, row)).map((row) => row.id));
  // 只回追「給過報價」的案件（使用者 2026-12-07：純詢問沒下文的不想記錄）。沒傳 quotes 時照舊全部列（相容舊呼叫）。
  const quotedCaseIds = Array.isArray(quotes) ? new Set([
    ...quotes.filter((q) => !q.archivedAt && q.caseId).map((q) => q.caseId),
    ...cases.filter((row) => (row.quoteIds || []).some((id) => quotes.some((q) => q.id === id && !q.archivedAt))).map((row) => row.id),
  ]) : null;
  const shouldFollow = (row) => !quotedCaseIds || wonCaseIds.has(row.id) || quotedCaseIds.has(row.id);
  const clientMap = new Map(clients.map((row) => [row.id, row]));
  const rows = [];
  const activeCasesByClient = new Map();
  cases.filter((row) => row.clientId && isOpenCase(row)).forEach((row) => {
    const list = activeCasesByClient.get(row.clientId) || [];
    list.push(row);
    activeCasesByClient.set(row.clientId, list);
  });
  const onlyCaseForClient = (clientId) => {
    const list = activeCasesByClient.get(clientId) || [];
    return list.length === 1 ? list[0].id : null;
  };
  const caseNumbersForClient = (clientId) => (activeCasesByClient.get(clientId) || [])
    .map((row) => row.caseNumber).filter(Boolean).sort((a, b) => a - b);
  const push = (row) => rows.push({ ...row, urgent: Boolean(caseMap.get(row.caseId)?.urgent), group: dueGroup(row.due, row.state, row.waitingOn, row.followUpReminder, todayString) });

  cases.filter((row) => isOpenCase(row) && row.nextFollowUpDate && shouldFollow(row)).forEach((row) => {
    push({
      id: `case-follow-up:${row.id}`, sourceType: 'case-follow-up', sourceId: row.id,
      // 建案時寫的「要確認什麼」只當第一次聯繫前的提示；聯繫過後回到一般的「聯繫客戶」。
      title: (!row.lastContactAt && String(row.followUpNote || '').trim()) || '聯繫客戶', due: row.nextFollowUpDate, state: 'todo', caseId: row.id,
      clientId: row.clientId || null, clientName: row.clientName || clientMap.get(row.clientId)?.name || '',
      caseTitle: row.title || '',
    });
  });

  // 等車中：只在預計到貨月份的 1 號（或你說「之後再問」的日期）提醒一次「車到了嗎？」，其他施工提醒都先不排
  cases.filter((row) => isOpenCase(row) && !row.deletedAt && isAwaitingCar(row)).forEach((row) => {
    const label = carMonthLabel(row.expectedCarMonth, todayString);
    push({
      id: `car-arrival:${row.id}`, sourceType: 'car-arrival', sourceId: row.id,
      title: label ? `車預計 ${label}到，到了嗎？` : '車到了嗎？',
      due: row.carCheckDate || (row.expectedCarMonth ? `${row.expectedCarMonth}-01` : ''), state: 'todo', caseId: row.id,
      clientId: row.clientId || null, clientName: row.clientName || clientMap.get(row.clientId)?.name || '', caseTitle: row.title || '',
    });
  });

  workItems.filter((row) => !['done', 'cancelled'].includes(row.state) && (!row.caseId || caseMap.has(row.caseId))).forEach((row) => {
    const linkedCase = caseMap.get(row.caseId);
    push({ ...row, sourceType: 'workItem', sourceId: row.id, clientName: row.clientName || linkedCase?.clientName || clientMap.get(row.clientId)?.name || '', caseTitle: linkedCase?.title || '', caseNumber: linkedCase?.caseNumber });
  });
  tasks.filter((row) => !row.done && !row.canceled && (!row.caseId || caseMap.has(row.caseId))).forEach((row) => {
    const caseId = row.caseId || onlyCaseForClient(row.clientId);
    push({
      id: `task:${row.id}`, sourceType: 'task', sourceId: row.id, title: row.title || row.text || '待辦事項',
      due: row.due || row.date || '', state: 'todo', clientId: row.clientId || null,
      caseId, caseNumber: caseMap.get(caseId)?.caseNumber, clientName: clientMap.get(row.clientId)?.name || '', createdAt: row.createdAt,
    });
  });
  clients.forEach((client) => {
    const caseId = onlyCaseForClient(client.id);
    const caseNumbers = caseNumbersForClient(client.id);
    (client.todos || []).filter((row) => !row.done && !row.canceled && !suppressedCaseIds.has(row.caseId)).forEach((row) => push({
      id: `client-todo:${client.id}:${row.id}`, sourceType: 'client-todo', sourceId: row.id,
      title: row.text || row.title || '客戶待辦', due: row.due || '', state: 'todo', caseId: row.caseId || caseId, caseNumber: caseMap.get(row.caseId || caseId)?.caseNumber, caseNumbers, clientId: client.id, clientName: client.name,
    }));
  });
  deals.filter((deal) => !deal.caseArchivedAt && !deal.cancelledAt && !suppressedCaseIds.has(deal.caseId) && !suppressedDealIds.has(deal.id)).forEach((deal) => {
    const linkedCase = cases.find((row) => row.id === deal.caseId || row.dealId === deal.id);
    const waitingForCar = Boolean(linkedCase && isAwaitingCar(linkedCase));
    if (linkedCase && !linkedCase.deletedAt && isOpenCase(linkedCase) && deal.quoteId && !waitingForCar) {
      const alert = stockAlert(deal, linkedCase);
      const clientName = linkedCase.clientName || clientMap.get(deal.clientId)?.name || '';
      if (alert.deliveryRisk) push({ id: `stock-risk:${deal.id}`, sourceType: 'stock-alert', sourceId: deal.id,
        title: `交車將近，尚缺 ${alert.missing} 項配件`, due: dayjs().format('YYYY-MM-DD'), state: 'todo',
        caseId: linkedCase.id, clientId: deal.clientId, clientName, caseTitle: linkedCase.title || '' });
      if (alert.inquiryNoDate) push({ id: `stock-inquiry:${deal.id}`, sourceType: 'stock-alert', sourceId: deal.id,
        title: '待廠商確認的配件尚未排再追日', due: dayjs().format('YYYY-MM-DD'), state: 'todo',
        caseId: linkedCase.id, clientId: deal.clientId, clientName, caseTitle: linkedCase.title || '' });
      const inquiriesByDate = new Map();
      (deal.stockItems || []).filter((item) => item.status === 'inquiry' && item.followUpDate).forEach((item) => {
        const names = inquiriesByDate.get(item.followUpDate) || [];
        names.push(item.name);
        inquiriesByDate.set(item.followUpDate, names);
      });
      // 預計安裝日（使用者排的）：到那天進今天；做完／公司處理／隱藏的不提醒
      const installByDate = new Map();
      (deal.stockItems || []).filter((item) => item.installDate && !isFinishedStock(item)).forEach((item) => {
        const names = installByDate.get(item.installDate) || [];
        names.push(item.name);
        installByDate.set(item.installDate, names);
      });
      for (const [due, names] of installByDate) push({ id: `stock-install:${deal.id}:${due}`, sourceType: 'stock-alert', sourceId: deal.id,
        title: `預計安裝（配件）：${names.slice(0, 2).join('、')}${names.length > 2 ? `等 ${names.length} 項` : ''}`,
        due, state: 'todo', caseId: linkedCase.id, clientId: deal.clientId, clientName, caseTitle: linkedCase.title || '' });
      for (const [due, names] of inquiriesByDate) push({ id: `stock-followup:${deal.id}:${due}`, sourceType: 'stock-alert', sourceId: deal.id,
        title: `追廠商（${names.slice(0, 2).join('、')}${names.length > 2 ? `等 ${names.length} 項` : ''}）：問進度`,
        due, state: 'todo', caseId: linkedCase.id, clientId: deal.clientId, clientName, caseTitle: linkedCase.title || '' });
    }
    const workflow = normalizeDeliveryWorkflow(deal);
    // 車還沒到：施工步驟（聯繫廠商、牽車安裝…）都先不進今天，車到了才開始排日期
    const arrivedAt = linkedCase?.carArrivedAt || '';
    (waitingForCar ? [] : workflow).filter((step) => !['done', 'na'].includes(step.status)).forEach((step) => {
      const waitingOn = getWaitingOn(step, workflow);
      const timing = getStageTiming(step, workflow);
      // 車到之前啟動的步驟，從「車到的那天」開始算天數，不然一到貨就全部逾期
      const startAt = step.activatedAt && arrivedAt && dayjs(arrivedAt).isAfter(dayjs(step.activatedAt), 'day') ? arrivedAt : step.activatedAt;
      const calculatedDue = step.activatedAt && timing.elapsedDays != null
        ? dayjs(startAt).add(timing.plannedDays - 1, 'day').format('YYYY-MM-DD')
        : '';
      const blockedFollowUpDate = step.status === 'blocked' ? step.blockedFollowUpDate || '' : '';
      push({
        id: `delivery:${deal.id}:${step.id}`, sourceType: 'delivery', sourceId: step.id, dealId: deal.id,
        title: step.label, due: blockedFollowUpDate || step.plannedDate || calculatedDue,
        state: waitingOn || step.status === 'blocked' ? 'waiting' : 'todo',
        waitingOn: waitingOn?.label || (step.status === 'blocked' ? [step.blockedReason || '階段已標記卡住', step.blockedOwner ? `等待 ${step.blockedOwner}` : ''].filter(Boolean).join('・') : ''),
        followUpReminder: Boolean(blockedFollowUpDate),
        caseId: linkedCase?.id || onlyCaseForClient(deal.clientId), clientId: deal.clientId || null, clientName: clientMap.get(deal.clientId)?.name || deal.clientName || '',
        caseTitle: deal.model || deal.note || '交車案件', caseNumber: linkedCase?.caseNumber,
      });
    });
  });
  // 客戶自己的追蹤日／預計交車日（舊資料）：追蹤日只在客戶沒有進行中案件時入列。
  clients.forEach((client) => {
    const activeCases = activeCasesByClient.get(client.id) || [];
    const caseId = onlyCaseForClient(client.id);
    // 有進行中案件的客戶以案件追蹤日為準（客戶層的舊追蹤日不再顯示）；沒有案件的舊客戶仍唯讀入列，才不會漏追；已放棄／刪除案件的舊追蹤日不再回流。
    if (client.nextDate && activeCases.length === 0 && !suppressedClientIds.has(client.id)) {
      push({ id: `client-follow:${client.id}`, sourceType: 'client-follow', sourceId: client.id,
        title: '聯繫客戶', due: client.nextDate, state: 'todo', caseId, clientId: client.id, clientName: client.name });
    }
    if (client.deliveryDate) {
      push({ id: `client-delivery:${client.id}`, sourceType: 'client-delivery', sourceId: client.id,
        title: '交車', due: client.deliveryDate, state: 'todo', caseId, clientId: client.id, clientName: client.name });
    }
  });
  buildDayOccasionRows({ events, clients }, todayString).forEach(push);

  // 太久沒追：沒排追蹤日、也沒有任何排了日期的工作，且超過 STALE_CASE_DAYS 天沒動靜。
  const datedCaseIds = new Set(rows.filter((row) => row.caseId && row.due).map((row) => row.caseId));
  cases.filter((row) => isOpenCase(row) && !row.deletedAt && !row.nextFollowUpDate && !datedCaseIds.has(row.id) && !isAwaitingCar(row) && shouldFollow(row)).forEach((row) => {
    const touchedAt = getCaseLastTouchedAt(row);
    if (!touchedAt) return;
    const staleDays = dayjs(todayString).startOf('day').diff(dayjs(touchedAt).startOf('day'), 'day');
    if (staleDays < STALE_CASE_DAYS) return;
    push({
      id: `case-stale:${row.id}`, sourceType: 'case-stale', sourceId: row.id, stale: true, staleDays,
      title: `太久沒追・${staleDays} 天沒動靜`, due: todayString, state: 'todo', caseId: row.id,
      clientId: row.clientId || null, clientName: row.clientName || clientMap.get(row.clientId)?.name || '', caseTitle: row.title || '',
    });
  });

  const WON_SOURCES = ['stock-alert', 'delivery', 'car-arrival', 'client-delivery'];
  rows.forEach((row) => { row.won = WON_SOURCES.includes(row.sourceType) || Boolean(row.caseId && wonCaseIds.has(row.caseId)); });
  const order = { overdue: 0, today: 1, waiting: 2, next: 3 };
  return rows.sort((a, b) => (order[a.group] - order[b.group]) || Number(Boolean(a.stale)) - Number(Boolean(b.stale)) || Number(b.urgent) - Number(a.urgent) || String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.title).localeCompare(String(b.title)));
}


/**
 * 今天頁「一個案件一張卡」（使用者 2026-12-10：成交的客戶只該有一個狀態）。
 * rows 要先照 buildWorkQueue 的順序排好；同一案件只留最前面（最急）那張，其餘收進 `others`。
 * 已訂車的案件：訂車後「聯繫客戶／太久沒追」是賣車階段留下的追蹤日，只要有交車／配件／等車等工作就不再出現，
 * 只有在完全沒有其他工作時才保留（避免自己排的提醒不見）。沒有案件的工作照舊各自一張。
 */
export function oneCardPerCase(allRows = []) {
  const rows = dropSalesRowsForWon(allRows);
  const byCase = new Map();
  rows.forEach((row) => { if (row.caseId) byCase.set(row.caseId, [...(byCase.get(row.caseId) || []), row]); });
  const result = [];
  const seen = new Set();
  rows.forEach((row) => {
    if (!row.caseId) { result.push(row); return; }
    if (seen.has(row.caseId)) return;
    seen.add(row.caseId);
    const [primary, ...others] = byCase.get(row.caseId);
    result.push(others.length ? { ...primary, others } : primary);
  });
  return result;
}

/** 賣車階段才需要的提醒。 */
export const SALES_ONLY_SOURCES = ['case-follow-up', 'case-stale'];

/** 已訂車且還有交車／配件／等車工作的案件，拿掉賣車階段留下的追蹤提醒（今天、月曆共用同一條規則）。 */
export function dropSalesRowsForWon(rows = []) {
  const busy = new Set(rows.filter((row) => row.caseId && row.won && !SALES_ONLY_SOURCES.includes(row.sourceType)).map((row) => row.caseId));
  return rows.filter((row) => !(busy.has(row.caseId) && SALES_ONLY_SOURCES.includes(row.sourceType)));
}

/** 追客卡片可直接放棄，不限逾期天數；已成交（含舊階段）、施工、交車、一般待辦不走這個流程。 */
export function canAbandonWorkRow(row, cases = [], deals = []) {
  if (!row || row.won) return false;
  if (row.sourceType === 'client-follow' && !row.caseId) return Boolean(row.clientId);
  if (!row.caseId || !['case-follow-up', 'case-stale', 'workItem', 'task', 'client-todo'].includes(row.sourceType)) return false;
  const current = cases.find((item) => item.id === row.caseId);
  return Boolean(current && !current.deletedAt && isOpenCase(current)
    && ['new', 'follow_up'].includes(getCasePipelineStageId(current, { deals })));
}

/** 找出案件已有的（舊）成交：新資料靠 deal.caseId，舊資料可能只有 case.dealId。封存的不算。 */
export function findDealForCase(deals = [], caseItem) {
  if (!caseItem) return null;
  return deals.find((row) => !row.caseArchivedAt && !row.cancelledAt && (row.caseId === caseItem.id || (caseItem.dealId && row.id === caseItem.dealId))) || null;
}
