import { useEffect, useMemo, useRef, useState } from 'react';
import { renderAccessorySheetCanvas } from '../../utils/accessorySheetImage';
import {
  DEFAULT_ACCESSORY_LAYOUT, normalizeAccessoryLayout, normalizeAccessorySheet, emptyAccessorySheet,
  accessorySheetHasContent, accessoryTotal, splitColumns, prefillAccessoryFromQuote, newAccessoryId,
} from '../../utils/accessorySheet';
import { loadAccessorySheetLayout, saveAccessorySheetLayout, resetAccessorySheetLayout } from '../../accessorySheetLayout';
import { QuoteCompare } from './OptionSheet';
import { ChipSelect, ConfirmDeleteButton } from '../ui';

const INK = '#1b1b1b';
const COMPARE_W_KEY = 'car-sales.optionSheet.compareWidth'; // 和卡旺選配表共用同一個左右寬度
const readCompareW = () => { try { return Number(localStorage.getItem(COMPARE_W_KEY)) || 520; } catch { return 520; } };

function Tick({ size }) {
  return (
    <svg viewBox="0 0 20 20" width={size - 4} height={size - 4} style={{ display: 'block', position: 'absolute', left: 0, top: 0 }} aria-hidden="true">
      <path d="M3.5 10.5 8 15 16.5 4.5" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function Check({ on, onChange, size = 22, label }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ width: size, height: size, flex: 'none', borderRadius: 4, border: `2px solid ${INK}`, background: '#fff', position: 'relative', display: 'block', padding: 0, boxSizing: 'border-box' }}>
      {on ? <Tick size={size} /> : null}
    </button>
  );
}
const lineInput = (extra = {}) => ({
  border: 'none', borderBottom: `1.5px solid ${INK}`, borderRadius: 0, background: 'transparent', color: '#1d3fa8', fontWeight: 600,
  fontSize: 14, padding: '2px 2px', minHeight: 0, height: 26, minWidth: 0, ...extra,
});
const money = (n) => (Number(n) ? Math.round(Number(n)).toLocaleString('zh-TW') : '0');

