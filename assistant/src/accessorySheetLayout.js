// 配件報價單的「表單格式」（有哪些品項、各品項的小選項）：存在 settings 的 accessorySheetLayout 列，隨雲端同步。
// 預設格式只留在記憶體，使用者真的改過才寫進資料庫（避免新裝置的預設值蓋掉大家的設定）。
import { db } from './db';
import { DEFAULT_ACCESSORY_LAYOUT, normalizeAccessoryLayout } from './utils/accessorySheet.js';

const KEY = 'accessorySheetLayout';

export async function loadAccessorySheetLayout() {
  const row = await db.get('settings', KEY).catch(() => null);
  return Array.isArray(row?.items) ? normalizeAccessoryLayout(row) : DEFAULT_ACCESSORY_LAYOUT;
}

export async function saveAccessorySheetLayout(layout) {
  const clean = normalizeAccessoryLayout(layout);
  await db.put('settings', { key: KEY, items: clean.items, updatedAt: new Date().toISOString() });
  return clean;
}

export async function resetAccessorySheetLayout() {
  // 還原成預設：寫入預設內容（不刪除，避免同步時被別台的舊設定蓋回來）
  return saveAccessorySheetLayout(DEFAULT_ACCESSORY_LAYOUT);
}
