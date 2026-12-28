import test from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import {
  advanceCasePipeline, assignCaseNumbers, buildLegacyCaseSeeds, buildWorkQueue, canAbandonWorkRow, getCasePipelineElapsedDays, getCasePipelineStage, getCasePipelineStageId, getCasePipelineUpdatedAt, getCaseStatusLabel, getCaseTotalElapsedDays, inferCaseType, resolveCaseFollowUpTarget,
} from './cases.js';

test('案件編號從 100 起補齊、保留既有編號並修復重複編號', () => {
  const result = assignCaseNumbers([
    { id: 'old', createdAt: '2026-01-01' },
    { id: 'kept', createdAt: '2026-01-02', caseNumber: 105 },
    { id: 'duplicate', createdAt: '2026-01-03', caseNumber: 105 },
  ]);
  assert.deepEqual(result.cases.map((row) => row.caseNumber), [100, 105, 106]);
  assert.equal(result.nextNumber, 107);
  assert.deepEqual(result.changedIds, ['old', 'duplicate']);
});

test('案件編號序號器不會因刪除舊案件而回收號碼', () => {
  const result = assignCaseNumbers([{ id: 'new' }], 123);
  assert.equal(result.cases[0].caseNumber, 123);
  assert.equal(result.nextNumber, 124);
});

test('新案件追蹤日必須由使用者選指定日期或幾天幾週後，不提供隱藏預設', () => {
  assert.equal(resolveCaseFollowUpTarget({}), '');
  assert.equal(resolveCaseFollowUpTarget({ mode: 'date', date: '2026-10-20' }), '2026-10-20');
  assert.equal(resolveCaseFollowUpTarget({ mode: 'relative', amount: 10, unit: 'days', baseDate: '2026-10-08' }), '2026-10-18');
  assert.equal(resolveCaseFollowUpTarget({ mode: 'relative', amount: 3, unit: 'weeks', baseDate: '2026-10-08' }), '2026-10-29');
  assert.equal(resolveCaseFollowUpTarget({ mode: 'relative', amount: 0, unit: 'days', baseDate: '2026-10-08' }), '');
});

test('案件可用自訂階段名稱取代固定狀態文字', () => {
  assert.equal(getCaseStatusLabel({ status: 'waiting', stageLabel: '等待料件' }), '等待料件');
  assert.equal(getCaseStatusLabel({ status: 'waiting', stageLabel: '' }), '等待中');
});

test('案件流程統一為新開發報價、有意願追蹤、成交、安排交車與完工交車', () => {
  const item = { id: 'case-1', quoteIds: [] };
  assert.equal(getCasePipelineStage(item), '新開發（報價）');
  assert.equal(getCasePipelineStage({ ...item, pipelineStage: 'follow_up' }), '有意願在追蹤');
  assert.equal(getCasePipelineStage({ ...item, quoteIds: ['quote-1'] }, { quotes: [{ id: 'quote-1' }] }), '新開發（報價）');
  assert.equal(getCasePipelineStage(item, { deals: [{ id: 'deal-1', caseId: 'case-1' }] }), '已訂車');
  // 退訂的成交不算
  assert.equal(getCasePipelineStage(item, { deals: [{ id: 'deal-1', caseId: 'case-1', cancelledAt: '2026-12-09' }] }) === '已訂車', false);
  assert.equal(getCasePipelineStage({ ...item, pipelineStage: 'delivery' }), '安排交車事項');
  assert.equal(getCasePipelineStage({ ...item, status: 'completed' }), '已完工交車');
  assert.equal(getCasePipelineStageId({ ...item, pipelineStage: 'quoted' }), 'new');
});

test('案件狀態時間只取階段異動，不會被一般備註更新時間覆蓋', () => {
  const item = {
    id: 'case-1', pipelineStage: 'follow_up',
    pipelineStageUpdatedAt: '2026-10-02T08:00:00.000Z',
    updatedAt: '2026-10-05T08:00:00.000Z',
  };
  assert.equal(getCasePipelineUpdatedAt(item), '2026-10-02T08:00:00.000Z');
});