/** 紙本配件報價單（畫面編輯版）。 */
function Paper({ sheet, onChange, layout, narrow }) {
  const set = (patch) => onChange({ ...sheet, ...patch });
  const rowOf = (id) => sheet.rows[id] || { on: false, note: '', price: '', opts: [] };
  const setRow = (id, patch) => set({ rows: { ...sheet.rows, [id]: { ...rowOf(id), ...patch } } });
  const setExtra = (id, patch) => set({ extra: sheet.extra.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const items = [...layout.items, ...sheet.extra.map((x) => ({ id: x.id, label: x.label, options: [], extra: true }))];
  const [left, right] = splitColumns(items);
  const cols = narrow ? [items] : [left, right];

  const renderRow = (it) => {
    const r = it.extra ? sheet.extra.find((x) => x.id === it.id) : rowOf(it.id);
    const upd = (patch) => (it.extra ? setExtra(it.id, patch) : setRow(it.id, patch));
    return (
      <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 6px', borderBottom: '1px solid #d4d4d8', flexWrap: 'wrap', minHeight: 40 }}>
        <Check on={r.on} onChange={(on) => upd({ on })} label={it.label || '自訂欄位'} />
        {it.extra
          ? <input value={r.label} onChange={(e) => setExtra(it.id, { label: e.target.value })} placeholder="自己寫品項名稱" aria-label="自訂欄位名稱"
            style={lineInput({ flex: '1 1 110px', fontWeight: 700, color: INK })} />
          : <span style={{ fontSize: 14, fontWeight: 700, flex: '1 1 110px', minWidth: 0 }}>{it.label}</span>}
        {it.options.map((o) => (
          <span key={o} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 700 }}>
            <Check size={18} on={r.opts.includes(o)} label={`${it.label}${o}`}
              onChange={(on) => upd({ opts: on ? [...r.opts, o] : r.opts.filter((x) => x !== o), on: r.on || on })} />{o}
          </span>
        ))}
        <input value={r.note} onChange={(e) => upd({ note: e.target.value, on: r.on || !!e.target.value })} placeholder="備註" aria-label={`${it.label}備註`}
          style={lineInput({ flex: '1 1 70px', fontSize: 13 })} />
        <input value={r.price} inputMode="numeric" onChange={(e) => upd({ price: e.target.value.replace(/[^\d]/g, ''), on: r.on || !!e.target.value })}
          placeholder="價錢" aria-label={`${it.label}價錢`} style={lineInput({ width: 70, flex: 'none', textAlign: 'right' })} />
        {it.extra && <ConfirmDeleteButton onConfirm={() => set({ extra: sheet.extra.filter((x) => x.id !== it.id) })} ariaLabel="刪除這個欄位" className="text-danger/60 px-1" />}
      </div>
    );
  };

  const head = (label, el) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', minWidth: 0 }}><b style={{ fontSize: 15, whiteSpace: 'nowrap' }}>{label}</b>{el}</div>
  );
  const txt = (key, placeholder = '') => (
    <input value={sheet[key]} onChange={(e) => set({ [key]: e.target.value })} placeholder={placeholder} autoComplete="off" style={lineInput({ flex: 1 })} />
  );
  return (
    <div style={{ background: '#fff', color: INK, fontFamily: '-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif', width: '100%' }}>
      <div style={{ background: '#34343a', color: '#fff', textAlign: 'center', fontWeight: 900, fontSize: 20, letterSpacing: 2, padding: '10px 0' }}>配件報價單</div>
      <div style={{ background: '#ececef', display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1fr 1fr', margin: '10px 0', borderTop: '1px solid #cfcfd4' }}>
        {head('車主姓名：', txt('owner'))}
        {head('居住縣市：', txt('city'))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 10px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800 }}><Check on={sheet.kawang} onChange={(v) => set({ kawang: v })} label="卡旺" />卡旺</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800 }}><Check on={sheet.xiaoba} onChange={(v) => set({ xiaoba: v })} label="小霸王" />小霸王</span>
        </div>
        {head('安裝日期：', txt('date', '例：115.12.20'))}
        {head('車牌號碼：', txt('plate'))}
        <div style={{ padding: '6px 10px' }}>
          <b style={{ fontSize: 15 }}>備註：</b>
          <textarea value={sheet.note} onChange={(e) => set({ note: e.target.value })} rows={2} placeholder="第一行寫在表頭，其餘接在表格下面"
            style={lineInput({ width: '100%', height: 'auto', lineHeight: 1.6, resize: 'vertical', fontFamily: 'inherit' })} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1fr 1fr', border: '1px solid #c9c9ce' }}>
        {cols.map((list, ci) => (
          <div key={ci} style={{ borderLeft: ci ? '1px solid #c9c9ce' : 'none', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, padding: '5px 8px', fontSize: 12, fontWeight: 800, color: '#555', borderBottom: '1px solid #c9c9ce' }}>
              <span style={{ flex: 1 }}>安裝品項</span><span style={{ flex: 1 }}>備註</span><span style={{ width: 70, textAlign: 'right' }}>價錢</span>
            </div>
            {list.map(renderRow)}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '12px 0 4px', alignItems: 'center' }}>
        <div style={{ background: '#ececef', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', flex: '1 1 200px' }}>
          <b>簽名：</b><input value={sheet.signature} onChange={(e) => set({ signature: e.target.value })} style={lineInput({ flex: 1 })} />
        </div>
        <div style={{ background: '#ececef', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '8px 12px', flex: '1 1 200px' }}>
          <b>總計：</b><b style={{ fontSize: 20, color: '#1d3fa8' }}>{money(accessoryTotal(sheet))} 元</b>
        </div>
      </div>
      <p style={{ fontSize: 11, color: '#777', margin: '2px 0 0' }}>總計＝所有有勾的品項價錢加起來（含自己新增的欄位）。</p>
    </div>
  );
}

function move(list, i, d) {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
const splitList = (s) => String(s).split(/[,，、]/).map((x) => x.trim()).filter(Boolean);

/** 編輯表單格式：自己新增／刪除／改名品項、設定備註欄的小選項（例：9、12.3）、調整順序。 */
function LayoutEditor({ layout, onChange, onDone, onReset }) {
  const items = layout.items;
  const [confirm, setConfirm] = useState(null);
  const setItem = (i, patch) => onChange({ items: items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const arrow = 'btn-outline min-h-10 min-w-10 px-0 text-sm disabled:opacity-30';
  return (
    <div className="flex-1 overflow-y-auto px-2 pb-24 pt-3">
      <div className="mx-auto max-w-3xl space-y-3">
        <p className="rounded-xl border border-bdr bg-s2 p-3 text-xs leading-relaxed text-ink-2">
          這裡設定報價單上有哪些品項。<b>改名、新增、刪除、調整順序</b>都可以；品項前一半排左邊、後一半排右邊。
          「小選項」是備註欄裡的小方框（例：<b>9, 12.3</b>）；「依報價帶入的關鍵字」是報價品名裡出現這些字，就自動勾這一項。
          只有這一張單要多寫的，直接在表單下面按「＋新增欄位」就好，不用來這裡。
        </p>
        {items.map((it, i) => (
          <div key={it.id} className="card space-y-2 p-3">
            <div className="flex items-center gap-2">
              <span className="w-6 text-center text-xs text-ink-3">{i + 1}</span>
              <input value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} aria-label="品項名稱" placeholder="品項名稱" className="min-h-11 min-w-0 flex-1 text-sm" />
              <button type="button" className={arrow} disabled={i === 0} onClick={() => onChange({ items: move(items, i, -1) })} aria-label="往上">↑</button>
              <button type="button" className={arrow} disabled={i === items.length - 1} onClick={() => onChange({ items: move(items, i, 1) })} aria-label="往下">↓</button>
              {confirm === it.id
                ? <button type="button" className="btn-danger min-h-10 px-2 text-xs" onClick={() => { onChange({ items: items.filter((_, k) => k !== i) }); setConfirm(null); }}>確定刪除</button>
                : <button type="button" className="btn-outline min-h-10 min-w-10 px-0 text-sm text-danger" onClick={() => setConfirm(it.id)} aria-label="刪除品項">✕</button>}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-[11px] text-ink-3">小選項（用逗號分開）
                <input defaultValue={it.options.join(', ')} onBlur={(e) => setItem(i, { options: splitList(e.target.value) })} placeholder="例：9, 12.3" className="mt-1 min-h-11 w-full text-sm" />
              </label>
              <label className="block text-[11px] text-ink-3">依報價帶入的關鍵字（用逗號分開）
                <input defaultValue={it.keys.join(', ')} onBlur={(e) => setItem(i, { keys: splitList(e.target.value) })} placeholder="例：四錄" className="mt-1 min-h-11 w-full text-sm" />
              </label>
            </div>
          </div>
        ))}
        <button type="button" className="btn-outline min-h-12 w-full font-bold"
          onClick={() => onChange({ items: [...items, { id: newAccessoryId(), label: '', options: [], keys: [] }] })}>＋ 新增品項</button>
        <p className="text-[11px] text-ink-3">名稱留空的品項，按「完成」時會自動拿掉。刪掉品項不會讓舊案件已填的資料消失。</p>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {confirm === 'reset'
            ? <span className="flex items-center gap-2 text-xs"><b className="text-danger">會變回原本紙本那樣，確定嗎？</b>
              <button type="button" className="btn-danger min-h-11 px-3" onClick={() => { onReset(); setConfirm(null); }}>還原</button>
              <button type="button" className="btn-outline min-h-11 px-3" onClick={() => setConfirm(null)}>取消</button></span>
            : <button type="button" className="btn-ghost min-h-11 px-3 text-xs text-danger" onClick={() => setConfirm('reset')}>還原成原本的紙本格式</button>}
          <button type="button" className="btn-primary min-h-12 px-6 font-bold" onClick={onDone}>完成</button>
        </div>
      </div>
    </div>
  );
}

/** 全螢幕配件報價單：自己填、自動存檔、可依報價帶入、右邊對照報價、可存成圖片。 */
export default function AccessorySheet({ item, deal, quotes, onSave, onClose }) {
  const base = useMemo(() => ({ owner: item.clientName || '' }), [item.clientName]);
  const [sheet, setSheet] = useState(() => normalizeAccessorySheet(item.accessorySheet || emptyAccessorySheet(base), base));
  const [layout, setLayout] = useState(DEFAULT_ACCESSORY_LAYOUT);
  const [editingLayout, setEditingLayout] = useState(false);
  const [quoteId, setQuoteId] = useState(() => (deal?.quoteId && quotes.some((q) => q.id === deal.quoteId) ? deal.quoteId : quotes[0]?.id || ''));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 700);
  const [wide, setWide] = useState(() => window.innerWidth >= 1100);
  const [showCompare, setShowCompare] = useState(false);
  const [compareW, setCompareW] = useState(readCompareW);
  const clampW = (w) => Math.round(Math.min(Math.max(w, 320), window.innerWidth * 0.65));
  const layoutDirty = useRef(false);
  const layoutFirst = useRef(true);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const first = useRef(true);

  useEffect(() => { loadAccessorySheetLayout().then(setLayout).catch(() => {}); }, []);
  useEffect(() => {
    if (layoutFirst.current) { layoutFirst.current = false; return undefined; }
    if (!layoutDirty.current) return undefined;
    const timer = setTimeout(() => { saveAccessorySheetLayout(layout).catch(() => {}); }, 600);
    return () => clearTimeout(timer);
  }, [layout]);
  useEffect(() => {
    const on = () => { setNarrow(window.innerWidth < 700); setWide(window.innerWidth >= 1100); };
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // 自動存檔：停手 0.8 秒就存
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const timer = setTimeout(() => { saveRef.current(sheet); }, 800);
    return () => clearTimeout(timer);
  }, [sheet]);
  useEffect(() => () => { if (image?.url) URL.revokeObjectURL(image.url); }, [image]);

  const changeLayout = (next) => { layoutDirty.current = true; setLayout(next); };
  const finishLayout = () => { changeLayout(normalizeAccessoryLayout(layout)); setLayout((cur) => normalizeAccessoryLayout(cur)); setEditingLayout(false); };

  function startResize(e) {
    e.preventDefault();
    const startX = e.clientX; const startW = compareW; let last = startW;
    const move = (ev) => { last = clampW(startW - (ev.clientX - startX)); setCompareW(last); };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.userSelect = '';
      try { localStorage.setItem(COMPARE_W_KEY, String(last)); } catch { /* 無痕模式 */ }
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  const quote = quotes.find((q) => q.id === quoteId);
  function fillFromQuote() {
    if (!quote) { setMsg('這個案件還沒有報價可以帶入。'); return; }
    const { sheet: next, unmatched } = prefillAccessoryFromQuote(sheet, quote, layout);
    setSheet(next);
    setMsg(`已依報價先填一輪${unmatched.length ? `；${unmatched.length} 項紙本上沒有對應格子，已寫進備註` : ''}。系統可能會填錯，請對照右邊報價逐項核對。`);
  }
  function toggleChecked(key, fp) {
    setSheet((cur) => {
      const checked = { ...(cur.checked || {}) };
      if (fp) checked[key] = fp; else delete checked[key];
      return { ...cur, checked };
    });
  }
  async function exportImage() {
    if (busy) return;
    setBusy(true); setMsg('');
    try {
      try { await document.fonts?.ready; } catch { /* 不支援就直接畫 */ }
      const canvas = renderAccessorySheetCanvas({ sheet, layout, scale: 2 });
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('empty');
      const name = `配件報價單-${(sheet.owner || item.clientName || '客戶').replace(/[\\/:*?"<>|]/g, '')}.png`;
      setImage((prev) => { if (prev?.url) URL.revokeObjectURL(prev.url); return { blob, name, url: URL.createObjectURL(blob), file: new File([blob], name, { type: 'image/png' }) }; });
    } catch { setMsg('圖片產生失敗，請再試一次。'); } finally { setBusy(false); }
  }
  async function shareImage() {
    if (!image) return;
    try { if (navigator.canShare?.({ files: [image.file] })) { await navigator.share({ files: [image.file], title: image.name }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = image.url; a.download = image.name; a.click();
  }
  const compare = (
    <QuoteCompare quote={quote} isWon={quoteId === deal?.quoteId} sheet={sheet} onToggle={toggleChecked}
      onReset={() => setSheet((cur) => ({ ...cur, checked: {} }))} />
  );

  return (
    <div className="safe-screen fixed inset-0 z-50 flex flex-col bg-bg anim-fade-in">
      <div className="flex items-center gap-2 border-b border-bdr bg-s1 px-3 py-2">
        <button type="button" onClick={onClose} className="btn-ghost min-h-11 px-3" aria-label="返回">←</button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">🧾 配件報價單</p>
          <p className="truncate text-[11px] text-ink-3">{item.clientName}・自己填寫，自動存檔</p>
        </div>
        {!editingLayout && !wide && quotes.length > 0 && <button type="button" onClick={() => setShowCompare((v) => !v)} aria-pressed={showCompare}
          className={`btn-outline min-h-11 px-3 text-xs font-bold ${showCompare ? 'border-accent text-accent bg-accent/10' : ''}`}>📄 報價</button>}
        {!editingLayout && <button type="button" onClick={() => setEditingLayout(true)} className="btn-outline min-h-11 px-3 text-xs font-bold">⚙ 編輯表單</button>}
        {!editingLayout && <button type="button" disabled={busy} onClick={exportImage} className="btn-primary min-h-11 px-4 text-sm disabled:opacity-40">{busy ? '產生中…' : '存成圖片'}</button>}
      </div>

      {editingLayout && <LayoutEditor layout={layout} onChange={changeLayout} onDone={finishLayout}
        onReset={async () => { layoutDirty.current = false; setLayout(await resetAccessorySheetLayout()); }} />}

      {!editingLayout && <div className="flex-1 overflow-y-auto px-2 pb-24 pt-3">
        <div className={wide && quotes.length > 0 ? 'grid items-start' : ''}
          style={wide && quotes.length > 0 ? { gridTemplateColumns: `minmax(0,1fr) 22px ${clampW(compareW)}px` } : undefined}>
          <div className="mx-auto w-full max-w-4xl space-y-3">
            {quotes.length > 0 && (
              <div className="card flex flex-wrap items-center gap-2 p-3">
                {quotes.length > 1 && (
                  <ChipSelect value={quoteId} onChange={(e) => setQuoteId(e.target.value)} aria-label="選擇報價" className="min-h-11 min-w-0 flex-1 text-sm">
                    {quotes.map((q, i) => <option key={q.id} value={q.id}>{`報價 ${i + 1}・${q.planName || q.model || ''}`}{q.id === deal?.quoteId ? '（成交）' : ''}</option>)}
                  </ChipSelect>
                )}
                <button type="button" onClick={fillFromQuote} className="btn-outline min-h-11 flex-1 text-sm font-bold">✨ 依報價帶入</button>
              </div>
            )}
            {!wide && showCompare && compare}
            {msg && <p role="status" className="rounded-xl border border-bdr bg-s2 p-3 text-xs leading-relaxed text-ink-2">{msg}</p>}
            <div className="overflow-hidden rounded-2xl border border-bdr bg-white p-2 shadow-card">
              <Paper sheet={sheet} onChange={setSheet} layout={layout} narrow={narrow} />
              <button type="button" onClick={() => setSheet((cur) => ({ ...cur, extra: [...cur.extra, { id: newAccessoryId(), label: '', on: false, note: '', price: '', opts: [] }] }))}
                className="btn-outline mt-3 min-h-12 w-full text-sm font-bold">＋ 新增欄位（只加在這一張）</button>
            </div>
            <div className="flex justify-end">
              {!confirmClear
                ? <button type="button" onClick={() => setConfirmClear(true)} disabled={!accessorySheetHasContent(sheet)} className="btn-ghost min-h-11 px-3 text-xs text-danger disabled:opacity-30">清空這張表</button>
                : <span className="flex items-center gap-2 text-xs"><b className="text-danger">全部勾選與文字都會清掉，確定嗎？</b>
                  <button type="button" onClick={() => { setSheet(emptyAccessorySheet(base)); setConfirmClear(false); setMsg(''); }} className="btn-danger min-h-11 px-3">清空</button>
                  <button type="button" onClick={() => setConfirmClear(false)} className="btn-outline min-h-11 px-3">取消</button></span>}
            </div>
          </div>
          {wide && quotes.length > 0 && (
            <div role="separator" aria-orientation="vertical" aria-label="拖曳調整左右寬度" tabIndex={0} title="左右拖曳調整寬度" onPointerDown={startResize}
              className="group sticky top-0 flex h-[calc(100vh-7rem)] cursor-col-resize touch-none items-center justify-center">
              <span className="flex h-16 w-2.5 flex-col items-center justify-center gap-1 rounded-full bg-bdr group-hover:bg-accent/60">
                <i className="block h-1 w-1 rounded-full bg-ink-3" /><i className="block h-1 w-1 rounded-full bg-ink-3" /><i className="block h-1 w-1 rounded-full bg-ink-3" />
              </span>
            </div>
          )}
          {wide && quotes.length > 0 && <div className="sticky top-0 max-h-[calc(100vh-7rem)] overflow-y-auto">{compare}</div>}
        </div>
      </div>}

      {image && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/70 p-3" onClick={() => setImage(null)}>
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="min-h-0 flex-1 overflow-auto rounded-xl bg-white"><img src={image.url} alt="配件報價單圖片" className="block w-full" /></div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={shareImage} className="btn-primary min-h-12 font-bold">分享／下載</button>
              <button type="button" onClick={() => setImage(null)} className="btn-outline min-h-12 bg-s1">關閉</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
