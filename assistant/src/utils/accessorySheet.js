// 🧾 配件報價單：公司另一張紙本表單（安裝品項／備註／價錢，左右兩欄），每個案件一張。
// 勾選、備註、價錢都由使用者自己填，存在 case.accessorySheet；也可以「依報價帶入」當起手式。
// 表單格式（有哪些品項、各品項的小選項）可自己改，存在 settings 的 accessorySheetLayout。

// keys：報價品名含任一關鍵字就視為這一項；options：備註欄裡的小方框選項（例：安卓機 9／12.3 吋）
const D = (id, label, options = [], keys = []) => ({ id, label, options, keys });

export const DEFAULT_ACCESSORY_LAYOUT = {
  items: [
    D('android-4rec', '安卓四錄', ['9', '12.3'], ['四錄']),
    D('android-360', '安卓360環景', ['9', '12.3'], ['環景']),
    D('tpms6', '6輪胎壓偵測', [], ['胎壓']),
    D('cruise', '定速套件', [], ['定速']),
    D('media', '多媒體音控', [], ['音控']),
    D('led-mirror', 'LED韓版後照鏡', [], ['韓版後照鏡', 'LED 韓版後照鏡']),
    D('wide-mirror', '全視線後照鏡', [], ['全視線']),
    D('gude', 'GUDE警示喇叭', [], ['GUDE', '警示喇叭']),
    D('phone', '手機架組', [], ['手機架']),
    D('urea', '尿素桶防撞桿', [], ['尿素桶']),
    D('step', '雙廂側踏組', [], ['側踏']),
    D('guard4wd', '4WD下護板', [], ['下護板']),
    D('rear-bar', '後防撞桿', [], ['後防撞桿']),
    D('roof-basket', '快拆車頂行李籃', [], ['行李籃']),
    D('travel', 'Trvel車頂行李橫桿 2p', [], ['Travel', 'Trvel', '行李橫桿']),
    D('led-set', 'LED燈組(備註需註明種類)', [], ['LED燈組', 'LED 燈組']),
    D('haash', 'HAASH燈品', [], ['HAASH']),
    D('smart-box', '智慧電系控制盒', ['6', '8'], ['電系控制盒']),
    D('buzzer', '倒車蜂鳴器', [], ['蜂鳴器']),
    D('audio4p', '音響升級 4P', [], ['音響升級', 'TLSOUND']),
    D('ts', 'TS避震器', [], ['TS避震', '避震']),
    D('putty', '抗震優力膠', [], ['優力膠']),
    D('atc', 'ATC防傾桿', [], ['ATC', '防傾桿']),
    D('leaf', '強化支撐彈簧', [], ['支撐彈簧', '彈簧']),
    D('toolbox', 'PP工具箱', ['大', '小'], ['工具箱']),
    D('chin', 'KDM前下巴', [], ['前下巴']),
    D('omega', 'OMEGA鋁圈', ['黑', '銀'], ['OMEGA', '鋁圈']),
    D('gtr', 'GTR魚眼大燈(含日行燈+前方向燈)', [], ['GTR']),
    D('x7', 'X7魚眼霧燈', ['黃', '白'], ['X7']),
    D('halo', 'HALO光環尾燈(含前方向燈)', [], ['HALO']),
    D('puddle', '側邊照地燈 2P', [], ['照地燈']),
    D('dr-rgb', 'DR後防撞桿(幻彩)', [], ['DR 漫反射', '幻彩']),
    D('dr-side', 'DR側邊防撞桿(黃光)', [], ['側邊防撞桿']),
    D('mudflap', '白鐵擋泥板', [], ['擋泥板']),
    D('gps', 'GPS定位', ['2Y', '3Y'], ['GPS']),
    D('paint', '全車烤漆', ['珍珠', '消光'], ['烤漆', '改色']),
    D('radar', '倒車雷達', [], ['倒車雷達']),
  ],
};

