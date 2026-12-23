import test from 'node:test';
import assert from 'node:assert/strict';
import { carStatusText, deliveryBoard } from './deliveryBoard.js';
import { buildWorkQueue, dropSalesRowsForWon } from './cases.js';
import { caseTrackingParts, getCaseTracking } from './tracking.js';

const T = '2026-12-23';
const base = { type: 'purchase', status: 'active' };
const deal = (id, extra = {}) => ({ id: `d${id}`, caseId: id, quoteId: `q${id}`, stockItems: [], ...extra });

test('交車頁：只列已訂車未交車，交車日近的在前、等車的最後', () => {
  const cases = [
    { ...base, id: 'talk', clientName: '洽談' },
    { ...base, id: 'wait', clientName: '等車', awaitingCar: true, expectedCarMonth: '2027-01' },
    { ...base, id: 'far', clientName: '遠', desiredDeliveryDate: '2027-01-20', carArrivedAt: '2026-12-20' },
    { ...base, id: 'near', clientName: '近', desiredDeliveryDate: '2026-12-25' },
    { ...base, id: 'done', clientName: '交完', status: 'completed' },
  ];
  const deals = [deal('wait'), deal('far'), deal('near', { stockItems: [{ id: 's', name: '帆布', status: 'todo' }] }), deal('done')];
  const rows = deliveryBoard({ cases, deals, today: T });
  assert.deepEqual(rows.map((r) => r.id), ['near', 'far', 'wait']);
  assert.deepEqual([rows[0].days, rows[0].missing, rows[0].missingNames, rows[0].urgent], [2, 1, ['帆布'], true]);
  assert.equal(rows[1].carText, '車到了 12/20');
  assert.equal(rows[2].carText, '等車中・預計 2027 年 1 月');
  assert.equal(rows[2].next.text, '等車到');
  const withQueue = deliveryBoard({ cases, deals, queue: buildWorkQueue({ cases, deals, today: T }), today: T });
  assert.equal(withQueue.find((r) => r.id === 'wait').next.text, '等車到');
  assert.ok(!withQueue.find((r) => r.id === 'near').next.text.includes('交車將近'));
});

test('交車頁：舊成交只有 case.dealId 也找得到；沒指定報價要提醒；沒資料不亂猜', () => {
  const rows = deliveryBoard({ cases: [{ ...base, id: 'old', dealId: 'dx' }], deals: [{ id: 'dx' }], today: T });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].next.text, '先指定是哪張報價成交');
  assert.deepEqual([rows[0].deliveryDate, rows[0].days, rows[0].carText], ['', null, '還沒標車況']);
  assert.equal(carStatusText({ type: 'modification' }), '');
});

test('已訂車有交車工作時，不再寫「該追了」；完全沒其他工作才保留追蹤日', () => {
  const item = { ...base, id: 'a', dealId: 'da', nextFollowUpDate: '2026-12-20', createdAt: '2026-12-01T00:00:00Z' };
  const now = new Date(`${T}T10:00:00`);
  const busy = [deal('a', { deliveryWorkflow: [{ id: 'delivery', label: '交車', status: 'todo', plannedDate: '2026-12-30' }] })];
  const queue = buildWorkQueue({ cases: [item], deals: busy, today: T });
  assert.ok(queue.some((r) => r.sourceType === 'case-follow-up'));
  assert.ok(!dropSalesRowsForWon(queue).some((r) => r.sourceType === 'case-follow-up'));
  const tracking = getCaseTracking(item, { deals: busy, queue }, now);
  assert.equal(tracking.overdueDays, 0);
  assert.deepEqual(caseTrackingParts(item, tracking).map((p) => p.key), ['stage']);
  const idle = [deal('a')];
  const lonely = buildWorkQueue({ cases: [item], deals: idle, today: T }).filter((r) => r.sourceType !== 'delivery');
  assert.equal(dropSalesRowsForWon(lonely).length, 1);
  assert.equal(getCaseTracking(item, { deals: idle, queue: lonely }, now).overdueDays, 3);
});
