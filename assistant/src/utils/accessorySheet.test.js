import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ACCESSORY_LAYOUT, normalizeAccessoryLayout, normalizeAccessorySheet, accessoryTotal,
  splitColumns, prefillAccessoryFromQuote, accessorySheetHasContent, emptyAccessorySheet,
} from './accessorySheet.js';

test('總計只算有勾的品項，含自訂欄位', () => {
  const s = normalizeAccessorySheet({ rows: { a: { on: true, price: '1,000' }, b: { on: false, price: '500' } }, extra: [{ id: 'x', label: '自訂', on: true, price: '300' }] });
  assert.equal(accessoryTotal(s), 1300);
});
test('版面：空名稱丟掉、壞資料用預設、左右拆半', () => {
  assert.equal(normalizeAccessoryLayout(null), DEFAULT_ACCESSORY_LAYOUT);
  assert.equal(normalizeAccessoryLayout({ items: [{ id: 'a', label: ' ' }, { id: 'a', label: 'X' }, { id: 'a', label: 'Y' }] }).items.length, 2);
  const [l, r] = splitColumns([1, 2, 3, 4, 5]);
  assert.deepEqual([l.length, r.length], [3, 2]);
});
test('依報價帶入：四錄9吋、環景、升級改12.3、對不到的進備註', () => {
  const q = { note: '週末交車', items: [
    { name: '安卓四錄', price: 33800, optionValue: '影像系統：四錄' },
    { name: '安全科技版升級：9吋改 12.3吋安卓四錄旗艦機（補價差）', price: 9800 },
    { name: '怪東西', price: 100 },
  ] };
  const { sheet, unmatched } = prefillAccessoryFromQuote(emptyAccessorySheet(), q);
  assert.equal(sheet.rows['android-4rec'].on, true);
  assert.deepEqual(sheet.rows['android-4rec'].opts, ['12.3']);
  assert.equal(unmatched.length, 2);
  assert.match(sheet.note, /怪東西/);
  assert.match(sheet.note, /週末交車/);
  const env = prefillAccessoryFromQuote(emptyAccessorySheet(), { items: [{ name: '9吋安卓機＋四錄／環景', price: 1, optionValue: '影像系統：環景' }] });
  assert.equal(env.sheet.rows['android-360'].on, true);
});
test('有無內容判斷', () => {
  assert.equal(accessorySheetHasContent(undefined), false);
  assert.equal(accessorySheetHasContent({ plate: 'ABC' }), true);
});