test('報價或成交推進案件時會使用對應紀錄的最新時間', () => {
  const item = {
    id: 'case-1', quoteIds: ['quote-1'], dealId: 'deal-1',
    pipelineStageUpdatedAt: '2026-10-01T08:00:00.000Z',
  };
  assert.equal(getCasePipelineUpdatedAt(item, {
    quotes: [{ id: 'quote-1', updatedAt: '2026-10-03T08:00:00.000Z' }],
    deals: [{ id: 'deal-1', updatedAt: '2026-10-04T08:00:00.000Z' }],
  }), '2026-10-04T08:00:00.000Z');
});

test('只修改成交內容不會重設已成交階段的日期', () => {
  const item = {
    id: 'case-1', dealId: 'deal-1', pipelineStage: 'won',
    pipelineStageUpdatedAt: '2026-10-04T08:00:00.000Z',
  };
  assert.equal(getCasePipelineUpdatedAt(item, {
    deals: [{ id: 'deal-1', createdAt: '2026-10-04T08:00:00.000Z', updatedAt: '2026-10-10T08:00:00.000Z' }],
  }), '2026-10-04T08:00:00.000Z');
});

test('新階段從進入當天算第 1 天並保留階段歷史', () => {
  const created = advanceCasePipeline({}, 'new', '2026-11-05T08:00:00.000Z');
  const won = advanceCasePipeline(created, 'won', '2026-11-07T08:00:00.000Z');
  assert.equal(getCasePipelineElapsedDays(won, {}, '2026-11-07T10:00:00.000Z'), 1);
  assert.deepEqual(won.pipelineStageHistory, [
    { stageId: 'new', enteredAt: '2026-11-05T08:00:00.000Z' },
    { stageId: 'won', enteredAt: '2026-11-07T08:00:00.000Z' },
  ]);
  assert.equal(advanceCasePipeline(won, 'follow_up', '2026-11-08T08:00:00.000Z', { allowBackward: false }), won);
  assert.equal(getCaseTotalElapsedDays(won, {}, '2026-11-10T08:00:00.000Z'), 6);
});

test('已完工案件的總天數會固定在完工日', () => {
  const item = advanceCasePipeline({ createdAt: '2026-11-01T08:00:00.000Z' }, 'completed', '2026-11-05T08:00:00.000Z');
  assert.equal(getCaseTotalElapsedDays(item, {}, '2026-12-01T08:00:00.000Z'), 5);
});

test('改裝報價會建立改車案件，且已被成交引用的報價不重複建立', () => {
  const quotes = [
    { id: 'q1', clientId: 'c1', customerName: '甲', model: 'K2500', excludeVehiclePrice: true },
    { id: 'q2', clientId: 'c1', customerName: '甲', model: 'K2500' },
  ];
  const rows = buildLegacyCaseSeeds({ deals: [{ id: 'd1', clientId: 'c1', quoteId: 'q2' }], quotes });
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.id === 'case:quote:q1').type, 'modification');
  assert.equal(rows.find((row) => row.id === 'case:deal:d1').type, 'purchase');
  assert.equal(inferCaseType(quotes[0]), 'modification');
});

test('案件相容轉換使用固定 id，可安全重跑', () => {
  const args = { quotes: [{ id: 'q1', clientId: 'c1', customerName: '甲' }] };
  const first = buildLegacyCaseSeeds(args);
  const second = buildLegacyCaseSeeds({ ...args, existingCases: first });
  assert.equal(first[0].id, 'case:quote:q1');
  assert.deepEqual(second, []);
});

test('已刪除案件的舊報價不會在重新載入時自動建立案件', () => {
  const cases = buildLegacyCaseSeeds({
    quotes: [{ id: 'quote-archived', clientId: 'client-1', caseId: 'case-archived' }],
    clients: [{ id: 'client-1', name: '王先生' }],
    existingCases: [{ id: 'case-archived', deletedAt: '2026-10-09T00:00:00.000Z' }],
  });
  assert.equal(cases.length, 0);
});

