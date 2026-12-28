import { useMemo } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context';
import { buildWorkQueue } from '../../utils/cases';
import { deliveryBoard } from '../../utils/deliveryBoard';
import { caseColor, caseModelText, deliveredCarCounts, purchaseOrdinals, repaintLabel } from '../../utils/carTags';
import CarTags, { Stars } from '../CarTags';
import { StockCenter } from '../cases/CasesPage';

function dayText(row) {
  if (!row.deliveryDate) return { big: '未排', small: '交車日', tone: 'text-ink-3' };
  const big = dayjs(row.deliveryDate).format('M/D');
  if (row.days < 0) return { big, small: `過了 ${-row.days} 天`, tone: 'text-danger' };
  if (row.days === 0) return { big, small: '今天交車', tone: 'text-danger' };
  return { big, small: `還有 ${row.days} 天`, tone: row.days <= 7 ? 'text-danger' : 'text-ink' };
}

/** 交車：已訂車還沒交的客人一人一列；第二個分頁是尚缺配件（從案件頁搬過來，功能一樣）。 */
export default function DeliveryPage({ view = 'cars', onViewChange, onOpenCase }) {
  const { cases = [], deletedCases = [], deals = [], quoteDrafts = [], quotePresets, workItems, tasks, clients, events, saveDeal } = useApp();
  const queue = useMemo(() => buildWorkQueue({ workItems, tasks, clients, deals, cases, deletedCases, events, quotes: quoteDrafts }), [workItems, tasks, clients, deals, cases, deletedCases, events, quoteDrafts]);
  const rows = useMemo(() => deliveryBoard({ cases, deals, quotes: quoteDrafts, queue }), [cases, deals, quoteDrafts, queue]);
  const stars = useMemo(() => deliveredCarCounts(cases), [cases]);
  const ordinals = useMemo(() => purchaseOrdinals(cases, deals), [cases, deals]);
  const missing = rows.reduce((sum, row) => sum + row.missing, 0);
  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 py-4 md:px-5 md:py-6">
      <h1 className="text-xl font-bold text-ink">交車</h1>
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-bdr bg-s2 p-1" role="tablist" aria-label="交車檢視">
        {[['cars', `等交車 ${rows.length} 台`], ['stock', `尚缺配件 ${missing} 項`]].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => onViewChange?.(key)}
            className={`min-h-11 rounded-lg text-sm font-bold ${view === key ? 'bg-copper text-white' : 'text-ink-2'}`}>{label}</button>
        ))}
      </div>
      {view === 'stock'
        ? <StockCenter deals={deals} cases={cases} quotes={quoteDrafts} addons={quotePresets?.addons || []} onSaveDeal={saveDeal} onOpenCase={onOpenCase} />
        : rows.length === 0
          ? <section className="card p-8 text-center"><p className="font-bold text-ink">目前沒有等交車的客人</p><p className="mt-1 text-sm text-ink-3">報價指定成交後，會自動出現在這裡。</p></section>
          : <ul className="space-y-2">{rows.map((row) => {
            const day = dayText(row);
            return (
              <li key={row.id}>
                <button type="button" onClick={() => onOpenCase?.(row.id)}
                  className={`card flex w-full items-stretch gap-3 border-l-4 p-3 text-left active:scale-[0.99] ${row.urgent ? 'border-l-danger' : row.awaiting ? 'border-l-bdr' : 'border-l-copper'}`}>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <strong className="truncate text-lg text-ink">{row.item.clientName || '未命名客戶'}</strong>
                      <Stars count={stars.get(row.item.clientId) || 0} className="text-sm" />
                      {row.urgent && <span className="shrink-0 rounded-md bg-danger px-1.5 py-0.5 text-xs font-extrabold text-white">急</span>}
                    </span>
                    <CarTags compact className="mt-1" model={caseModelText(row.item, { deals, quotes: quoteDrafts })} color={caseColor(row.item)} repaint={repaintLabel(row.item)} ordinal={ordinals.get(row.id)} />
                    <span className="mt-1.5 block text-sm font-semibold text-ink-2">
                      {row.carText && <>🚚 {row.carText}・</>}
                      <span className={row.missing ? 'font-bold text-copper' : 'text-ok'}>{!row.deal?.quoteId ? '配件還沒核對' : row.missing ? `還差 ${row.missing} 樣配件` : '配件齊了'}</span>
                    </span>
                    <span className={`mt-0.5 block text-sm ${row.next.tone === 'danger' ? 'font-bold text-danger' : row.next.tone === 'warn' ? 'font-bold text-copper' : 'text-ink'}`}>下一步：{row.next.text}{row.next.due ? `（${dayjs(row.next.due).format('M/D')}）` : ''}</span>
                  </span>
                  <span className="flex w-[4.5rem] shrink-0 flex-col items-center justify-center border-l border-bdr pl-2 text-center">
                    <strong className={`text-xl leading-tight ${day.tone}`}>{day.big}</strong>
                    <span className={`mt-0.5 text-xs ${day.tone}`}>{day.small}</span>
                  </span>
                </button>
              </li>
            );
          })}</ul>}
    </div>
  );
}
