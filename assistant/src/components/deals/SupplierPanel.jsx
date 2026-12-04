import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context';
import { ChipSelect } from '../ui';
import { applyBindings, BIND_ALL_VENDOR, BIND_ALL_INHOUSE } from '../../utils/stock';
import { loadStockBindings, saveStockBindings } from '../../stockBindings';

const EMPTY_FORM = {
  name: '', servicesText: '', contact: '', phone: '', line: '', address: '', payment: '', warranty: '', note: '', active: true,
};

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `supplier-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}


/** 綁定規則：這類配件固定給哪家／公司自己處理。新成交自動帶入；也能一次套到目前還沒指定的配件。 */
function BindingRules({ suppliers }) {
  const { deals = [], cases = [], saveDeal } = useApp();
  const [rules, setRules] = useState([]);
  const [open, setOpen] = useState(false);
  const [match, setMatch] = useState('');
  const [target, setTarget] = useState('company');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadStockBindings().then(setRules).catch(() => {}); }, []);
  const active = suppliers.filter((x) => x.active !== false);
  const nameOf = (m) => (m === BIND_ALL_VENDOR ? '所有外包配件' : m === BIND_ALL_INHOUSE ? '所有改裝部配件' : m);
  const targetName = (r) => (r.kind === 'company' ? '🏢 公司自己處理' : `🤝 ${suppliers.find((x) => x.id === r.supplierId)?.name || '（廠商已刪除）'}`);
  async function add(e) {
    e.preventDefault();
    const m = match.trim();
    if (!m) return;
    const kind = target === 'company' ? 'company' : 'supplier';
    setRules(await saveStockBindings([...rules.filter((r) => r.match !== m), { id: `bind:${m}`, match: m, label: m, kind, supplierId: kind === 'supplier' ? target : '' }]));
    setMatch(''); setMsg('');
  }
  async function remove(id) { setRules(await saveStockBindings(rules.filter((r) => r.id !== id))); }
  async function applyAll() {
    setBusy(true); setMsg('');
    try {
      const open = new Set(cases.filter((c) => !c.deletedAt && !['completed', 'closed'].includes(c.status)).map((c) => c.id));
      let n = 0;
      for (const deal of deals) {
        if (!deal.quoteId || deal.caseArchivedAt || !open.has(deal.caseId)) continue;
        const { items, changed } = applyBindings(deal.stockItems || [], rules);
        if (!changed) continue;
        n += items.filter((it, i) => it !== deal.stockItems[i]).length;
        await saveDeal({ ...deal, stockItems: items });
      }
      setMsg(n ? `已套用到 ${n} 項配件（你自己指定過的沒有動）。` : '沒有需要套用的配件（都已指定過，或沒有符合的規則）。');
    } catch (cause) { setMsg(cause?.message || '套用失敗，請再試一次'); }
    finally { setBusy(false); }
  }
  return (
    <div className="card p-4 space-y-3">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between text-left">
        <span><b className="text-ink">🔗 綁定規則（{rules.length}）</b><span className="block text-xs text-ink-3">這類配件固定給誰做、或公司自己處理；新成交自動帶入，你仍可逐項改。</span></span>
        <span className="text-ink-3">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="space-y-3">
          {rules.length === 0 && <p className="rounded-lg bg-s2 p-3 text-xs text-ink-3">還沒有規則。也可以在配件旁按「指定廠商」時勾「以後都這樣」。</p>}
          {rules.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg border border-bdr bg-s2 p-2 text-sm">
              <span className="min-w-0 flex-1"><b>{nameOf(r.label && !r.match.startsWith('@') ? r.label : r.match)}</b> → {targetName(r)}</span>
              <button type="button" onClick={() => remove(r.id)} className="min-h-10 px-2 text-xs text-danger" aria-label={`刪除規則${r.match}`}>刪除</button>
            </div>
          ))}
          <form onSubmit={add} className="space-y-2 rounded-lg border border-dashed border-bdr p-2.5">
            <p className="text-xs font-bold text-ink-2">新增規則：配件名稱含這些字</p>
            <input value={match} onChange={(e) => setMatch(e.target.value)} placeholder="例：帆布、行車記錄器、GPS" aria-label="規則關鍵字" className="min-h-11 w-full text-sm" />
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setMatch(BIND_ALL_VENDOR)} className="min-h-10 rounded-lg border border-bdr bg-s1 px-2.5 text-xs font-bold text-ink-2">所有外包配件</button>
              <button type="button" onClick={() => setMatch(BIND_ALL_INHOUSE)} className="min-h-10 rounded-lg border border-bdr bg-s1 px-2.5 text-xs font-bold text-ink-2">所有改裝部配件</button>
            </div>
            {match.startsWith('@') && <p className="text-xs font-bold text-accent">已選：{nameOf(match)}（比較具體的規則優先）</p>}
            <ChipSelect value={target} onChange={(e) => setTarget(e.target.value)} aria-label="綁定給誰" className="min-h-11 w-full text-sm">
              <option value="company">🏢 公司自己處理</option>
              {active.map((x) => <option key={x.id} value={x.id}>🤝 {x.name}</option>)}
            </ChipSelect>
            <button type="submit" disabled={!match.trim()} className="btn-primary min-h-11 w-full text-sm font-bold disabled:opacity-40">加入規則</button>
          </form>
          <button type="button" disabled={busy || rules.length === 0} onClick={applyAll} className="btn-outline min-h-11 w-full text-sm font-bold disabled:opacity-40">{busy ? '套用中…' : '把規則套到目前還沒指定的案件配件'}</button>
          {msg && <p role="status" className="rounded-lg bg-s2 p-2 text-xs text-ink-2">{msg}</p>}
        </div>
      )}
    </div>
  );
}

export default function SupplierPanel({ suppliers, onSave, onDelete }) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const shown = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return [...suppliers]
      .filter((supplier) => !keyword || [supplier.name, supplier.contact, supplier.phone, ...(supplier.services || [])]
        .some((value) => String(value || '').toLowerCase().includes(keyword)))
      .sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name, 'zh-Hant'));
  }, [search, suppliers]);

  function startCreate() {
    setEditing({ ...EMPTY_FORM, id: makeId() });
  }

  function startEdit(supplier) {
    setEditing({ ...EMPTY_FORM, ...supplier, servicesText: (supplier.services || []).join('、') });
  }

  async function submit(event) {
    event.preventDefault();
    if (!editing.name.trim()) return;
    await onSave({
      ...editing,
      name: editing.name.trim(),
      services: editing.servicesText.split(/[、,，/]/).map((value) => value.trim()).filter(Boolean),
    });
    setEditing(null);
  }

  return (
    <div className="space-y-3">
      <div className="card p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-ink">🤝 廠商名冊</h2>
            <p className="text-xs text-ink-3 mt-1">記住廠商聯絡方式、承作項目、付款與保固；施工流程可直接指派。</p>
          </div>
          <button type="button" onClick={startCreate} className="btn-primary text-xs shrink-0">＋ 新增廠商</button>
        </div>
        <input value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="搜尋廠商、聯絡人、電話或承作項目" className="w-full text-sm" />
      </div>

      <BindingRules suppliers={suppliers} />

      {editing && (
        <form onSubmit={submit} className="card border-2 border-accent/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-ink">{suppliers.some((row) => row.id === editing.id) ? '編輯廠商' : '新增廠商'}</h3>
            <label className="flex items-center gap-1.5 text-xs text-ink-2">
              <input type="checkbox" checked={editing.active !== false}
                onChange={(event) => setEditing((current) => ({ ...current, active: event.target.checked }))} />啟用
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input required value={editing.name} onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))} placeholder="廠商名稱 *" />
            <input value={editing.servicesText} onChange={(event) => setEditing((current) => ({ ...current, servicesText: event.target.value }))} placeholder="承作項目：尾門、帆布、烤漆…" />
            <input value={editing.contact} onChange={(event) => setEditing((current) => ({ ...current, contact: event.target.value }))} placeholder="聯絡人" />
            <input value={editing.phone} onChange={(event) => setEditing((current) => ({ ...current, phone: event.target.value }))} placeholder="電話" />
            <input value={editing.line} onChange={(event) => setEditing((current) => ({ ...current, line: event.target.value }))} placeholder="LINE／其他聯絡方式" />
            <input value={editing.address} onChange={(event) => setEditing((current) => ({ ...current, address: event.target.value }))} placeholder="地址" />
            <input value={editing.payment} onChange={(event) => setEditing((current) => ({ ...current, payment: event.target.value }))} placeholder="付款方式／帳期" />
            <input value={editing.warranty} onChange={(event) => setEditing((current) => ({ ...current, warranty: event.target.value }))} placeholder="保固說明" />
          </div>
          <textarea rows={2} value={editing.note} onChange={(event) => setEditing((current) => ({ ...current, note: event.target.value }))} placeholder="合作注意事項、報價習慣或其他備註" className="w-full" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="btn-outline text-xs">取消</button>
            <button type="submit" className="btn-primary text-xs">儲存廠商</button>
          </div>
        </form>
      )}

      {shown.length === 0 && <p className="card p-6 text-center text-sm text-ink-3">尚未建立廠商名冊。</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {shown.map((supplier) => (
          <article key={supplier.id} className={`card p-3 space-y-2 ${supplier.active === false ? 'opacity-60' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-ink truncate">{supplier.name}</h3>
                <p className="text-[11px] text-ink-3">{supplier.active === false ? '已停用' : '合作中'}</p>
              </div>
              <button type="button" onClick={() => startEdit(supplier)} className="text-xs text-accent hover:underline">編輯</button>
            </div>
            {(supplier.services || []).length > 0 && (
              <div className="flex flex-wrap gap-1">{supplier.services.map((service) => <span key={service} className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">{service}</span>)}</div>
            )}
            <div className="text-xs leading-relaxed text-ink-2">
              {(supplier.contact || supplier.phone) && <p>{supplier.contact || '聯絡人未填'}{supplier.phone ? `・${supplier.phone}` : ''}</p>}
              {supplier.line && <p>LINE：{supplier.line}</p>}
              {supplier.address && <p>地址：{supplier.address}</p>}
              {supplier.payment && <p>付款：{supplier.payment}</p>}
              {supplier.warranty && <p>保固：{supplier.warranty}</p>}
              {supplier.note && <p className="mt-1 text-ink-3">{supplier.note}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-bdr pt-2">
              {confirmDeleteId === supplier.id ? (
                <>
                  <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn-outline text-[10px]">取消</button>
                  <button type="button" onClick={async () => { await onDelete(supplier.id); setConfirmDeleteId(null); }} className="btn-danger text-[10px]">確認刪除</button>
                </>
              ) : <button type="button" onClick={() => setConfirmDeleteId(supplier.id)} className="text-[10px] text-danger/60 hover:text-danger">刪除廠商</button>}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

