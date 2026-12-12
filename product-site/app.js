(function () {
  var IMGS = {
    price: 'K2500 車型售價表',
    equip: '配備升級', android: '12.3 吋安卓四錄旗艦機', audio: '音響升級',
    lights: '燈組升級', tail: 'LED 光環尾燈組', fog: '魚眼霧燈升級', gtr: 'GTR 大燈升級',
    'gtr-cut': '三階切線說明', 'gtr-plus': 'GTR plus 雙切驗車模組',
    aero: '外觀空力套件', paint: '車身改色', wheel: '鋁圈升級',
    chassis: '底盤載重強化', metal: '金屬製研',
    boss: 'BOSS 白鐵擋泥板', dr: 'DR 漫反射後防撞桿',
    'cat-1': '駕駛舒適升級 01–04', 'cat-2': '車室實用收納 05–08', 'cat-3': '車室細節升級 09–12', 'cat-4': '車身防護與機能 13–16', 'cat-5': '外觀燈光與警示 17–20',
    'ver-entry': '入門版 $70,000', 'ver-mid': '進階版 $99,500', 'ver-high': '高階版 $136,900',
    'flag-double': '雙廂旗艦套裝', 'flag-single': '單廂旗艦套裝',
    diff: '2026 新卡旺與他牌差異性', gps: '4G GPS 車輛定位器', 'gps-app': 'GPS 智慧定位五大功能'
  };
  // 原圖尺寸（先佔好版面，載入時畫面不會跳動）
  var SIZE = {
    price: [1024, 1535], equip: [1080, 1440], android: [1024, 1536], audio: [1060, 1484],
    lights: [1060, 1484], tail: [1050, 1498], fog: [1080, 1440], gtr: [1071, 1469], 'gtr-cut': [1080, 1451],
    'gtr-plus': [1080, 1482], aero: [1080, 1350], paint: [1080, 1350], wheel: [1080, 1441], chassis: [1080, 1350], metal: [1080, 1440],
    boss: [1080, 1528], dr: [1080, 1528],
    'cat-1': [1080, 1350], 'cat-2': [1122, 1402], 'cat-3': [1080, 1350], 'cat-4': [1080, 1350], 'cat-5': [1122, 1402],
    'ver-entry': [1122, 1402], 'ver-mid': [1122, 1402], 'ver-high': [1122, 1402],
    'flag-double': [1503, 2000], 'flag-single': [1122, 1402],
    diff: [1076, 1522], gps: [1055, 1491], 'gps-app': [1414, 2000]
  };
  var DEFAULT = [
    { t: '車價與差異', i: ['price', 'diff'] },
    { t: '套裝', i: ['ver-entry', 'ver-mid', 'ver-high', 'flag-double', 'flag-single', 'equip', 'lights'] },
    { t: '外觀與輪圈', i: ['paint', 'aero', 'wheel'] },
    { t: '底盤與金屬', i: ['chassis', 'metal', 'boss', 'dr'] },
    { t: '配備與影音', i: ['android', 'audio', 'gps', 'gps-app'] },
    { t: '燈光', i: ['tail', 'fog', 'gtr', 'gtr-cut', 'gtr-plus'] },
    { t: '最新配件目錄', i: ['cat-1', 'cat-2', 'cat-3', 'cat-4', 'cat-5'] }
  ];
  var KEY = 'kp-cfg';
  // 順序存在一個公開的 GitHub Gist（只放照片順序，不含任何系統資料）。
  // 第一次在後台按「儲存發佈」會自動建立，ID 填進下面這行後客戶端就會讀它。
  var GIST_OWNER = 'leoliaoinfo-cpu';
  var GIST_ID = '';
  var edit = /[?&]edit(=|&|$)/.test(location.search);
  var groups = DEFAULT;

  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(function () { t.style.display = 'none'; }, 4000); }
  function cfg() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }

  // 清理順序檔：去掉不存在的圖、補上漏掉的圖（放最後一區）
  function normalize(g) {
    var seen = {}, out = [];
    (Array.isArray(g) ? g : []).forEach(function (x) {
      if (!x || typeof x.t !== 'string' || !Array.isArray(x.i)) return;
      var items = x.i.filter(function (k) { if (IMGS[k] && !seen[k]) { seen[k] = 1; return true; } return false; });
      out.push({ t: x.t, i: items });
    });
    if (!out.length) out = JSON.parse(JSON.stringify(DEFAULT)), seen = {}, out.forEach(function (x) { x.i.forEach(function (k) { seen[k] = 1; }); });
    var missing = Object.keys(IMGS).filter(function (k) { return !seen[k]; });
    if (missing.length) out[out.length - 1].i = out[out.length - 1].i.concat(missing);
    return out;
  }

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.textContent = html; return e; }

  var NAV_ICON = {};
  var order = []; // 放大瀏覽用：目前畫面上圖片順序

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function render() {
    var root = $('groups'), nav = $('nav');
    root.innerHTML = ''; nav.innerHTML = ''; order = [];
    var shown = 0;
    groups.forEach(function (g, gi) {
      if (!edit && !g.i.length) return;
      shown++;
      var sec = el('section'); sec.id = 'g' + gi;
      if (edit) {
        sec.appendChild(el('h2', '', g.t));
        var grid = el('div', 'grid'); grid.setAttribute('data-g', gi);
        g.i.forEach(function (k) {
          var d = el('div', 'it'); d.setAttribute('data-k', k);
          var im = el('img'); im.src = 'img/' + k + '.jpg'; im.alt = IMGS[k];
          d.appendChild(im); d.appendChild(el('b', '', IMGS[k])); grid.appendChild(d);
        });
        sec.appendChild(grid);
        new Sortable(grid, { group: 'p', animation: 150, delay: 150, delayOnTouchOnly: true, ghostClass: 'sortable-ghost' });
      } else {
        var a = el('a'); a.href = '#g' + gi; a.setAttribute('data-t', 'g' + gi);
        a.appendChild(el('i', '', pad(shown))); a.appendChild(document.createTextNode(g.t)); nav.appendChild(a);
        var sh = el('div', 'sh');
        sh.appendChild(el('span', 'no', pad(shown))); sh.appendChild(el('h2', '', g.t)); sh.appendChild(el('span', 'ct', g.i.length + ' 項'));
        sec.appendChild(sh);
        var list = el('div', 'list');
        g.i.forEach(function (k, n) {
          var idx = order.length; order.push(k);
          var f = el('figure', 'card');
          var ph = el('div', 'ph'); var im = el('img');
          im.src = 'img/' + k + '.jpg'; im.alt = IMGS[k];
          if (SIZE[k]) { im.width = SIZE[k][0]; im.height = SIZE[k][1]; }
          if (idx > 1) im.loading = 'lazy';
          ph.appendChild(im); f.appendChild(ph);
          var cap = el('figcaption'); cap.appendChild(el('span', '', IMGS[k])); var em = el('em'); em.innerHTML = '<svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/></svg>放大'; cap.appendChild(em); f.appendChild(cap);
          list.appendChild(f);
        });
        sec.appendChild(list);
      }
      root.appendChild(sec);
    });
    if (!edit) {
      var t = el('a', ''); t.href = '#tour'; t.setAttribute('data-t', 'tour'); t.textContent = '360 車內'; nav.appendChild(t);
      var c = el('a', 'contact'); c.href = '#contact'; c.setAttribute('data-t', 'contact'); c.textContent = '聯絡我們'; nav.appendChild(c);
      observe();
    }
  }

  // 捲到哪一區，上方快速鍵就亮哪一顆；圖片進入畫面時淡入
  var io1, io2;
  function observe() {
    if (!('IntersectionObserver' in window)) { document.querySelectorAll('figure.card').forEach(function (f) { f.classList.add('in'); }); return; }
    if (io1) io1.disconnect(); if (io2) io2.disconnect();
    io2 = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io2.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('figure.card').forEach(function (f) { io2.observe(f); });
    var secs = Array.prototype.slice.call(document.querySelectorAll('#groups section, #tour, #contact'));
    var setOn = function (id) {
      var navEl = $('nav');
      Array.prototype.forEach.call(navEl.children, function (a) {
        var on = a.getAttribute('data-t') === id;
        a.classList.toggle('on', on);
        if (on) { var l = a.offsetLeft - (navEl.clientWidth - a.offsetWidth) / 2; navEl.scrollTo({ left: l, behavior: 'smooth' }); }
      });
    };
    io1 = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) setOn(e.target.id); });
    }, { rootMargin: '-35% 0px -60% 0px' });
    secs.forEach(function (s) { io1.observe(s); });
    // 頂部標題列（有電話／LINE）或聯絡區在畫面時，收起底部聯絡列（避免重複）
    if (secs[0]) setOn(secs[0].id);
    if (observe.bar) return; observe.bar = 1;
    var seeCta = true, seeContact = false;
    var upd = function () { $('call').classList.toggle('hide', seeCta || seeContact); };
    new IntersectionObserver(function (es) { seeCta = es[0].isIntersecting; upd(); }, { threshold: 0.2 }).observe(document.querySelector('.topbar'));
    new IntersectionObserver(function (es) { seeContact = es[0].isIntersecting; upd(); }, { rootMargin: '0px 0px -40% 0px' }).observe($('contact'));
    upd();
  }


  function collect() {
    var out = [];
    document.querySelectorAll('.grid').forEach(function (grid) {
      var gi = +grid.getAttribute('data-g');
      out.push({ t: groups[gi].t, i: Array.prototype.map.call(grid.children, function (d) { return d.getAttribute('data-k'); }) });
    });
    return out;
  }

  function b64(str) { return btoa(unescape(encodeURIComponent(str))); }

  function save() {
    var c = cfg();
    if (!c.token) { openSettings(); return; }
    var btn = $('save'); btn.disabled = true; btn.textContent = '儲存中…';
    var data = collect();
    var content = JSON.stringify({ groups: data }, null, 1);
    var id = GIST_ID || c.gistId || '';
    var h = { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
    var req = id
      ? fetch('https://api.github.com/gists/' + id, { method: 'PATCH', headers: h, body: JSON.stringify({ files: { 'order.json': { content: content } } }) })
      : fetch('https://api.github.com/gists', { method: 'POST', headers: h, body: JSON.stringify({ description: 'KIA 產品介紹網頁順序', public: true, files: { 'order.json': { content: content } } }) });
    req.then(function (r) {
      if (!r.ok) throw new Error('儲存失敗（' + r.status + '），請確認權杖只勾 gist 且沒過期');
      return r.json();
    }).then(function (g) {
      groups = data;
      if (!id && g && g.id) {
        try { localStorage.setItem(KEY, JSON.stringify({ token: c.token, gistId: g.id })); } catch (e) {}
        window.prompt('第一次儲存完成。請把這串 ID 傳給 Claude，客戶端才會讀到新順序：', g.id);
        toast('已建立。把 ID 傳給 Claude 後即可生效');
      } else {
        toast('已儲存。約 5 分鐘內客戶會看到新順序');
      }
    }).catch(function (e) { toast(e.message || '儲存失敗'); })
      .then(function () { btn.disabled = false; btn.textContent = '儲存發佈'; });
  }

  function openSettings() { var c = cfg(); $('f-token').value = c.token || ''; $('f-gist').textContent = GIST_ID || c.gistId || '（尚未建立，第一次儲存時自動產生）'; $('set').style.display = 'flex'; }

  if (edit) {
    document.body.classList.add('edit');
    $('save').onclick = save;
    $('copy').onclick = function () {
      var txt = JSON.stringify({ groups: collect() });
      var done = function () { toast('已複製順序，貼給 Claude 就會更新'); };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { window.prompt('長按全選複製', txt); });
      else window.prompt('長按全選複製', txt);
    };
    $('cfg').onclick = openSettings;
    $('exit').onclick = function () { location.href = location.pathname; };
    $('f-no').onclick = function () { $('set').style.display = 'none'; };
    $('f-ok').onclick = function () {
      var old = cfg();
      try { localStorage.setItem(KEY, JSON.stringify({ token: $('f-token').value.trim(), gistId: old.gistId || '' })); } catch (e) {}
      $('set').style.display = 'none'; toast('設定已存，再按一次「儲存發佈」');
    };
  } else {
    // 不提供放大瀏覽（使用者決定）
  }

  function getJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function loadOrder() {
    var id = GIST_ID || (cfg().gistId || '');
    var t = Date.now();
    var chain = Promise.resolve(null);
    if (id) {
      chain = getJson('https://gist.githubusercontent.com/' + GIST_OWNER + '/' + id + '/raw/order.json?t=' + t)
        .then(function (d) {
          if (d) return d;
          return fetch('https://api.github.com/gists/' + id, { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (g) { try { return g && g.files && g.files['order.json'] ? JSON.parse(g.files['order.json'].content) : null; } catch (e) { return null; } })
            .catch(function () { return null; });
        });
    }
    return chain.then(function (d) { return d || getJson('order.json?t=' + t); });
  }

  // 360 度看車內（Pannellum）；新增全景＝在 PANOS 加一行、圖檔放 img/
  var PANOS = [
    { t: '大單廂', f: 'img/pano-cab.jpg' },
    { t: '雙廂前座', f: 'img/pano-double-front.jpg' },
    { t: '雙廂後座', f: 'img/pano-double-rear.jpg' }
  ];
  if (window.pannellum && $('pano') && !edit) {
    var pv = null, tabs = $('panotabs');
    var showPano = function (i) {
      if (pv) pv.destroy();
      pv = window.pannellum.viewer('pano', { type: 'equirectangular', panorama: PANOS[i].f, autoLoad: true, showControls: true, showFullscreenCtrl: true, hfov: 100, minHfov: 50, maxHfov: 120, compass: false });
      Array.prototype.forEach.call(tabs.children, function (b, k) { b.classList.toggle('on', k === i); });
    };
    PANOS.forEach(function (p, i) { var b = el('button', ''); b.type = 'button'; b.textContent = p.t; b.onclick = function () { showPano(i); }; tabs.appendChild(b); });
    if (PANOS.length < 2) tabs.style.display = 'none';
    showPano(0);
  }

  render();
  loadOrder().then(function (d) { if (d && d.groups) { groups = normalize(d.groups); render(); } });
})();

