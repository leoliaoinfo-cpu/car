// 報價配件的搭配規則（使用者 2026-12-08）：加了尾門，就必須選「彈簧鋼板（葉片彈簧）／抗震優力膠／強化支撐彈簧」其中一項。
// 沒選不能儲存、出圖、複製 LINE 文字（和規格沒選一樣擋在 QuoteModal 的 confirmAddonReview）。

export const TAILGATE_INCLUDED_IDS = ['qa-tailgate-step', 'qa-tailgate-remote'];
export const TAILGATE_INCLUDED_TEXT = '含遙控及腳踏收合';
export const TAILGATE_SUPPORT_IDS = ['qa-spring', 'qa-block', 'qa-leaf'];
const SUPPORT_NAME = /彈簧鋼板|葉片彈簧|優力膠|支撐彈簧/;
const TAILGATE_ID = /^qa-tailgate-(?:\d|double-fold-)/; // 升降尾門各尺寸、雙折尾門（油壓缸、腳踏、遙控不算）
const TAILGATE_NAME = /升降尾門|雙折尾門/;
const TAILGATE_PART = /油壓缸|腳踏|遙控/;

function isTailgate(item) {
  if (TAILGATE_ID.test(String(item?.catalogId || ''))) return true;
  const name = String(item?.name || '');
  return !item?.catalogId && TAILGATE_NAME.test(name) && !TAILGATE_PART.test(name);
}

function isSupport(item, addons) {
  if (TAILGATE_SUPPORT_IDS.includes(item?.catalogId)) return true;
  if (SUPPORT_NAME.test(String(item?.name || ''))) return true;
  const addon = (addons || []).find((a) => a.id === item?.catalogId);
  return (addon?.includes || []).some((id) => TAILGATE_SUPPORT_IDS.includes(id));
}

/** 回傳要提醒的文字；沒問題回空字串。items＝報價已選項目，addons＝報價選單配件（拿名稱、看套裝內含）。 */
export function tailgateSupportMissing(items = [], addons = []) {
  const list = (items || []).filter((item) => String(item?.name || '').trim());
  if (!list.some(isTailgate)) return '';
  if (list.some((item) => isSupport(item, addons))) return '';
  const names = TAILGATE_SUPPORT_IDS.map((id) => (addons || []).find((a) => a.id === id)?.name).filter(Boolean);
  return `加了尾門，必須再選「${(names.length ? names : ['彈簧鋼板', '抗震優力膠', '強化支撐彈簧']).join('／')}」其中一項（在「底盤強化」）。`;
}