test('已封存案件連結的成交不會在重新載入時建立重複案件', () => {
  const cases = buildLegacyCaseSeeds({
    deals: [{ id: 'deal-archived', clientId: 'client-1', caseId: 'case-archived' }],
    clients: [{ id: 'client-1', name: '王先生' }],
    existingCases: [{ id: 'case-archived', deletedAt: '2026-11-05T00:00:00.000Z' }],
  });
  assert.deepEqual(cases, []);
});

test('封存案件的施工不會被錯掛到同客戶其他案件', () => {
  const rows = buildWorkQueue({
    deals: [{ id: 'deal-1', clientId: 'client-1', caseId: 'case-archived', caseArchivedAt: '2026-11-05T00:00:00.000Z', deliveryWorkflow: [{ id: 'delivery', label: '交車', status: 'todo' }] }],
    cases: [{ id: 'case-active', clientId: 'client-1', status: 'active' }],
  });
  assert.equal(rows.some((row) => row.sourceType === 'delivery'), false);
});

test('工作只使用案件自己的追蹤日，已刪案件工作不顯示', () => {
  const rows = buildWorkQueue({
    cases: [
      { id: 'case-a', clientId: 'client-1', status: 'active', nextFollowUpDate: '2099-01-01' },
      { id: 'case-b', clientId: 'client-1', status: 'active', nextFollowUpDate: '2099-01-02' },
    ],
    clients: [{ id: 'client-1', name: '展間客戶', nextDate: '2099-01-01' }],
    workItems: [{ id: 'deleted-work', caseId: 'case-deleted', title: '不應顯示', state: 'todo' }],
  });
  assert.deepEqual(rows.filter((row) => row.sourceType === 'case-follow-up').map((row) => row.caseId).sort(), ['case-a', 'case-b']);
  assert.equal(rows.some((row) => row.sourceType === 'client-follow'), false);
  assert.equal(rows.some((row) => row.sourceId === 'deleted-work'), false);
});

test('工作佇列會合併案件工作、中央待辦與案件追蹤', () => {
  const rows = buildWorkQueue({
    cases: [{ id: 'case-1', clientName: '王先生', title: '買車案件', nextFollowUpDate: '2099-01-01' }],
    workItems: [{ id: 'w1', caseId: 'case-1', title: '確認規格', state: 'todo' }],
    tasks: [{ id: 't1', title: '回覆廠商', done: false }],
    clients: [{ id: 'c1', name: '陳先生', nextDate: '2099-01-01' }],
  });
  // 沒有案件的客戶，自己的追蹤日也要進工作佇列（否則拿掉「完整工作總覽」後就沒地方提醒）。
  assert.equal(rows.length, 4);
  assert.equal(rows.find((row) => row.sourceType === 'client-follow').clientName, '陳先生');
  assert.equal(rows.find((row) => row.sourceType === 'workItem').clientName, '王先生');
  assert.equal(rows.find((row) => row.sourceType === 'case-follow-up').caseId, 'case-1');
});

test('已取消的工作、待辦與客戶事項不再出現在工作台', () => {
  const rows = buildWorkQueue({
    workItems: [{ id: 'w1', title: '取消工作', state: 'cancelled' }],
    tasks: [{ id: 't1', title: '取消待辦', canceled: true }],
    clients: [{ id: 'c1', name: '王先生', todos: [{ id: 'todo-1', text: '取消事項', canceled: true }] }],
  });
  assert.deepEqual(rows, []);
});

test('交車將近缺品與待廠商確認未排再追日會提醒，但不把其他報價計入', () => {
  const todayString = dayjs().format('YYYY-MM-DD');
  const rows = buildWorkQueue({
    cases: [{ id: 'case-1', clientId: 'client-1', clientName: '柳老闆', status: 'active', desiredDeliveryDate: todayString }],
    clients: [{ id: 'client-1', name: '柳老闆' }],
    deals: [{ id: 'deal-1', caseId: 'case-1', clientId: 'client-1', quoteId: 'winning-quote', stockItems: [{ id: 'mirror', name: '後照鏡', status: 'inquiry' }] }],
  });
  assert.equal(rows.filter((row) => row.sourceType === 'stock-alert').length, 2);
  assert.ok(rows.some((row) => row.title.includes('尚缺 1 項')));
});