export function newAccessoryId() { return `ax-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }

/** 整理自訂格式；沒有或壞掉就用預設。名稱空白的項目丟掉；id 不重複。 */
export function normalizeAccessoryLayout(layout) {
  if (!Array.isArray(layout?.items)) return DEFAULT_ACCESSORY_LAYOUT;
  const seen = new Set();
  const items = [];
  for (const it of layout.items) {
    const label = String(it?.label || '').trim();
    if (!label) continue;
    let id = String(it?.id || '');
    if (!id || seen.has(id)) id = newAccessoryId();
    seen.add(id);
    const options = (Array.isArray(it.options) ? it.options : []).map((o) => String(o).trim()).filter(Boolean).slice(0, 6);
    const keys = (Array.isArray(it.keys) ? it.keys : []).map((k) => String(k).trim()).filter(Boolean);
    items.push({ id, label: label.slice(0, 40), options, keys });
  }
  return { items };
}

/** 左右兩欄：前一半在左、後一半在右（和紙本一樣由上往下填）。 */
export function splitColumns(items) {
  const half = Math.ceil(items.length / 2);
  return [items.slice(0, half), items.slice(half)];
}

export function emptyAccessorySheet(base = {}) {
  return {
    owner: base.owner || '', city: '', kawang: false, xiaoba: false, date: '', plate: '', note: '',
    rows: {}, extra: [], signature: '', checked: {},
  };
}

const rowOf = (v) => ({
  on: !!v?.on, note: String(v?.note || ''), price: String(v?.price ?? '').replace(/[^\d]/g, ''),
  opts: (Array.isArray(v?.opts) ? v.opts : []).map(String),
});

export function normalizeAccessorySheet(sheet, base = {}) {
  const e = emptyAccessorySheet(base);
  const s = sheet && typeof sheet === 'object' ? sheet : {};
  const rows = {};
  for (const [id, v] of Object.entries(s.rows || {})) if (v && typeof v === 'object') rows[id] = rowOf(v);
  const extra = (Array.isArray(s.extra) ? s.extra : []).map((x) => ({ id: String(x?.id || newAccessoryId()), label: String(x?.label || ''), ...rowOf(x) }));
  return {
    owner: String(s.owner ?? e.owner), city: String(s.city || ''), kawang: !!s.kawang, xiaoba: !!s.xiaoba,
    date: String(s.date || ''), plate: String(s.plate || ''), note: String(s.note || ''),
    rows, extra, signature: String(s.signature || ''),
    checked: Object.fromEntries(Object.entries(s.checked && typeof s.checked === 'object' ? s.checked : {}).filter(([, v]) => typeof v === 'string')),
  };
}

export function accessorySheetHasContent(sheet) {
  const s = normalizeAccessorySheet(sheet);
  return !!(s.owner || s.city || s.kawang || s.xiaoba || s.date || s.plate || s.note || s.signature
    || Object.values(s.rows).some((r) => r.on || r.note || r.price || r.opts.length)
    || s.extra.some((x) => x.label || x.on || x.note || x.price));
}

/** 總計：所有「有勾」的品項價錢加起來（含自己新增的欄位）。 */
export function accessoryTotal(sheet) {
  const s = normalizeAccessorySheet(sheet);
  const rows = [...Object.values(s.rows), ...s.extra].filter((r) => r.on);
  return rows.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
}

function parseOption(item) {
  const v = String(item?.optionValue || '');
  return v.replace(/^[^：:]*[：:]/, '');
}

/**
 * 依報價先填一輪（起手式，使用者仍要自己核對）：品名含關鍵字的就勾起來、帶入價錢與規格／備註；
 * 比對不到的整行寫進「備註」，絕不默默丟掉。只補勾、不取消、不覆蓋已經寫的價錢與備註。
 */
export function prefillAccessoryFromQuote(sheet, quote, layout = null) {
  const lay = normalizeAccessoryLayout(layout);
  const next = normalizeAccessorySheet(sheet);
  const rows = { ...next.rows };
  const unmatched = [];
  const items = (quote?.items || []).filter((it) => String(it?.name || '').trim() && !it.pending && it.kind !== 'vehicle');
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('zh-TW');
  for (const it of items) {
    const name = String(it.name).trim();
    const lower = name.toLowerCase();
    const upgrade = /升級.*12\.3|12\.3.*升級|補價差/.test(name);
    // 9吋改 12.3吋的補價差：把安卓機的選項改成 12.3
    if (upgrade) {
      for (const id of ['android-4rec', 'android-360']) {
        if (rows[id]?.on) rows[id] = { ...rows[id], opts: ['12.3'] };
      }
      unmatched.push(`${name} ${it.gift ? '贈送' : fmt(it.price)}`);
      continue;
    }
    // 先找「報價名稱」對得到的品項；四錄／環景先看選的規格
    const choice = parseOption(it);
    let hit = lay.items.find((x) => x.keys.some((k) => lower.includes(k.toLowerCase())));
    if (/安卓|旗艦機/.test(name)) {
      const isFlagship = /12\.3|旗艦/.test(name);
      const wantsAround = /環景/.test(choice) || (!choice && /環景/.test(name) && !/四錄/.test(name));
      hit = lay.items.find((x) => x.id === (wantsAround ? 'android-360' : 'android-4rec')) || hit;
      if (hit) {
        const cur = rows[hit.id] || rowOf({});
        rows[hit.id] = {
          ...cur, on: true, price: cur.price || String(Math.round(Number(it.price) || 0)),
          opts: cur.opts.length ? cur.opts : [isFlagship ? '12.3' : '9'],
          note: cur.note || (it.gift ? '贈送' : ''),
        };
        if (/安全科技版/.test(name)) {
          const t = lay.items.find((x) => x.id === 'tpms6');
          if (t) rows[t.id] = { ...(rows[t.id] || rowOf({})), on: true, note: rows[t.id]?.note || '安全科技版含' };
          rows[hit.id].note = rows[hit.id].note || '安全科技版';
        }
        continue;
      }
    }
    if (!hit) { unmatched.push(`${name}${choice ? `（${choice}）` : ''} ${it.gift ? '贈送' : fmt(it.price)}`); continue; }
    const cur = rows[hit.id] || rowOf({});
    const noteParts = [choice && !hit.options.includes(choice) ? choice : '', String(it.note || '').trim(), it.gift ? '贈送' : ''].filter(Boolean);
    const opts = hit.options.filter((o) => choice.includes(o) || name.includes(o));
    rows[hit.id] = {
      ...cur, on: true,
      price: cur.price || (it.gift ? '' : String(Math.round(Number(it.price) || 0))),
      note: cur.note || noteParts.join('；'),
      opts: cur.opts.length ? cur.opts : opts,
    };
  }
  const centralNote = String(quote?.note || '').trim();
  const add = [...unmatched.map((u) => `・${u}`), centralNote ? `中央備註：${centralNote}` : ''].filter(Boolean)
    .filter((line) => !next.note.includes(line));
  const note = [next.note, ...add].filter(Boolean).join('\n');
  return { sheet: { ...next, rows, note }, unmatched };
}