(function () {
  if (/[?&]edit(=|&|$)/.test(location.search)) return;
  var lb = document.getElementById('lb'); if (!lb) return;
  var im = document.getElementById('lb-i'), ti = document.getElementById('lb-t'), list = [], cur = 0;
  function show(n) { cur = (n + list.length) % list.length; im.src = list[cur].src; im.alt = list[cur].alt; ti.textContent = list[cur].alt + '（' + (cur + 1) + '/' + list.length + '）'; }
  function close() { lb.style.display = 'none'; document.body.style.overflow = ''; }
  document.addEventListener('click', function (e) {
    var ph = e.target.closest && e.target.closest('figure.card .ph'); if (!ph) return;
    list = [].slice.call(document.querySelectorAll('figure.card .ph img'));
    show(list.indexOf(ph.querySelector('img')));
    lb.style.display = 'flex'; document.body.style.overflow = 'hidden';
  });
  document.getElementById('lb-x').onclick = close;
  document.getElementById('lb-p').onclick = function () { show(cur - 1); };
  document.getElementById('lb-n').onclick = function () { show(cur + 1); };
  document.addEventListener('keydown', function (e) { if (lb.style.display !== 'flex') return; if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });
})();

// ===== 價目表（2027 卡旺車價，單位：萬；一張表看完，不用點）=====
(function () {
  var root = document.getElementById('pt'); if (!root) return;
  var CABS = [['single', '單廂', '三人座'], ['large', '大單廂', '三人座'], ['double', '雙廂', '六人座']];
  var P = {
    single: { '2wd-m': 81.8, '2wd-a': 85.8, '4wd': 97.8 },
    large: { '2wd-m': 84.8, '2wd-a': 88.8 },
    double: { '2wd-m': 98.8, '2wd-a': 103.8, '4wd': 107.8 }
  };
  function cell(v) { return v ? '<td><b>' + v.toFixed(1) + '<i>萬</i></b></td>' : '<td class="na">無此配置</td>'; }
  var h = '<div class="sh"><h2>2027 全車系價格</h2></div><table><thead><tr><th>車廂</th><th>2WD<small>手排六速</small></th><th>2WD<small>自排五速</small></th><th>4WD<small>四輪傳動</small></th></tr></thead><tbody>';
  CABS.forEach(function (c) { var p = P[c[0]]; h += '<tr><th>' + c[1] + '<small>' + c[2] + '</small></th>' + cell(p['2wd-m']) + cell(p['2wd-a']) + cell(p['4wd']) + '</tr>'; });
  h += '</tbody></table><p class="fine">以上為正式售價（單位：萬元），實際內容與優惠依現場報價為準</p>';
  if (window.QD) h += '<button type="button" class="qbtn" data-open-quote>自己配看看<small>勾選車型與配件，複製詢價文字傳給我</small></button>';
  root.innerHTML = h;
})();