test('廠商再追日期進工作台，急件在同日一般案件之前', () => {
  const due = dayjs().add(2, 'day').format('YYYY-MM-DD');
  const rows = buildWorkQueue({
    cases: [{ id: 'ordinary', status: 'active' }, { id: 'urgent', status: 'active', urgent: true }],
    deals: [
      { id: 'd1', caseId: 'ordinary', quoteId: 'q1', stockItems: [{ name: '帆布', status: 'inquiry', followUpDate: due }] },
      { id: 'd2', caseId: 'urgent', quoteId: 'q2', stockItems: [{ name: '尾門', status: 'inquiry', followUpDate: due }] },
    ],
  });
  assert.deepEqual(rows.map((row) => row.caseId), ['urgent', 'ordinary']);
  assert.equal(rows[0].due, due);
});

test('施工階段依分配天數產生催辦期限，未解鎖階段維持等待', () => {
  const rows = buildWorkQueue({
    deals: [{ id: 'd1', clientId: 'c1', caseId: 'case-1', deliveryWorkflow: [
      { id: 'a', label: '目前施工', status: 'doing', plannedDays: 2, activatedAt: '2026-10-01T01:00:00.000Z' },
      { id: 'b', label: '後續施工', status: 'todo', plannedDays: 1, dependsOn: 'a' },
    ] }],
    cases: [{ id: 'case-1', clientId: 'c1', dealId: 'd1', status: 'active' }],
    clients: [{ id: 'c1', name: '測試客戶' }],
  });
  const active = rows.find((row) => row.sourceId === 'a');
  const waiting = rows.find((row) => row.sourceId === 'b');
  assert.equal(active.due, '2026-10-02');
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.waitingOn, '目前施工');
});

test('卡住的施工階段依再追日期回到今天工作並保留原因', () => {
  const followUpDate = dayjs().format('YYYY-MM-DD');
  const rows = buildWorkQueue({
    deals: [{ id: 'd1', clientId: 'c1', caseId: 'case-1', deliveryWorkflow: [{
      id: 'canvas', label: '聯繫帆布廠商', status: 'blocked', plannedDays: 2,
      blockedReason: '等待確認施工日期', blockedOwner: '力新帆布', blockedFollowUpDate: followUpDate,
    }] }],
    cases: [{ id: 'case-1', caseNumber: 105, clientId: 'c1', dealId: 'd1', status: 'active' }],
    clients: [{ id: 'c1', name: '測試客戶' }],
  });
  const reminder = rows.find((row) => row.sourceId === 'canvas');
  assert.equal(reminder.group, 'today');
  assert.equal(reminder.followUpReminder, true);
  assert.equal(reminder.waitingOn, '等待確認施工日期・等待 力新帆布');
  assert.equal(reminder.caseNumber, 105);
});

test('findDealForCase finds legacy deals linked only by case.dealId and ignores archived ones', async () => {
  const { findDealForCase } = await import('./cases.js');
  const legacy = { id: 'd-old', amount: 900000 };
  assert.equal(findDealForCase([legacy], { id: 'c1', dealId: 'd-old' }), legacy);
  assert.equal(findDealForCase([{ id: 'd2', caseId: 'c1' }], { id: 'c1' }).id, 'd2');
  assert.equal(findDealForCase([{ id: 'd-old', caseArchivedAt: 'x' }], { id: 'c1', dealId: 'd-old' }), null);
  assert.equal(findDealForCase([legacy], { id: 'c9' }), null);
});

test('舊成交只靠 case.dealId 關聯時不重複建立案件', () => {
  const seeds = buildLegacyCaseSeeds({
    deals: [{ id: 'dOld', clientId: 'c2', quoteId: 'qB' }],
    quotes: [{ id: 'qB', clientId: 'c2' }],
    existingCases: [{ id: 'cB', clientId: 'c2', dealId: 'dOld', quoteIds: ['qB'] }],
  });
  assert.deepEqual(seeds, []);
});

