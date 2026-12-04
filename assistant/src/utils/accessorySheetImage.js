// 配件報價單輸出圖片：和選配表一樣直接用 Canvas 依座標畫（每台裝置畫出來都一樣整齊）。
// 畫面編輯版（AccessorySheet.jsx 的 Paper）是另一份獨立程式，改紙本格式時兩邊都要改。
import { text, width, checkbox, fillLine, wrapLines, roundRect } from './optionSheetImage.js';
import { normalizeAccessorySheet, normalizeAccessoryLayout, splitColumns, accessoryTotal } from './accessorySheet.js';

const INK = '#1b1b1b';
const BLUE = '#1d3fa8';
const FONT = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
const W = 800;
const PAD = 16;
const ROW_H = 34;
const GAP = 8;

const money = (n) => (Number(n) ? Math.round(Number(n)).toLocaleString('zh-TW') : '');

export function renderAccessorySheetCanvas({ sheet: rawSheet, layout: rawLayout, scale = 2 }) {
  const sheet = normalizeAccessorySheet(rawSheet);
  const layout = normalizeAccessoryLayout(rawLayout);
  const items = [...layout.items, ...sheet.extra.map((x) => ({ id: x.id, label: x.label, options: [], extra: true }))];
  const [leftItems, rightItems] = splitColumns(items);
  const rowCount = Math.max(leftItems.length, rightItems.length);
  const probe = document.createElement('canvas').getContext('2d');
  // 紙本表頭的「備註」只有一行：第一行寫在表頭，其餘（依報價帶不進格子的項目等）接在表格下面
  const [headNote, ...restNote] = String(sheet.note || '').split('\n');
  const noteLines = restNote.length ? wrapLines(probe, restNote.join('\n'), W - PAD * 2 - 90, 14) : [];
  const noteRows = noteLines.length;

  const TITLE_H = 44;
  const HEAD_H = 3 * 38;
  const TH_H = 30;
  const bodyH = rowCount * ROW_H;
  const FOOT_H = 56;
  const NOTE_H = noteRows ? 20 + noteRows * 24 : 0;
  const H = PAD + TITLE_H + 12 + HEAD_H + 10 + TH_H + bodyH + 12 + NOTE_H + FOOT_H + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);

  let y = PAD;
  // 標題列（深色底、白字）
  ctx.fillStyle = '#34343a';
  ctx.fillRect(PAD, y, W - PAD * 2, TITLE_H);
  text(ctx, '配件報價單', W / 2, y + TITLE_H / 2, { size: 22, weight: 900, color: '#fff', align: 'center' });
  y += TITLE_H + 12;

  // 基本資料（兩欄三列）
  const innerW = W - PAD * 2;
  const midX = PAD + innerW / 2;
  const lab = (label, x, cy) => text(ctx, label, x, cy, { size: 16, weight: 800 });
  const f = (label, value, x1, x2, cy) => {
    lab(label, x1, cy);
    fillLine(ctx, x1 + width(ctx, label, 16, 800) + 6, x2, cy, value, 15);
  };
  ctx.fillStyle = '#ececef';
  ctx.fillRect(PAD, y, innerW, HEAD_H);
  ctx.strokeStyle = '#cfcfd4'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(PAD, y + i * 38); ctx.lineTo(W - PAD, y + i * 38); ctx.stroke(); }
  const c1 = y + 19; const c2 = y + 57; const c3 = y + 95;
  f('車主姓名：', sheet.owner, PAD + 12, midX - 14, c1);
  f('居住縣市：', sheet.city, midX + 12, W - PAD - 12, c1);
  checkbox(ctx, PAD + 12, c2, sheet.kawang, 20); text(ctx, '卡旺', PAD + 40, c2, { size: 16, weight: 800 });
  checkbox(ctx, PAD + 120, c2, sheet.xiaoba, 20); text(ctx, '小霸王', PAD + 148, c2, { size: 16, weight: 800 });
  f('安裝日期：', sheet.date, midX + 12, W - PAD - 12, c2);
  f('車牌號碼：', sheet.plate, PAD + 12, midX - 14, c3);
  f('備註：', headNote, midX + 12, W - PAD - 12, c3);
  y += HEAD_H + 10;

  // 表格
  const colW = innerW / 2;
  const cbX = 10; const labelW = 190; const noteW = 96;
  [0, 1].forEach((col) => {
    const x0 = PAD + col * colW;
    text(ctx, '安裝品項', x0 + cbX + 40, y + TH_H / 2, { size: 12, weight: 800, color: '#555' });
    text(ctx, '備註', x0 + cbX + 28 + labelW + 30, y + TH_H / 2, { size: 12, weight: 800, color: '#555' });
    text(ctx, '價錢', x0 + colW - 40, y + TH_H / 2, { size: 12, weight: 800, color: '#555' });
  });
  y += TH_H;
  const top = y;
  [leftItems, rightItems].forEach((list, col) => {
    const x0 = PAD + col * colW;
    list.forEach((it, i) => {
      const cy = top + i * ROW_H + ROW_H / 2;
      const r = it.extra ? sheet.extra.find((x) => x.id === it.id) : sheet.rows[it.id];
      const row = r || { on: false, note: '', price: '', opts: [] };
      checkbox(ctx, x0 + cbX, cy, row.on, 20);
      const hasOpts = it.options.length > 0;
      const hasNote = !!row.note;
      const labelX = x0 + cbX + 28;
      const noteX = labelX + labelW + 2;
      const both = hasOpts && hasNote; // 有小方框又有備註：方框接在品名後面，備註留在備註欄
      const lw = hasNote && !hasOpts ? labelW : both ? labelW : hasOpts ? labelW : labelW + noteW;
      text(ctx, it.label, labelX, cy, { size: 14, weight: 700, maxWidth: lw - 4 });
      let nx = both ? labelX + Math.min(width(ctx, it.label, 14, 700), lw - 4) + 8 : noteX;
      if (hasOpts) {
        it.options.forEach((o) => {
          checkbox(ctx, nx, cy, row.opts.includes(o), 14);
          text(ctx, o, nx + 17, cy, { size: 12, weight: 700 });
          nx += 17 + width(ctx, o, 12, 700) + 8;
        });
      }
      if (hasNote) text(ctx, row.note, both ? Math.max(noteX, nx) : noteX, cy, { size: 12, weight: 600, color: BLUE, maxWidth: x0 + colW - 70 - (both ? Math.max(noteX, nx) : noteX) });
      const p = money(row.price);
      if (p) text(ctx, p, x0 + colW - 8, cy, { size: 14, weight: 700, color: BLUE, align: 'right' });
    });
  });
  // 表格線
  ctx.strokeStyle = '#c9c9ce'; ctx.lineWidth = 1;
  for (let i = 0; i <= rowCount; i++) { ctx.beginPath(); ctx.moveTo(PAD, top + i * ROW_H); ctx.lineTo(W - PAD, top + i * ROW_H); ctx.stroke(); }
  [PAD, PAD + colW, W - PAD].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, top - TH_H); ctx.lineTo(x, top + rowCount * ROW_H); ctx.stroke(); });
  y = top + bodyH + 12;

  // 備註（整張表的文字備註，含依報價帶不進格子的項目）
  if (noteRows) {
    text(ctx, '備註', PAD, y + 12, { size: 15, weight: 800 });
    noteLines.forEach((line, i) => text(ctx, line, PAD + 50, y + 12 + i * 24, { size: 14, weight: 600, color: BLUE }));
  }
  y += NOTE_H;

  // 簽名／總計
  ctx.fillStyle = '#ececef';
  ctx.fillRect(PAD, y + 8, 300, 36);
  text(ctx, '簽名：', PAD + 10, y + 26, { size: 15, weight: 800 });
  if (sheet.signature) text(ctx, sheet.signature, PAD + 66, y + 26, { size: 15, weight: 700, color: BLUE, maxWidth: 220 });
  ctx.fillStyle = '#ececef';
  ctx.fillRect(W - PAD - 280, y + 8, 280, 36);
  text(ctx, '總計：', W - PAD - 270, y + 26, { size: 15, weight: 800 });
  const total = accessoryTotal(sheet);
  if (total) text(ctx, `${total.toLocaleString('zh-TW')} 元`, W - PAD - 10, y + 26, { size: 17, weight: 900, color: BLUE, align: 'right' });
  void roundRect; void FONT; void INK;
  return canvas;
}
