import { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context';
import { findDuplicateClient, formatMoney, generateId } from '../../utils/crm';
import { addDays, today } from '../../utils/date';
import { CASE_PIPELINE_STAGES, CASE_TYPE_LABEL, getCasePipelineStageId, getCasePipelineUpdatedAt, inferCaseType, findDealForCase } from '../../utils/cases';
import { copyQuoteDraft, getQuoteAttention } from '../../utils/quotes';
import { synchronizeQuoteDiscounts } from '../../utils/pricing';
import QuoteModal from './QuoteModal';
import { loadQuoteWip, saveQuoteWip } from '../../utils/quoteWip';
import { ClientPicker, ChipSelect } from '../ui';
import MasterPinDialog from '../MasterPinDialog';

function pendingCount(quote) {
  return (quote?.items || []).filter((item) => item.pending).length;
}

function requirementPendingCount(quote) {
  return Array.isArray(quote?.pendingRequirements) ? quote.pendingRequirements.length : 0;
}

export default function QuoteWorkspace({ onOpenClient, startNewToken, onStartConsumed, focusId, onFocusConsumed, caseContext, onCaseContextConsumed, onReturnToCase }) {
  const {
    clients, cases, deals, quoteDrafts, saveQuoteDraft, archiveQuoteDraft, restoreQuoteDraft, confirmQuoteDeal,
    savePricingRecord, pricingRecords, saveClient, updateClient, cats, stages, syncWonQuoteDeal, saveActivity,
  } = useApp();
  // 重新整理前編輯到一半的報價單：自動回到那張（QuoteModal 會持續暫存）
  const [editing, setEditing] = useState(() => {
    const wip = loadQuoteWip();
    if (!wip) return null;
    const meta = wip.meta || {};
    return {
      mode: wip.isNew ? 'new' : 'edit', quote: wip.payload, wip, restored: true,
      caseId: meta.caseId || '', clientId: meta.clientId || '', wonEdit: Boolean(meta.wonEdit), fromCaseId: meta.fromCaseId || null, copySourceId: meta.copySourceId || null,
    };
  });
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all'); // 車型篩選
  const [sortKey, setSortKey] = useState('updated'); // 排序：updated／date_desc／date_asc／price_desc／price_asc
  const [saveNotice, setSaveNotice] = useState(null);
  const [confirmDealId, setConfirmDealId] = useState(null);
  const [viewWonQuoteId, setViewWonQuoteId] = useState(null);
  const [pinAction, setPinAction] = useState(null); // { type: 'wonEdit' | 'delete', quote }
  const [dealError, setDealError] = useState('');
  const [dealSaving, setDealSaving] = useState(false);
  const dealBusy = useRef(false);
  const [assigningId, setAssigningId] = useState(null);
  const [assignClientId, setAssignClientId] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [fromCaseId, setFromCaseId] = useState(() => editing?.fromCaseId || null); // 從案件開的報價：存檔、關閉或成交後回到該案件

  function finishAndReturn() {
    const target = fromCaseId;
    setFromCaseId(null);
    if (target) onReturnToCase?.(target);
  }

  useEffect(() => {
    if (startNewToken) {
      setEditing({ mode: 'new' });
      onStartConsumed?.();
    }
  }, [startNewToken, onStartConsumed]);

  useEffect(() => {
    if (!focusId) return;
    const quote = quoteDrafts.find((row) => row.id === focusId);
    if (quote) {
      if (deals.some((deal) => deal.quoteId === quote.id && !deal.caseArchivedAt)) setViewWonQuoteId(quote.id);
      else { setEditing({ mode: 'edit', quote }); if (quote.caseId) setFromCaseId(quote.caseId); }
    }
    onFocusConsumed?.();
  }, [focusId, quoteDrafts, deals, onFocusConsumed]);

  useEffect(() => {
    if (!caseContext?.token) return;
    if (caseContext.duplicateQuoteId) {
      const source = quoteDrafts.find((row) => row.id === caseContext.duplicateQuoteId && !row.archivedAt);
      if (source) duplicateQuote(source, caseContext.caseId);
    } else {
      setEditing({ mode: 'new', caseId: caseContext.caseId, clientId: caseContext.clientId });
      setFromCaseId(caseContext.caseId || null);
    }
    onCaseContextConsumed?.();
  }, [caseContext, onCaseContextConsumed]);

  const clientMap = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);
  const caseById = useMemo(() => new Map(cases.map((item) => [item.id, item])), [cases]);
  const caseByQuoteId = useMemo(() => {
    const map = new Map();
    cases.forEach((item) => (item.quoteIds || []).forEach((quoteId) => map.set(quoteId, item)));
    return map;
  }, [cases]);
  const linkedCaseFor = (quote) => caseById.get(quote.caseId) || caseByQuoteId.get(quote.id) || null;
  const dealByCase = useMemo(() => new Map(cases.map((row) => [row.id, findDealForCase(deals, row)]).filter(([, deal]) => deal)), [cases, deals]);
  const quoteState = (quote) => {
    const caseItem = linkedCaseFor(quote);
    if (!caseItem) return 'unlinked';
    const deal = dealByCase.get(caseItem.id);
    return deal?.quoteId === quote.id ? 'won' : deal?.quoteId ? 'not_chosen' : 'pending';
  };
  const activeQuotes = useMemo(() => quoteDrafts.filter((quote) => !quote.archivedAt), [quoteDrafts]);
  const archivedQuotes = useMemo(() => quoteDrafts.filter((quote) => quote.archivedAt), [quoteDrafts]);
  const stageCounts = activeQuotes.reduce((counts, quote) => {
    counts[quoteState(quote)] += 1;
    return counts;
  }, { pending: 0, won: 0, not_chosen: 0, unlinked: 0 });
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const source = stageFilter === 'trash' ? archivedQuotes : activeQuotes;
    const dateOf = (q) => String(q.date || q.createdAt || '');
    const sorters = {
      updated: (a, b) => (b.updatedAt || b.date || '').localeCompare(a.updatedAt || a.date || ''),
      date_desc: (a, b) => dateOf(b).localeCompare(dateOf(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''),
      date_asc: (a, b) => dateOf(a).localeCompare(dateOf(b)) || (a.createdAt || '').localeCompare(b.createdAt || ''),
      price_desc: (a, b) => (Number(b.total) || 0) - (Number(a.total) || 0),
      price_asc: (a, b) => (Number(a.total) || 0) - (Number(b.total) || 0),
    };
    return [...source]
      .sort(sorters[sortKey] || sorters.updated)
      .filter((quote) => {
        const linkedCase = linkedCaseFor(quote);
        const quoteType = linkedCase?.type || inferCaseType(quote);
        if (stageFilter !== 'all' && stageFilter !== 'trash' && quoteState(quote) !== stageFilter) return false;
        if (modelFilter !== 'all' && (quote.model || '') !== (modelFilter === '__none' ? '' : modelFilter)) return false;
        if (!needle) return true;
        const linked = clientMap.get(quote.clientId);
        return [CASE_TYPE_LABEL[quoteType], quote.customerName, quote.customerPhone, quote.planName, quote.model, quote.requirements, linked?.name, linked?.phone]
          .some((value) => String(value || '').toLowerCase().includes(needle));
      });
  }, [activeQuotes, archivedQuotes, quoteDrafts, query, stageFilter, modelFilter, sortKey, clientMap, caseById, caseByQuoteId, dealByCase]);

  // 車型篩選的選項：目前報價裡出現過的車型（張數多的在前）
  const modelOptions = useMemo(() => {
    const count = new Map();
    for (const q of quoteDrafts.filter((row) => (stageFilter === 'trash' ? row.archivedAt : !row.archivedAt))) count.set(q.model || '', (count.get(q.model || '') || 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [quoteDrafts, stageFilter]);

  function duplicateQuote(source, returnCaseId = null) {
    if (!source || source.archivedAt) return;
    const won = deals.find((deal) => deal.quoteId === source.id && !deal.caseArchivedAt && !deal.cancelledAt);
    const record = pricingRecords.find((row) => row.id === `quote:${source.id}`) || null;
    const snapshot = won?.quoteSnapshot || source;
    const caseItem = linkedCaseFor(source);
    const sameCase = caseItem && !caseItem.deletedAt && caseItem.clientId === source.clientId ? caseItem.id : null;
    const quote = copyQuoteDraft(synchronizeQuoteDiscounts({ ...snapshot, id: source.id, clientId: source.clientId }, record), {
      id: generateId('quote'), date: today(), caseId: sameCase,
    });
    const meta = { caseId: sameCase || '', clientId: quote.clientId || '', copySourceId: source.id, wonEdit: false, fromCaseId: returnCaseId };
    const wip = { isNew: true, customerMode: quote.clientId ? 'existing' : 'quote-only', meta, payload: quote };
    // 尚未確認儲存，不碰案件、原報價或成交；重新整理仍可接續編輯。
    saveQuoteWip(wip);
    setViewWonQuoteId(null);
    setStageFilter('all');
    setModelFilter('all');
    setSortKey('updated');
    setQuery('');
    setFromCaseId(returnCaseId);
    setEditing({ mode: 'new', quote, wip, restored: true, ...meta });
  }

  async function handleSave(payload) {
    const { _pricingRecord, _customerMode, _confirmAfterSave, ...quotePayload } = payload;
    const previousQuote = quoteDrafts.find((row) => row.id === quotePayload.id);
    const wonEdit = Boolean(editing?.wonEdit);
    if (!wonEdit && previousQuote && deals.some((deal) => deal.quoteId === previousQuote.id && !deal.caseArchivedAt)) throw new Error('成交報價已鎖定，不能直接覆蓋；若內容變更，請另建報價並核對成交內容。');
    let clientId = quotePayload.clientId || null;
    let createdClient = null;

    if (_customerMode === 'new' && !clientId) {
      const duplicate = findDuplicateClient(clients, {
        name: quotePayload.customerName,
        phone: quotePayload.customerPhone,
      });
      if (duplicate?.reason === 'phone') {
        clientId = duplicate.client.id;
      } else {
        createdClient = await saveClient({
          id: generateId('client'),
          name: quotePayload.customerName.trim(),
          phone: quotePayload.customerPhone.trim(),
          source: '直接報價',
          catId: cats[0]?.id || '',
          stageId: stages.find((stage) => stage.name === '報價')?.id || stages[0]?.id || '',
          clientType: 'personal',
          intentLevel: 0,
          nextDate: addDays(today(), 7),
          notes: quotePayload.requirements || '',
          log: [],
          quotes: [],
          missedCalls: 0,
        });
        clientId = createdClient.id;
      }
    }

    const quote = await saveQuoteDraft({ ...quotePayload, clientId });

    if (previousQuote?.clientId && previousQuote.clientId !== clientId) {
      await updateClient(previousQuote.clientId, (current) => ({
        ...current,
        log: (current.log || []).filter((row) => row.quoteId !== quote.id),
      }));
    }

    if (clientId) {
      await updateClient(clientId, (current) => {
        const log = [...(current.log || [])];
        const logIndex = log.findIndex((row) => row.quoteId === quote.id);
        const logEntry = {
          id: logIndex >= 0 ? log[logIndex].id : generateId('log'),
          date: quote.date || today(),
          type: 'quote',
          quoteId: quote.id,
          text: quote.text,
          amount: quote.total,
        };
        if (logIndex === -1) log.push(logEntry);
        else log[logIndex] = { ...log[logIndex], ...logEntry };
        const next = { ...current, log, lastContact: quote.date || today(), missedCalls: 0 };
        delete next.quotes;
        return next;
      });
    }

    if (_pricingRecord) {
      await savePricingRecord({
        ..._pricingRecord,
        clientId: quote.clientId || null,
        quoteId: quote.id,
      });
    }
    let wonNotice = '';
    if (wonEdit) {
      try {
        const sync = await syncWonQuoteDeal(quote.id);
        if (sync) {
          const sign = sync.amountDelta > 0 ? '+' : sync.amountDelta < 0 ? '-' : '';
          const parts = [`成交金額 ${sign ? `${sign}${formatMoney(Math.abs(sync.amountDelta))}，現為` : '不變，'}NT$ ${formatMoney(sync.amount)}`];
          if (sync.addedStock.length) parts.push(`新增配件：${sync.addedStock.join('、')}（已加入配件核對表）`);
          if (sync.removedStock.length) parts.push(`已從核對表移除：${sync.removedStock.join('、')}`);
          if (sync.keptStock.length) parts.push(`已備妥的「${sync.keptStock.join('、')}」仍保留在核對表，請自行確認`);
          if (sync.missingSteps.length) parts.push(`施工進度可能要補：${sync.missingSteps.join('、')}（案件內施工進度可手動新增）`);
          wonNotice = `已同步成交資料。${parts.join('；')}`;
          if (sync.deal?.caseId) {
            await saveActivity({ id: generateId('activity'), caseId: sync.deal.caseId, clientId: sync.deal.clientId, clientName: sync.deal.clientName, type: 'work',
              text: `修改成交報價：${parts[0]}${sync.addedStock.length ? `；追加 ${sync.addedStock.join('、')}` : ''}`, date: today() });
          }
        }
      } catch (cause) {
        wonNotice = `報價已存，但同步成交資料失敗：${cause?.message || '請到案件重新核對'}`;
      }
    }
    setSaveNotice(wonNotice ? { clientId, text: wonNotice } : clientId ? {
      clientId,
      text: createdClient
        ? `已建立「${createdClient.name}」並把報價連結到客戶。`
        : '報價已儲存並連結到客戶。',
    } : { clientId: null, text: '報價已儲存；未建立客戶資料。' });
    setEditing(null);
    // 修改成交報價：留在報價頁讓你看到「已同步」的說明，不自動跳回案件
    if (wonEdit) setFromCaseId(null);
    else if (!_confirmAfterSave && (editing?.caseId || fromCaseId)) finishAndReturn();
  }

  async function assignQuoteToClient(quote) {
    const client = clientMap.get(assignClientId);
    if (!client || assignBusy) return;
    setAssignBusy(true);
    try {
      await handleSave({ ...quote, clientId: client.id, customerName: client.name, customerPhone: client.phone || quote.customerPhone || '', _customerMode: 'existing', _confirmAfterSave: true });
      setAssigningId(null);
      setAssignClientId('');
      setSaveNotice({ clientId: client.id, text: `報價已歸入「${client.name}」。` });
    } catch (cause) {
      setSaveNotice({ clientId: null, text: cause?.message || '歸入客戶失敗，請再試一次。' });
    } finally {
      setAssignBusy(false);
    }
  }


  async function restoreQuote(id) {
    await restoreQuoteDraft(id);
    setSaveNotice({ clientId: null, text: '報價已從回收筒恢復。' });
  }

  async function confirmDeal() {
    if (dealBusy.current) return;
    dealBusy.current = true;
    setDealSaving(true);
    setDealError('');
    try {
      const deal = await confirmQuoteDeal(confirmDealId);
      setConfirmDealId(null);
      setSaveNotice({ clientId: deal.clientId, text: '已指定此張報價成交，並建立本案件配件核對表。' });
      setEditing(null);
      finishAndReturn();
    } catch (cause) {
      setDealError(cause?.message || '確認成交失敗，請稍後重試。');
    } finally {
      dealBusy.current = false;
      setDealSaving(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-3 md:px-5 py-4 md:py-6 space-y-4">
      <section className="rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/16 via-s1 to-copper/8 p-4 md:p-5 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-ink">🧾 報價管理</h1>
          </div>
          <button onClick={() => setEditing({ mode: 'new' })} className="btn-primary shrink-0">
            ＋ 新報價
          </button>
        </div>
      </section>

      <div className="flex items-center gap-2">
        <input value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="搜尋客戶、電話、車型、案件或需求…" className="flex-1 text-sm" />
        <span className="text-xs text-ink-3 shrink-0">{rows.length} 張</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="案件進度篩選">
        {[
          ['all', '全部', activeQuotes.length],
          ['pending', '待成交', stageCounts.pending],
          ['won', '成交報價', stageCounts.won],
          ['not_chosen', '未採用', stageCounts.not_chosen],
          ['unlinked', '未歸入案件', stageCounts.unlinked],
          ['trash', '🗑 回收筒', archivedQuotes.length],
        ].map(([key, label, count]) => <button key={key} type="button" onClick={() => setStageFilter(key)} className={`min-h-11 shrink-0 rounded-full border px-3 text-sm font-semibold ${stageFilter === key ? 'border-teal bg-teal text-white' : 'border-bdr bg-s1 text-ink-2'}`}>{label} {count}</button>)}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <label className="block text-[11px] font-semibold text-ink-3">篩選車型
          <ChipSelect value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} aria-label="篩選車型" className="mt-1 min-h-11 w-full text-sm">
            <option value="all">全部車型</option>
            {modelOptions.map(([model, n]) => <option key={model || '__none'} value={model || '__none'}>{model || '未填車型'}（{n}）</option>)}
          </ChipSelect>
        </label>
        <label className="block text-[11px] font-semibold text-ink-3">排序
          <ChipSelect value={sortKey} onChange={(e) => setSortKey(e.target.value)} aria-label="排序" className="mt-1 min-h-11 w-full text-sm">
            <option value="updated">最近更新</option>
            <option value="date_desc">日期：新 → 舊</option>
            <option value="date_asc">日期：舊 → 新</option>
            <option value="price_desc">價格：高 → 低</option>
            <option value="price_asc">價格：低 → 高</option>
          </ChipSelect>
        </label>
      </div>

      {saveNotice && (
        <div className="rounded-xl border border-ok/30 bg-ok/10 px-3 py-2 flex items-center gap-2 text-sm text-ink-2">
          <span className="flex-1">✓ {saveNotice.text}</span>
          {saveNotice.clientId && onOpenClient && (
            <button type="button" onClick={() => onOpenClient(saveNotice.clientId)} className="btn-outline text-xs shrink-0">開啟客戶</button>
          )}
          <button type="button" onClick={() => setSaveNotice(null)} className="btn-ghost px-2">×</button>
        </div>
      )}

      {rows.length === 0 ? (
        <section className="card p-8 text-center">
          <div className="text-4xl">🧾</div>
          <h2 className="font-semibold text-ink mt-3">{query ? '找不到符合的報價' : stageFilter === 'trash' ? '回收筒目前是空的' : '還沒有報價'}</h2>
          <p className="text-sm text-ink-3 mt-1">{query ? '換個關鍵字試試看。' : stageFilter === 'trash' ? '放入回收筒的報價會保留在這裡，可隨時恢復。' : '按「新報價」建立第一張報價單。'}</p>
          {!query && stageFilter !== 'trash' && <button onClick={() => setEditing({ mode: 'new' })} className="btn-primary mt-4">＋ 建立報價</button>}
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rows.map((quote) => {
            const linked = clientMap.get(quote.clientId);
            const customer = quote.customerName || linked?.name || '未填客戶';
            const linkedCase = linkedCaseFor(quote);
            const linkedDeal = linkedCase ? dealByCase.get(linkedCase.id) : null;
            const isWon = linkedDeal?.quoteId === quote.id;
            const quoteType = linkedCase?.type || inferCaseType(quote);
            const pipelineStageId = linkedCase ? getCasePipelineStageId(linkedCase, { quotes: quoteDrafts }) : null;
            const pipelineStage = CASE_PIPELINE_STAGES.find((stage) => stage.id === pipelineStageId);
            const stageUpdatedAt = linkedCase ? getCasePipelineUpdatedAt(linkedCase, { quotes: quoteDrafts }) : '';
            const pending = pendingCount(quote);
            const pendingRequirements = requirementPendingCount(quote);
            const attention = getQuoteAttention(quote);
            const attentionClass = isWon
              ? 'border-danger/35 bg-danger/10'
              : attention.unassignedOverdue
              ? 'border-ink-3/60 bg-ink-3/25'
              : attention.linkedStale ? 'border-ink-3/35 bg-ink-3/10 opacity-80' : '';
            return (
              <article key={quote.id} className={`card p-4 space-y-3 ${attentionClass}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`badge ${quoteType === 'modification' ? 'bg-warn text-black' : 'bg-danger text-white'}`}>{CASE_TYPE_LABEL[quoteType]}</span>
                      {isWon && <span className="badge bg-ok/15 text-ok">✓ 本張報價成交</span>}
                      {linkedDeal?.quoteId && !isWon && <span className="badge bg-s2 text-ink-3">未採用</span>}
                      {linkedDeal && !linkedDeal.quoteId && <span className="badge bg-warn/10 text-warn">成交報價待核對</span>}
                      {isWon && pipelineStageId === 'completed' && dayjs(stageUpdatedAt).isValid() && <span className="badge bg-ok/15 text-ok">{dayjs(stageUpdatedAt).format('YYYY 年 MM 月')}交車</span>}
                      {!linkedCase && <span className="badge bg-warn/10 text-warn">未歸入案件</span>}
                      {attention.unassignedOverdue && <span className="badge bg-ink-3 text-white">未分配客戶超過 30 天</span>}
                      {attention.linkedStale && <span className="badge bg-ink-3 text-white">已超過 90 天</span>}
                      {quote.archivedAt && <span className="badge bg-ink-3 text-white">回收筒</span>}
                      <h2 className="font-semibold text-ink truncate">{customer}</h2>
                      {pending > 0 && <span className="text-[10px] rounded-full bg-warn/10 text-warn border border-warn/30 px-2 py-0.5">待廠商報價 {pending} 項</span>}
                      {pendingRequirements > 0 && <span className="text-[10px] rounded-full bg-warn/10 text-warn border border-warn/30 px-2 py-0.5">需求待確認 {pendingRequirements} 項</span>}
                    </div>
                    {quote.planName && <p className="mt-1.5 inline-block rounded-md border-2 border-ink bg-s2 px-2 py-0.5 text-sm font-extrabold text-ink">{quote.planName}</p>}
                    <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs text-ink-3"><span>{quote.model || '未填車型'}</span><span className="text-sm font-bold text-ink-2">{dayjs(quote.date).format('YYYY/MM/DD')}</span></p>
                  </div>
                  <p className="text-right shrink-0">
                    <span className="block text-[10px] text-ink-3">{pending > 0 ? '目前金額' : '專案價'}</span>
                    <strong className="text-accent">NT$ {formatMoney(quote.total)}</strong>
                  </p>
                </div>

                {!quote.archivedAt && !quote.clientId && (assigningId === quote.id ? (
                  <div className="rounded-xl border border-teal/30 bg-teal/8 p-3 space-y-2">
                    <p className="text-xs font-semibold text-teal">歸入哪位客戶？</p>
                    <ClientPicker clients={clients} value={assignClientId} onChange={setAssignClientId} placeholder="輸入姓名或電話搜尋客戶…" />
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => { setAssigningId(null); setAssignClientId(''); }} className="btn-outline min-h-10 text-xs">先不要</button>
                      <button type="button" disabled={!assignClientId || assignBusy} onClick={() => assignQuoteToClient(quote)} className="btn-primary min-h-10 text-xs disabled:opacity-40">{assignBusy ? '歸入中…' : '確定歸入'}</button>
                    </div>
                  </div>
                ) : <button type="button" onClick={() => { setAssigningId(quote.id); setAssignClientId(''); }} className="btn-outline min-h-10 w-full text-xs">👤 歸入客戶</button>)}

                {quote.requirements && (
                  <p className="text-xs text-ink-2 bg-s2 rounded-lg px-3 py-2 line-clamp-3 whitespace-pre-wrap">{quote.requirements}</p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!quote.archivedAt && <button onClick={() => isWon ? setViewWonQuoteId(quote.id) : setEditing({ mode: 'edit', quote })} className="btn-primary flex-1 text-xs">
                    {isWon ? '查看成交版本' : '開啟報價'}
                  </button>}
                  {!quote.archivedAt && <button type="button" onClick={() => duplicateQuote(quote)} className="btn-outline min-h-11 text-xs">複製報價單</button>}
                  {!quote.archivedAt && linkedCase && (!linkedDeal || !linkedDeal.quoteId) && <button type="button" onClick={() => { setDealError(''); setConfirmDealId(quote.id); }} className="order-last min-h-9 w-full rounded-lg text-left text-[11px] font-semibold text-ink-3 underline underline-offset-2">{linkedDeal ? '核對成交報價' : '確認此報價成交'}</button>}
                  {!quote.archivedAt && linked && onOpenClient && (
                    <button onClick={() => onOpenClient(linked.id)} className="btn-outline text-xs">看客戶</button>
                  )}
                  {quote.archivedAt ? (
                    <button onClick={() => restoreQuote(quote.id)} className="btn-primary flex-1 text-xs">↩ 恢復報價</button>
                  ) : (
                    <button type="button" onClick={() => setPinAction({ type: 'delete', quote })} className="btn-ghost text-danger/70 px-2" title="刪除（放入回收筒，需要密碼）" aria-label="刪除這張報價">🗑</button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pinAction && (
        <MasterPinDialog
          title={pinAction.type === 'delete' ? '輸入密碼才能刪除' : '輸入密碼才能修改'}
          description={pinAction.type === 'delete'
            ? `「${pinAction.quote?.customerName || '這張報價'}」會放進回收筒（可以恢復）。${deals.some((d) => d.quoteId === pinAction.quote?.id && !d.caseArchivedAt) ? '這張是已成交的報價：成交紀錄、金額與配件核對表都保留，只是報價單從清單移到回收筒。' : ''}`
            : '這張報價已經成交。修改後，成交金額、配件核對表和成本利潤會一起更新；你已經填好的配件狀態不會被洗掉。'}
          confirmLabel={pinAction.type === 'delete' ? '確認刪除' : '確認'}
          danger={pinAction.type === 'delete'}
          onCancel={() => setPinAction(null)}
          onVerified={async () => {
            const action = pinAction; 
            if (action.type === 'delete') {
              await archiveQuoteDraft(action.quote.id);
              setViewWonQuoteId(null);
              setSaveNotice({ clientId: null, text: `「${action.quote.customerName || '報價'}」已放進回收筒，可在「回收筒」恢復。` });
              setPinAction(null);
            } else {
              setPinAction(null); setViewWonQuoteId(null);
              setEditing({ mode: 'edit', quote: action.quote, wonEdit: true });
              if (action.quote.caseId) setFromCaseId(action.quote.caseId);
            }
          }}
        />
      )}

      {editing && (
        <QuoteModal
          key={editing.quote?.id || 'new-quote'}
          clients={clients}
          client={clientMap.get(editing.clientId || editing.quote?.clientId)}
          quote={editing.mode === 'edit' || editing.restored ? editing.quote : null}
          wip={editing.restored ? editing.wip : null}
          wipMeta={{ caseId: editing.caseId || '', clientId: editing.clientId || '', wonEdit: Boolean(editing.wonEdit), fromCaseId, copySourceId: editing.copySourceId || null }}
          initialCaseId={editing.caseId || ''}
          onSaveQuote={handleSave}
          onRequestConfirmDeal={(id) => { setDealError(''); setConfirmDealId(id); }}
          onClose={() => { setEditing(null); finishAndReturn(); }}
        />
      )}
      {confirmDealId && (() => {
        const quote = quoteDrafts.find((row) => row.id === confirmDealId);
        const priorDeal = quote ? dealByCase.get(linkedCaseFor(quote)?.id) : null;
        return quote ? <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 md:items-center"><div className="w-full max-w-md rounded-2xl border border-bdr bg-s1 p-5 shadow-panel"><h2 className="text-lg font-bold text-ink">{priorDeal ? '核對既有成交的報價' : '確認這張報價成交？'}</h2><p className="mt-2 text-sm text-ink-2">{quote.customerName}・{quote.model || '未填車型'}<br />報價 NT$ {formatMoney(quote.total)}</p>{priorDeal && <p className="mt-2 text-xs font-bold text-warn">既有成交價 NT$ {formatMoney(priorDeal.amount)} 將保留；若與報價不同，請到後台核對成本與利潤。</p>}<p className="mt-3 text-xs text-copper">只會使用這張報價的配件建立核對表；同案其他報價不計入。</p>{pendingCount(quote) > 0 && <p className="mt-2 text-xs font-bold text-warn">仍有 {pendingCount(quote)} 項待廠商確認，成交後須繼續追蹤。</p>}{dealError && <p role="alert" className="mt-2 text-sm text-danger">{dealError}</p>}<div className="mt-5 grid grid-cols-2 gap-2"><button type="button" onClick={() => setConfirmDealId(null)} className="btn-outline min-h-12">先不要</button><button type="button" onClick={confirmDeal} disabled={dealSaving} className="btn-primary min-h-12 disabled:opacity-50">{dealSaving ? '處理中…' : '確認成交'}</button></div></div></div> : null;
      })()}
      {viewWonQuoteId && (() => {
        const deal = deals.find((row) => row.quoteId === viewWonQuoteId && !row.caseArchivedAt);
        const snapshot = deal?.quoteSnapshot || quoteDrafts.find((row) => row.id === viewWonQuoteId);
        return snapshot ? <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 md:items-center"><div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-bdr bg-s1 p-5 shadow-panel"><div className="flex items-center justify-between"><h2 className="text-lg font-bold text-ink">已成交報價・固定版本</h2><button type="button" onClick={() => setViewWonQuoteId(null)} className="btn-outline min-h-11">關閉</button></div><button type="button" onClick={() => setPinAction({ type: 'wonEdit', quote: quoteDrafts.find((row) => row.id === viewWonQuoteId) })} className="mt-3 min-h-12 w-full rounded-xl border-2 border-danger/50 bg-danger/10 text-sm font-bold text-ink">✏️ 更換車型／追加修改配件（需要密碼）</button><button type="button" onClick={() => duplicateQuote(quoteDrafts.find((row) => row.id === viewWonQuoteId), fromCaseId)} className="btn-outline mt-2 min-h-11 w-full text-sm">複製報價單（原成交不變）</button><p className="mt-2 text-sm text-ink-2">{snapshot.planName ? `【${snapshot.planName}】` : ''}{snapshot.customerName}・{snapshot.model || '未填車型'}</p><div className="mt-3 space-y-2">{(snapshot.items || []).map((item) => <div key={item.id} className="flex justify-between gap-2 rounded-lg bg-s2 p-2 text-xs text-ink"><span>{item.name}{item.optionValue ? `・${item.optionValue}` : ''}{item.gift ? '（贈送）' : ''}</span><span className="shrink-0">{item.gift ? '贈送' : item.pending ? '待詢價' : `NT$ ${formatMoney(item.price)}`}</span></div>)}</div><p className="mt-4 text-right font-bold text-accent">成交價 NT$ {formatMoney(deal?.amount ?? snapshot.total)}</p></div></div> : null;
      })()}
    </div>
  );
}