test('報價只記在既有案件的 quoteIds 時不重複建立案件', () => {
  const seeds = buildLegacyCaseSeeds({
    quotes: [{ id: 'q9', clientId: 'c1' }],
    existingCases: [{ id: 'case-x', clientId: 'c1', quoteIds: ['q9'] }],
  });
  assert.deepEqual(seeds, []);
});

test('沒有車輛品項的報價判為改裝；客戶已有案件時舊資料轉換不再另外長案件；列出可能重複的案件', async () => {
  const { inferCaseType, buildLegacyCaseSeeds, findPossibleDuplicateCases } = await import('./cases.js');
  assert.equal(inferCaseType({ items: [{ kind: 'addon' }] }), 'modification');
  assert.equal(inferCaseType({ items: [{ kind: 'vehicle' }, { kind: 'addon' }] }), 'purchase');
  const real = { id: 'k1', clientId: 'c1', clientName: '邱', type: 'modification', source: 'manual', status: 'completed' };
  const seeds = buildLegacyCaseSeeds({
    deals: [{ id: 'd2', clientId: 'c1', clientName: '邱' }], quotes: [{ id: 'q2', clientId: 'c1', customerName: '邱' }],
    clients: [{ id: 'c1', name: '邱' }], existingCases: [real],
  });
  assert.deepEqual(seeds, []);
  const ghost = { id: 'case:deal:d2', clientId: 'c1', clientName: '邱', type: 'purchase', source: 'legacy-deal' };
  const groups = findPossibleDuplicateCases([real, ghost, { ...ghost, id: 'g2', source: 'quote' }, { id: 'solo', clientId: 'c9', source: 'legacy-deal' }]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].autoCases.map((row) => row.id), ['case:deal:d2', 'g2']);
  assert.deepEqual(groups[0].otherCases.map((row) => row.id), ['k1']);
});

test('autoCaseTitle：預設名稱才換成車型，自己取的名字不動', async () => {
  const { autoCaseTitle } = await import('./cases.js');
  assert.equal(autoCaseTitle({ title: '買車案件', type: 'purchase' }, { model: '雙廂6人座 6速手排' }), '雙廂6人座 6速手排');
  assert.equal(autoCaseTitle({ title: '改裝案件', type: 'modification' }, { model: '單廂3人座' }), '改裝・單廂3人座');
  assert.equal(autoCaseTitle({ title: '', type: 'purchase' }, { model: '單廂3人座' }), '單廂3人座');
  assert.equal(autoCaseTitle({ title: '王老闆第二台', type: 'purchase' }, { model: '單廂3人座' }), '王老闆第二台');
  assert.equal(autoCaseTitle({ title: '買車案件', type: 'purchase' }, { model: '' }), '買車案件');
});

test('applyCaseContact：新開發進追蹤、寫入最近聯繫與下次追蹤日；已交車不排追蹤', async () => {
  const { applyCaseContact } = await import('./cases.js');
  const stamp = '2026-11-17T03:00:00.000Z';
  const next = applyCaseContact({ id: 'k1', pipelineStage: 'new' }, 'new', { nextDate: '2026-11-20', timestamp: stamp });
  assert.equal(next.pipelineStage, 'follow_up');
  assert.equal(next.lastContactAt, stamp);
  assert.equal(next.nextFollowUpDate, '2026-11-20');
  const won = applyCaseContact({ id: 'k2', pipelineStage: 'won' }, 'won', { nextDate: '2026-11-21', timestamp: stamp });
  assert.equal(won.pipelineStage, 'won');
  const done = applyCaseContact({ id: 'k3', pipelineStage: 'completed' }, 'completed', { nextDate: '2026-11-21', timestamp: stamp });
  assert.equal(done.nextFollowUpDate, '');
});