// ===== 自己配看看：勾選車型與配件，複製詢價文字（只有原價，沒有成本與優惠）=====
(function () {
  var D = window.QD; if (!D || /[?&]edit\b/.test(location.search)) return;
  var LINE = 'https://line.me/ti/p/Mrn4VCwGTv';
  var byId = {}; D.addons.forEach(function (a) { byId[a.id] = a; });
  var st = { model: '', picked: {}, q: '' }; // picked[id] = { qty, opt: {label: value} }
  function money(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ','); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function groupsOf(a) { return a.choiceGroups ? a.choiceGroups : (a.choices ? [{ label: a.choiceLabel || '規格', choices: a.choices }] : []); }
  function parents(a) { return [a.parentId].concat(a.parentIds || []).filter(Boolean); }
  function inc(id, seen) { seen = seen || {}; var a = byId[id]; if (!a || !a.includes) return []; var r = []; a.includes.forEach(function (x) { if (seen[x]) return; seen[x] = 1; r.push(x); r = r.concat(inc(x, seen)); }); return r; }
  function hasPrice(a) { return !a.pendingPrice && Number(a.price) > 0; }
  // 被鎖住的項目：已選套裝內含、或與已選項目重疊
  function locks() {
    var L = {};
    Object.keys(st.picked).forEach(function (id) {
      var a = byId[id]; if (!a) return;
      inc(id).forEach(function (x) { if (!L[x]) L[x] = '已包含在「' + a.name + '」'; });
      [id].concat(inc(id)).forEach(function (h) { ((byId[h] || {}).locks || []).forEach(function (x) { if (!L[x]) L[x] = '與「' + a.name + '」重疊'; }); });
    });
    return L;
  }
  function visible(a) { var p = parents(a); return !p.length || p.some(function (x) { return st.picked[x]; }); }
  function prune() { // 上層取消 → 下層一起拿掉；被鎖住的拿掉
    var changed = true;
    while (changed) { changed = false; var L = locks();
      Object.keys(st.picked).forEach(function (id) { var a = byId[id]; if (!a || !visible(a) || L[id]) { delete st.picked[id]; changed = true; } }); }
  }
  function missing(id) { var a = byId[id], p = st.picked[id]; return groupsOf(a).filter(function (g) { return !p.opt[g.label]; }).map(function (g) { return g.label; }); }
  function total() {
    var m = D.models.filter(function (x) { return x.id === st.model; })[0], t = m ? m.price : 0;
    Object.keys(st.picked).forEach(function (id) { var a = byId[id]; if (hasPrice(a)) t += a.price * (st.picked[id].qty || 1); });
    return t;
  }
  var root = document.createElement('div'); root.id = 'qz'; document.body.appendChild(root);
  var tm = document.createElement('div'); tm.id = 'qt'; document.body.appendChild(tm);
  function row(a, L) {
    var p = st.picked[a.id], lock = L[a.id], child = parents(a).length;
    var h = '<div class="ad' + (child ? ' child' : '') + (lock ? ' lock' : '') + '"><label><input type="checkbox" data-pick="' + a.id + '"' + (p ? ' checked' : '') + (lock ? ' disabled' : '') + '>';
    h += '<span class="nm">' + (child ? '↳ ' : '') + esc(a.name) + (a.desc ? '<small>' + esc(a.desc) + '</small>' : '') + '</span>';
    h += hasPrice(a) ? '<span class="pr">' + money(a.price) + '</span>' : '<span class="pr ask">另詢價</span>';
    h += '</label>';
    if (lock) h += '<span class="lk">' + esc(lock) + '</span>';
    if (p) {
      groupsOf(a).forEach(function (g) {
        h += '<div class="ch"><p' + (p.opt[g.label] ? '' : ' class="need"') + '>' + esc(g.label) + (p.opt[g.label] ? '' : '（請選一個）') + '</p>' + g.choices.map(function (c) {
          return '<button type="button"' + (p.opt[g.label] === c ? ' class="on"' : '') + ' data-opt="' + a.id + '" data-g="' + esc(g.label) + '" data-v="' + esc(c) + '">' + esc(c) + '</button>';
        }).join('') + '</div>';
      });
      if (a.allowQuantity) h += '<div class="qty">數量 <button type="button" data-qty="' + a.id + '" data-d="-1">−</button><b>' + p.qty + '</b><button type="button" data-qty="' + a.id + '" data-d="1">＋</button></div>';
    }
    return h + '</div>';
  }
  var openCats = {};
  function render(keepScroll) {
    var body = root.querySelector('.qb'), top = body ? body.scrollTop : 0;
    var L = locks(), q = st.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var h = '<div class="qh"><div><b>自己配看看</b><small>以下皆為原價，實際優惠請洽業務</small></div><button type="button" class="qx" data-close aria-label="關閉">✕</button></div><div class="qb"><div class="qin">';
    h += '<h3>① 選車型</h3><div class="models">' + D.models.map(function (m) {
      return '<button type="button"' + (st.model === m.id ? ' class="on"' : '') + ' data-model="' + m.id + '">' + esc(m.name) + '<span>' + money(m.price) + ' 元</span></button>';
    }).join('') + '</div>';
    h += '<h3>② 勾選配件</h3><input class="srch" type="search" placeholder="搜尋配件，例如：帆布、尾門、安卓" value="' + esc(st.q) + '" data-q>';
    D.cats.forEach(function (cat) {
      var list = D.addons.filter(function (a) { return a.cat === cat && visible(a); });
      if (q.length) list = list.filter(function (a) { var s = (cat + ' ' + a.name + ' ' + (a.desc || '')).toLowerCase(); return q.every(function (t) { return s.indexOf(t) >= 0; }); });
      if (!list.length) return;
      // 下層（加購）緊接在上層後面
      var tops = list.filter(function (a) { return !parents(a).length; }), ordered = [];
      tops.forEach(function (a) { ordered.push(a); list.forEach(function (c) { if (parents(c).indexOf(a.id) >= 0) ordered.push(c); }); });
      list.forEach(function (c) { if (ordered.indexOf(c) < 0) ordered.push(c); });
      var n = ordered.filter(function (a) { return st.picked[a.id]; }).length;
      h += '<details data-cat="' + esc(cat) + '"' + (q.length || openCats[cat] ? ' open' : '') + '><summary>' + esc(cat) + (n ? '<em>' + n + '</em>' : '') + '</summary>' + ordered.map(function (a) { return row(a, L); }).join('') + '</details>';
    });
    h += '</div></div>';
    var n = Object.keys(st.picked).length;
    h += '<div class="qf"><div class="tt">' + (st.model ? '' : '還沒選車型・') + '已選配件 ' + n + ' 項<b>原價合計 ' + money(total()) + ' 元</b></div><button type="button" data-copy' + (st.model || n ? '' : ' disabled') + '>複製詢價文字</button></div>';
    root.innerHTML = h;
    if (keepScroll) root.querySelector('.qb').scrollTop = top;
  }
  function text() {
    var m = D.models.filter(function (x) { return x.id === st.model; })[0];
    var t = '您好，我在網站上配了以下內容，想詢問價格：\n\n';
    if (m) t += '2027 年式 KIA 卡旺 K2500\n' + m.name + '：' + money(m.price) + ' 元\n';
    var ids = D.addons.filter(function (a) { return st.picked[a.id]; }).sort(function (x, y) { return D.cats.indexOf(x.cat) - D.cats.indexOf(y.cat); }), ask = 0;
    if (ids.length) {
      t += '\n【選購配件】\n';
      ids.forEach(function (a) {
        var p = st.picked[a.id], qty = p.qty || 1, name = a.name + (qty > 1 ? ' ×' + qty : '');
        t += '・' + name + '：' + (hasPrice(a) ? money(a.price * qty) + ' 元' : '另詢價') + '\n';
        groupsOf(a).forEach(function (g) { if (p.opt[g.label]) t += '　' + g.label + '：' + p.opt[g.label] + '\n'; });
        if (!hasPrice(a)) ask++;
      });
    }
    t += '\n原價合計：' + money(total()) + ' 元' + (ask ? '（另有 ' + ask + ' 項需詢價）' : '') + '\n（以上為網站原價，實際優惠請洽業務）';
    return t;
  }
  function openText() {
    var miss = Object.keys(st.picked).filter(function (id) { return missing(id).length; });
    if (miss.length) { alertMiss(miss); return; }
    tm.innerHTML = '<div class="bx"><b>詢價文字</b><p>複製後貼到 LINE 傳給我，我再幫你算優惠。</p><textarea readonly>' + esc(text()) + '</textarea><div class="row"><button type="button" class="g" data-tclose>返回</button><button type="button" data-tcopy>複製文字</button><a href="' + LINE + '" target="_blank" rel="noopener">開 LINE 傳給我</a></div></div>';
    tm.classList.add('open');
  }
  function alertMiss(ids) {
    var a = byId[ids[0]]; openCats[a.cat] = true; render(true);
    var el = root.querySelector('[data-pick="' + ids[0] + '"]'); if (el) el.closest('.ad').scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('「' + a.name + '」還沒選' + missing(ids[0]).join('、'));
  }
  function toast(s) { var t = document.getElementById('toast'); if (!t) return; t.textContent = s; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { t.style.display = 'none'; }, 2400); }
  function copy(s) {
    function done() { toast('已複製，貼到 LINE 傳給我就可以了'); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(s).then(done, fallback); else fallback();
    function fallback() { var ta = tm.querySelector('textarea'); ta.removeAttribute('readonly'); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('請長按文字全選複製'); } ta.setAttribute('readonly', ''); }
  }
  document.addEventListener('click', function (e) { if (e.target.closest('[data-open-quote]')) { render(); root.classList.add('open'); document.body.style.overflow = 'hidden'; } });
  root.addEventListener('toggle', function (e) { if (e.target.tagName === 'DETAILS' && !st.q) openCats[e.target.dataset.cat] = e.target.open; }, true);
  root.addEventListener('input', function (e) { if (e.target.dataset.q === undefined) return; st.q = e.target.value; render(true); var s = root.querySelector('[data-q]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
  root.addEventListener('change', function (e) {
    var id = e.target.dataset.pick; if (!id) return;
    if (e.target.checked) { var a = byId[id]; if (a.group) D.addons.forEach(function (x) { if (x.group === a.group && x.id !== id) delete st.picked[x.id]; }); st.picked[id] = { qty: 1, opt: {} }; }
    else delete st.picked[id];
    prune(); render(true);
  });
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close !== undefined) { root.classList.remove('open'); document.body.style.overflow = ''; return; }
    if (b.dataset.model) { st.model = st.model === b.dataset.model ? '' : b.dataset.model; render(true); return; }
    if (b.dataset.opt) { st.picked[b.dataset.opt].opt[b.dataset.g] = b.dataset.v; render(true); return; }
    if (b.dataset.qty) { var p = st.picked[b.dataset.qty]; p.qty = Math.max(1, Math.min(99, p.qty + Number(b.dataset.d))); render(true); return; }
    if (b.dataset.copy !== undefined) openText();
  });
  tm.addEventListener('click', function (e) {
    if (e.target === tm || e.target.closest('[data-tclose]')) { tm.classList.remove('open'); return; }
    if (e.target.closest('[data-tcopy]')) copy(text());
  });
})();
