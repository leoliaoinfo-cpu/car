import { useEffect, useState } from 'react';
import { useApp } from '../../context';
import { supplierOf, isCompanyHandled, needsSupplier, suggestSuppliers, bindingFor } from '../../utils/stock';
import { loadStockBindings, upsertStockBinding } from '../../stockBindings';

/**
 * 配件的「負責廠商」：可選任何一家（不強制），也可以選「公司自己處理」（之後不用逐項核對）。
 * 勾「以後這類都這樣」會存成綁定規則，新成交的同類配件自動帶入。
 */
export default function SupplierPicker({ row, disabled, onUpdate }) {
  const { suppliers = [], saveSupplier } = useApp();
  const [open, setOpen] = useState(false);
  const [bind, setBind] = useState(false);
  const [rules, setRules] = useState([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', services: '' });
  const company = isCompanyHandled(row);
  const supplier = supplierOf(row, suppliers);
  const chosen = Boolean(row.supplierId);
  useEffect(() => { if (open) loadStockBindings().then(setRules).catch(() => {}); }, [open]);
  const rule = open ? bindingFor(row, rules) : null;
  const key = row.catalogId || row.name;

  async function pick(patch, kind, supplierId = '') {
    onUpdate(patch);
    if (bind && key) await upsertStockBinding({ id: `bind:${key}`, match: key, label: row.name, kind, supplierId }).catch(() => {});
    setOpen(false); setBind(false); setAdding(false);
  }
  async function createSupplier(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    const made = await saveSupplier({ id: globalThis.crypto?.randomUUID?.() || `supplier-${Date.now()}`, name: form.name.trim(), phone: form.phone.trim(),
      services: form.services.split(/[、,，/]/).map((x) => x.trim()).filter(Boolean), active: true });
    setForm({ name: '', phone: '', services: '' });
    await pick({ supplierId: made.id, handler: '' }, 'supplier', made.id);
  }

  return (
    <div className="mt-1.5 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {company
          ? <span className="badge border border-teal/50 bg-teal/10 font-bold text-teal">🏢 公司自己處理</span>
          : supplier
            ? <span className="text-ink-2">🤝 <b>{supplier.name}</b>{chosen ? '' : '（建議）'}{supplier.contact ? `・${supplier.contact}` : ''}
              {supplier.phone ? <a href={`tel:${supplier.phone}`} className="ml-1 font-bold text-accent" aria-label={`撥打${supplier.name}`}>📞</a> : null}</span>
            : needsSupplier(row) ? <span className="badge border border-warn/60 bg-warn/20 font-bold text-black">⚠ 未指定廠商</span> : null}
        {chosen && !supplier && <span className="text-danger">（指定的廠商已刪除，請重選）</span>}
        <button type="button" disabled={disabled} onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="min-h-9 rounded-lg border border-bdr bg-s1 px-2 text-[11px] font-bold text-ink-2">{open ? '收起' : supplier || company ? '更換' : '指定廠商'}</button>
      </div>
      {open && (
        <div className="mt-1.5 space-y-2 rounded-xl border border-bdr bg-s1 p-2.5">
          <p className="font-bold text-ink-2">這項由誰負責？（可以隨時改）</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestSuppliers(row, suppliers).map(({ supplier: s, suggested }) => {
              const on = row.supplierId === s.id && !company;
              return (
                <button key={s.id} type="button" disabled={disabled} onClick={() => pick({ supplierId: s.id, handler: '' }, 'supplier', s.id)}
                  className={`min-h-10 rounded-lg border-2 px-2.5 text-xs font-bold ${on ? 'border-accent bg-accent text-on-accent' : 'border-bdr bg-s2 text-ink-2'}`}>
                  {s.name}{suggested ? ' ★建議' : ''}</button>
              );
            })}
            <button type="button" disabled={disabled} onClick={() => pick({ handler: 'company', supplierId: '' }, 'company')}
              className={`min-h-10 rounded-lg border-2 px-2.5 text-xs font-bold ${company ? 'border-teal bg-teal text-on-accent' : 'border-teal/50 bg-teal/10 text-teal'}`}>🏢 公司自己處理</button>
            {(chosen || company) && <button type="button" disabled={disabled} onClick={() => pick({ supplierId: '', handler: '' }, 'none')}
              className="min-h-10 rounded-lg border border-bdr px-2.5 text-xs text-ink-3">清除指定</button>}
            <button type="button" onClick={() => setAdding((v) => !v)} className="min-h-10 rounded-lg border border-dashed border-accent px-2.5 text-xs font-bold text-accent">＋ 新增廠商</button>
          </div>
          {adding && (
            <form onSubmit={createSupplier} className="space-y-1.5 rounded-lg bg-s2 p-2">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="廠商名稱 *" aria-label="新廠商名稱" className="min-h-11 w-full text-sm" />
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="電話（選填）" aria-label="新廠商電話" className="min-h-11 w-full text-sm" />
              <input value={form.services} onChange={(e) => setForm({ ...form, services: e.target.value })} placeholder="承作項目：帆布、烤漆…（選填）" aria-label="新廠商承作項目" className="min-h-11 w-full text-sm" />
              <button type="submit" className="btn-primary min-h-11 w-full text-xs font-bold">建立並指定給這項</button>
              <p className="text-[10px] text-ink-3">其他資料（地址、付款、保固）之後到 🧰工具→廠商名冊補。</p>
            </form>
          )}
          <label className="flex min-h-10 items-center gap-2 font-semibold text-ink-2">
            <input type="checkbox" checked={bind} onChange={(e) => setBind(e.target.checked)} />
            以後「{row.name}」都這樣（綁定，新成交自動帶入）
          </label>
          {rule && <p className="text-[10px] text-ink-3">目前已有綁定：{rule.match.startsWith('@') ? (rule.match === '@vendor' ? '所有外包' : '所有改裝部') : (rule.label || rule.match)} → {rule.kind === 'company' ? '公司自己處理' : suppliers.find((s) => s.id === rule.supplierId)?.name || '（廠商已刪除）'}</p>}
        </div>
      )}
    </div>
  );
}