test('planQuoteSent：成交前才記、同天只記一次、已排未來追蹤日不動', async () => {
  const { planQuoteSent } = await import('./cases.js');
  const base = { id: 'k1', status: 'active', pipelineStage: 'new' };
  const first = planQuoteSent(base, 'new', '2026-11-17', '2026-11-19');
  assert.equal(first.nextDate, '2026-11-19');
  assert.equal(first.caseRow.quoteSentOn, '2026-11-17');
  assert.equal(first.caseRow.pipelineStage, 'follow_up');
  assert.equal(planQuoteSent(first.caseRow, 'follow_up', '2026-11-17', '2026-11-19'), null);
  assert.equal(planQuoteSent({ ...base, nextFollowUpDate: '2026-11-25' }, 'new', '2026-11-17', '2026-11-19').nextDate, '2026-11-25');
  assert.equal(planQuoteSent({ ...base, nextFollowUpDate: '2026-11-10' }, 'new', '2026-11-17', '2026-11-19').nextDate, '2026-11-19');
  assert.equal(planQuoteSent(base, 'won', '2026-11-17', '2026-11-19'), null);
  assert.equal(planQuoteSent({ ...base, status: 'closed' }, 'new', '2026-11-17', '2026-11-19'), null);
});

test('等車中：施工步驟與廠商追問都不進今天，只在預計月份 1 號提醒一次；車到了才開始排日期', async () => {
  const { buildWorkQueue, isAwaitingCar, startAwaitingCar, markCarArrived, carMonthLabel } = await import('./cases.js');
  const { generateDeliveryWorkflow } = await import('./delivery.js');
  const wf = generateDeliveryWorkflow({ deal: { note: '尾門 帆布' } }).map((step) => (step.activatedAt ? { ...step, activatedAt: '2026-11-20T01:00:00.000Z' } : step));
  const deal = { id: 'd1', clientId: 'c1', caseId: 'k1', quoteId: 'q1', model: '雙廂', deliveryWorkflow: wf,
    stockItems: [{ id: 's1', name: '帆布', status: 'inquiry', followUpDate: '2026-11-25', track: 'vendor' }] };
  const base = { id: 'k1', clientId: 'c1', clientName: '楊老闆', status: 'active', type: 'purchase', title: '買車', updatedAt: '2026-10-01T00:00:00.000Z' };
  const clients = [{ id: 'c1', name: '楊老闆' }];
  const kase = startAwaitingCar(base, '2026-12');
  assert.equal(isAwaitingCar(kase), true);
  assert.equal(carMonthLabel('2026-12', '2026-11-20'), '12 月');
  assert.equal(carMonthLabel('2027-01', '2026-11-20'), '2027 年 1 月');

  const nov = buildWorkQueue({ deals: [deal], cases: [kase], clients, today: '2026-11-28' });
  assert.deepEqual(nov.map((r) => r.sourceType), ['car-arrival']);
  assert.equal(nov[0].group, 'next'); // 12/1 以前不出現在逾期／今天

  const dec = buildWorkQueue({ deals: [deal], cases: [kase], clients, today: '2026-12-01' });
  assert.equal(dec[0].group, 'today');
  assert.match(dec[0].title, /12 月到，到了嗎/);

  // 「之後再問」把提醒日往後挪
  const later = buildWorkQueue({ deals: [deal], cases: [{ ...kase, carCheckDate: '2026-12-08' }], clients, today: '2026-12-01' });
  assert.equal(later[0].group, 'next');

  // 車到了：提醒消失，步驟從到貨日開始算，不會一到貨就全部逾期
  const arrived = markCarArrived(kase, '2026-12-10');
  assert.equal(isAwaitingCar(arrived), false);
  const after = buildWorkQueue({ deals: [deal], cases: [arrived], clients, today: '2026-12-10' });
  assert.equal(after.some((r) => r.sourceType === 'car-arrival'), false);
  const contract = after.find((r) => r.sourceType === 'delivery');
  assert.ok(contract);
  assert.equal(contract.group, 'today');
  assert.equal(contract.due, '2026-12-10');
});

test('今天只追給過報價的案件，已成交的標 won（使用者 2026-12-07）', async () => {
  const { buildWorkQueue } = await import('./cases.js');
  const cases = [
    { id: 'noq', status: 'active', clientName: '沒報價', nextFollowUpDate: '2026-12-01' },
    { id: 'q', status: 'active', clientName: '有報價', nextFollowUpDate: '2026-12-01' },
    { id: 'old', status: 'active', clientName: '舊關聯', quoteIds: ['q2'], nextFollowUpDate: '2026-12-01' },
    { id: 'arch', status: 'active', clientName: '報價在回收筒', nextFollowUpDate: '2026-12-01' },
    { id: 'w', status: 'active', clientName: '成交', nextFollowUpDate: '2026-12-01', awaitingCar: true, expectedCarMonth: '2026-12' },
  ];
  const quotes = [{ id: 'q1', caseId: 'q' }, { id: 'q2' }, { id: 'q3', caseId: 'arch', archivedAt: '2026-12-02' }];
  const deals = [{ id: 'd', caseId: 'w', quoteId: 'qw' }];
  const rows = buildWorkQueue({ cases, quotes, deals, today: '2026-12-07' });
  const names = rows.map((r) => `${r.clientName}:${r.sourceType}:${r.won}`);
  assert.ok(!names.some((n) => n.startsWith('沒報價')));
  assert.ok(!names.some((n) => n.startsWith('報價在回收筒')));
  assert.ok(names.includes('有報價:case-follow-up:false'));
  assert.ok(names.includes('舊關聯:case-follow-up:false'));
  assert.ok(names.includes('成交:case-follow-up:true'));
  assert.ok(names.includes('成交:car-arrival:true'));
  // 沒傳 quotes：照舊全部列
  assert.ok(buildWorkQueue({ cases, deals, today: '2026-12-07' }).some((r) => r.clientName === '沒報價'));
});

test('oneCardPerCase：同案件只留一張，已訂車不再出現聯繫客戶', async () => {
  const { oneCardPerCase } = await import('./cases.js');
  const rows = [
    { id: 'd1', caseId: 'c1', sourceType: 'delivery', title: '簽約與施工內容確認', won: true },
    { id: 'f1', caseId: 'c1', sourceType: 'case-follow-up', title: '聯繫客戶', won: true },
    { id: 'd2', caseId: 'c1', sourceType: 'delivery', title: '牽車安裝', won: true },
    { id: 'f2', caseId: 'c2', sourceType: 'case-follow-up', title: '聯繫客戶', won: true },
    { id: 'f3', caseId: 'c3', sourceType: 'case-follow-up', title: '聯繫客戶', won: false },
    { id: 't1', caseId: 'c3', sourceType: 'task', title: '寄型錄', won: false },
    { id: 'x', sourceType: 'event', title: '活動' },
  ];
  const out = oneCardPerCase(rows);
  assert.deepEqual(out.map((row) => row.id), ['d1', 'f2', 'f3', 'x']);
  assert.deepEqual(out[0].others.map((row) => row.id), ['d2']);
  assert.deepEqual(out[2].others.map((row) => row.id), ['t1']);
  assert.equal(out[1].others, undefined);
});

test('所有追客卡片可放棄，不限到期日；成交及無關待辦受保護', () => {
  const cases = [
    { id: 'a', status: 'active', pipelineStage: 'follow_up' },
    { id: 'm', status: 'active', type: 'modification', pipelineStage: 'new' },
    { id: 'w', status: 'active', pipelineStage: 'won' },
    { id: 'd', status: 'active' },
    { id: 'c', status: 'closed' },
    { id: 'x', status: 'active', deletedAt: '2026-12-01' },
    { id: 'f', status: 'completed' },
  ];
  const deals = [{ id: 'deal-d', caseId: 'd' }];
  for (const group of ['overdue', 'today', 'waiting', 'next']) {
    for (const sourceType of ['case-follow-up', 'case-stale', 'workItem', 'task', 'client-todo']) {
      assert.equal(canAbandonWorkRow({ sourceType, group, caseId: 'a' }, cases, deals), true);
      assert.equal(canAbandonWorkRow({ sourceType, group, caseId: 'm' }, cases, deals), true);
    }
    assert.equal(canAbandonWorkRow({ sourceType: 'client-follow', group, clientId: 'legacy' }, cases, deals), true);
  }
  for (const caseId of ['w', 'd', 'c', 'x', 'f', 'missing']) {
    assert.equal(canAbandonWorkRow({ sourceType: 'case-follow-up', caseId }, cases, deals), false);
  }
  for (const sourceType of ['delivery', 'car-arrival', 'stock-alert', 'client-delivery', 'event']) {
    assert.equal(canAbandonWorkRow({ sourceType, caseId: 'a' }, cases, deals), false);
  }
  assert.equal(canAbandonWorkRow({ sourceType: 'task', clientId: 'legacy' }, cases, deals), false);
  assert.equal(canAbandonWorkRow({ sourceType: 'case-follow-up', caseId: 'a', won: true }, cases, deals), false);
});

test('放棄後客戶舊追蹤日及已封存案件待辦不回流，其他案件與獨立工作保留', () => {
  const clients = [
    { id: 'old', nextDate: '2026-12-01', todos: [
      { id: 'old-linked', caseId: 'arch', text: '封存案件待辦' },
      { id: 'independent', text: '獨立待辦' },
    ] },
    { id: 'closed', nextDate: '2026-12-03' },
    { id: 'multiple', nextDate: '2026-12-02' },
    { id: 'legacy', nextDate: '2026-12-04' },
    { id: 'completed', nextDate: '2026-12-05' },
  ];
  const cases = [
    { id: 'closed-case', clientId: 'closed', status: 'closed', nextFollowUpDate: '2026-12-03' },
    { id: 'other-active', clientId: 'multiple', status: 'active', nextFollowUpDate: '2026-12-06' },
    { id: 'finished', clientId: 'completed', status: 'completed' },
  ];
  const deletedCases = [
    { id: 'arch', clientId: 'old', status: 'closed', closedReason: '放棄名單', deletedAt: '2026-12-20', dealId: 'old-deal' },
    { id: 'arch2', clientId: 'multiple', status: 'closed', closedReason: '放棄名單', deletedAt: '2026-12-20' },
  ];
  const workItems = [{ id: 'work-closed', caseId: 'closed-case', state: 'todo' }, { id: 'work-arch', caseId: 'arch', state: 'todo' }];
  const tasks = [{ id: 'task-arch', caseId: 'arch' }];
  const deals = [{ id: 'old-deal', clientId: 'old', deliveryWorkflow: [{ id: 'delivery', label: '交車', status: 'todo' }] }];
  const queue = buildWorkQueue({ clients, cases, deletedCases, deals, workItems, tasks, today: '2026-12-28' });
  assert.deepEqual(queue.filter(r => r.sourceType === 'client-follow').map(r => r.clientId).sort(), ['completed', 'legacy']);
  assert.deepEqual(queue.filter(r => r.sourceType === 'case-follow-up').map(r => r.caseId), ['other-active']);
  assert.deepEqual(queue.filter(r => r.sourceType === 'client-todo').map(r => r.sourceId), ['independent']);
  assert.equal(queue.some(r => ['workItem', 'task', 'delivery'].includes(r.sourceType)), false);
  // 恢復同一案件後，只有新安排的追蹤日，不回流到舊客戶日期。
  const restored = buildWorkQueue({ clients, cases: [...cases, { id: 'arch', clientId: 'old', status: 'active', nextFollowUpDate: '2026-12-31' }], deletedCases: deletedCases.slice(1), today: '2026-12-28' });
  assert.ok(restored.some(r => r.sourceType === 'case-follow-up' && r.caseId === 'arch' && r.due === '2026-12-31'));
  assert.ok(!restored.some(r => r.sourceType === 'client-follow' && r.clientId === 'old'));
});
