import { useState, useEffect, useRef } from 'react';
import { saveQuoteWip, clearQuoteWip } from '../../utils/quoteWip';
import { quoteCopyPricingSeed } from '../../utils/quotes';
import html2canvas from 'html2canvas';
import { db } from '../../db';
import { generateId, formatMoney, formatChineseTwd, calcMonthlyPayment, canonicalAddonCategories, bundledAddonIds, removeBundledQuoteItems, findDuplicateClient, QUOTE_ADDON_CATS, QUOTE_ADDON_SECTIONS, DEFAULT_LOAN_TERMS, resolveLoanTerms } from '../../utils/crm';
import { useApp } from '../../context';
import dayjs from 'dayjs';
import { Field, ConfirmDeleteButton, ChipSelect } from '../ui';
import ChoicePicker from './ChoicePicker';
import { catalogAddonFitWarning } from '../../utils/addonFit';
import { isPaintCombo, isPaintSelection, paintComboCab, PAINT_LEGACY_UPGRADES } from '../../utils/paintCombos';
import { applyQuoteVehicle, planQuoteModelChange, quoteAddonConflicts, quoteFitVariant } from '../../utils/quoteModelChange';
import { choiceGroupsOf, hasChoices, isChoiceComplete, choiceLabelOf, missingChoiceLabels } from '../../utils/choices';
import { tailgateSupportMissing, TAILGATE_INCLUDED_TEXT } from '../../utils/addonRules';
import { autoBundle, addPackageGifts } from '../../utils/autoBundle';
import ProductCatalog from '../catalog/ProductCatalog';
import {
  buildPricingRecord, calculateQuoteTotals, includedQuoteItems, mergeQuoteDiscounts, normalizeDiscount, normalizeQuoteItems,
  synchronizeQuoteDiscounts,
} from '../../utils/pricing';
import { buildQuoteMessage, DEFAULT_QUOTE_MODEL_YEAR, quoteBenefits } from '../../utils/quoteText';
import { addonHeightImpact, calculateHeightCapacity } from '../../utils/reception';

/** 依類別分組配件，照 QUOTE_ADDON_CATS 順序排列（未知類別歸「其他」放最後）；
 *  每組內金額由高到低排序 */
function groupAddonsByCat(addons, categoryOrder = QUOTE_ADDON_CATS) {
  const map = new Map();
  for (const a of addons) {
    const cat = a.cat || '其他';
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat).push(a);
  }
  for (const list of map.values()) list.sort((x, y) => {
    if (!!x.pendingPrice !== !!y.pendingPrice) return x.pendingPrice ? -1 : 1;
    if (isPaintCombo(x.id) && isPaintCombo(y.id)) return (Number(x.price) || 0) - (Number(y.price) || 0);
    return (Number(y.price) || 0) - (Number(x.price) || 0);
  });
  const ordered = [];
  for (const cat of categoryOrder) if (map.has(cat)) { ordered.push([cat, map.get(cat)]); map.delete(cat); }
  for (const [cat, list] of map) ordered.push([cat, list]); // 剩下未列在順序中的
  return ordered;
}

function groupAddonSections(groups, aliases = {}) {
  const categoryToSection = new Map();
  for (const section of QUOTE_ADDON_SECTIONS) {
    for (const category of section.categories) categoryToSection.set(aliases[category] || category, section);
  }
  const emitted = new Set();
  const result = [];
  for (const group of groups) {
    const section = categoryToSection.get(group[0]);
    if (!section) {
      result.push({ key: group[0], label: group[0], nested: false, groups: [group] });
      continue;
    }
    if (emitted.has(section.key)) continue;
    emitted.add(section.key);
    const categories = new Set(section.categories.map((category) => aliases[category] || category));
    result.push({
      key: section.key,
      label: section.label,
      nested: true,
      groups: groups.filter(([category]) => categories.has(category)),
    });
  }
  return result;
}

function sortQuoteRows(rows) {
  return [...rows].sort((a, b) => {
    if (!!a.pending !== !!b.pending) return a.pending ? -1 : 1;
    return (Number(b.price) || 0) - (Number(a.price) || 0);
  });
}

function splitQuoteItemName(name) {
  const text = String(name || '').trim();
  const match = text.match(/^(.+?)\s*([（(].+[）)])$/);
  if (!match) return { main: text, detail: '' };
  const detailText = match[2].slice(1, -1);
  if (detailText.length < 9 && !/[\/／…]/.test(detailText)) return { main: text, detail: '' };
  return { main: match[1].trim(), detail: match[2] };
}

// 類別顏色（視覺區分，莫蘭迪色）
const CAT_COLORS_Q = ['#bf8a5e', '#7d9b76', '#7291a8', '#9382a5', '#6f9a9c', '#b58a96', '#9a9a6f', '#8f7a68', '#a99760', '#b26b6b'];
function catColor(cat) {
  let h = 0;
  for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
  return CAT_COLORS_Q[h % CAT_COLORS_Q.length];
}

function warrantyText(addon) {
  const months = Number(addon?.warrantyMonths);
  if (!Number.isFinite(months) || months <= 0) return '';
  return `保固 ${months % 12 === 0 ? `${months / 12} 年` : `${months} 個月`}`;
}

function withWarrantyDescription(addon, description = '', includedTailgateAccessories = false) {
  const fallback = addon?.tailgateAccessoriesIncluded && !includedTailgateAccessories
    ? String(addon.desc || '').replace(`；${TAILGATE_INCLUDED_TEXT}`, '').replace(TAILGATE_INCLUDED_TEXT, '')
    : addon?.desc || '';
  const base = String(description || fallback).trim();
  const warranty = warrantyText(addon);
  if (!warranty || /保固/u.test(base)) return base;
  return [base, warranty].filter(Boolean).join('；');
}

const HEIGHT_BODY_CATEGORIES = new Set(['帆布', '客製帆布', '升降帆布', '冷凍冷藏箱', '電動歐翼', '露營箱體']);

function isHeightBodyAddon(addon, item) {
  return HEIGHT_BODY_CATEGORIES.has(addon?.cat)
    || /(帆布|冷凍冷藏箱|電動歐翼|露營箱體)/u.test(String(item?.name || ''));
}

function presetBodyHeight(addon, config) {
  const id = String(addon?.id || '');
  if (!id.startsWith('qa-canvas-')) return null;
  if (id.endsWith('-raised')) return Number(config?.canvasRaisedCm) || null;
  if (id.endsWith('-standard')) return Number(config?.canvasStandardCm) || null;
  if (id.endsWith('-lowered')) return Number(config?.canvasLoweredCm) || null;
  return null;
}

function QuoteHeightMetric({ label, value, emphasis = false }) {
  return <div className={`rounded-lg p-2.5 text-center ${emphasis ? 'bg-accent/10' : 'bg-s2'}`}>
    <p className="text-[9px] text-ink-3">{label}</p>
    <p className={`mt-1 text-xs font-bold ${emphasis ? 'text-accent' : 'text-ink'}`}>{value}</p>
  </div>;
}

const PACKAGE_ADDON_IDS = new Set([
  'qa-double-cab-package', 'qa-single-cab-package', 'qa-pkg1', 'qa-pkg2', 'qa-pkg3',
  'qa-aero', 'qa-led', 'qa-tlsound', 'qa-phone',
]);

// 車廂套裝：卡片上一行摘要＋列出內含每一項與原價
const CAB_PACKAGE_SUMMARY = {
  'qa-tier-entry': '套餐價 70,000 元｜加贈好禮價值 2,469 元',
  'qa-tier-plus': '套餐價 99,500 元｜加贈好禮價值 5,969 元',
  'qa-tier-top': '套餐價 136,900 元｜加贈好禮價值 12,349 元',
  'qa-double-cab-package': '雙廂專用｜方案價 250,000 元｜原配件價值 271,200 元',
  'qa-single-cab-package': '單廂／大單廂適用｜方案價 225,000 元｜原配件價值 243,780 元',
};

function isPackageAddon(addon) {
  return PACKAGE_ADDON_IDS.has(addon.id)
    || (Array.isArray(addon.includes) && addon.includes.length > 0);
}

const CAB_GROUPS = [
  { key: 'single', label: '單廂', color: '#2563eb', re: /單廂/ },
  { key: 'large', label: '大單廂', color: '#c55a11', re: /大單廂/ },
  { key: 'double', label: '雙廂', color: '#7c3aed', re: /雙廂/ },
];

/** 同一分類裡品名帶「單廂／大單廂／雙廂」且有 2 種以上時，依車廂分區；否則回傳 null（維持原樣）。 */
function cabGroups(list) {
  const cabOf = (addon) => {
    const name = String(addon.name || '');
    if (/大單廂/.test(name)) return 'large';
    if (/雙廂/.test(name)) return 'double';
    if (/單廂/.test(name)) return 'single';
    return '';
  };
  const present = new Set(list.map(cabOf).filter(Boolean));
  if (present.size < 2) return null;
  const out = [];
  const common = list.filter((addon) => !cabOf(addon));
  if (common.length) out.push({ key: 'common', label: '通用', color: '#64748b', items: common });
  for (const group of CAB_GROUPS) {
    const items = list.filter((addon) => cabOf(addon) === group.key);
    if (items.length) out.push({ key: group.key, label: group.label, color: group.color, items });
  }
  return out;
}

function AddonCategoryCard({
  cat, list, aliases, expanded, isPicked, reviewedNoOptionCategories,
  setExpandedAddonCategories, setNoOptionCategories, showDesc, toggleLine, bundleLocks,
  allAddons, selectedItemForAddon, updateVendorInquiryNote, onPickChoice, heightConfig, fitVariant,
}) {
  const color = catColor(cat);
  const pickedCount = list.filter((addon) => isPicked(addon)).length;
  const noOption = pickedCount === 0 && reviewedNoOptionCategories.includes(cat);
  const groupSet = new Set(list.map((addon) => addon.group || ''));
  const allOneGroup = list.length > 1 && groupSet.size === 1 && !groupSet.has('');
  const numberedDescription = (addon) => {
    if (!addon.desc) return [];
    if (addon.id === 'qa-pkg2') {
      return [
        '安卓整合多媒體（台灣美邁', '9吋安卓觸控螢幕', '無線 CarPlay', '卡旺專用底座）',
        '四錄影監控 或 360度環景（二選一）', '6輪胎壓偵測器（6輪數據獨立顯示）', '太陽能與 USB 供電',
      ];
    }
    if (addon.id === 'qa-double-cab-package') {
      return [
        '特仕版', '多功能方向盤', '安全科技版（四錄／環景二選一）', 'LED 後照鏡', 'GTR 魚眼頭燈',
        'X7 魚眼霧燈', 'TS 避震', '音響升級', '延長側踏', 'Travel 橫桿', '尿素桶防撞桿',
        '雙手機架', '室內牌照燈', '側邊照地燈', 'OMEGA 鋁圈', 'HALO 光環尾燈', 'KDM 擾流前下巴',
      ];
    }
    if (addon.id === 'qa-single-cab-package') return ['單廂旗艦套裝'];
    if (/^qa-tier-/.test(addon.id)) return [addon.name];
    const separators = isPackageAddon(addon) ? /[\uff1b\u3001]/ : /\uff1b/;
    return addon.desc.split(separators).map((part) => part.trim()).filter(Boolean);
  };
  // 要選顏色／規格的配件：勾了就直接展開在該配件正下方（不用往下找）
  const choiceBlock = (addon) => {
    if (!hasChoices(addon) || !isPicked(addon)) return null;
    const selectedItem = selectedItemForAddon(addon);
    if (!selectedItem) return null;
    const done = isChoiceComplete(addon, selectedItem.optionValue);
    return (
      <div key={`${addon.id}-choice`} className={`mt-1.5 rounded-lg border p-2.5 ${done ? 'border-accent/30 bg-accent/5' : 'border-danger/50 bg-danger/10'}`}>
        <p className="mb-2 text-xs font-bold text-ink-2">{addon.name}：請跟客戶確認{choiceGroupsOf(addon).map((g) => g.label).join('、')}</p>
        <ChoicePicker addon={addon} value={selectedItem.optionValue}
          onChange={(optionValue) => onPickChoice?.(selectedItem.id, { optionLabel: choiceLabelOf(addon), optionValue })} />
      </div>
    );
  };
  return (
    <div className="rounded-lg border border-bdr/60 bg-s1/70 overflow-hidden">
      <button type="button"
        onClick={() => setExpandedAddonCategories((current) => ({ ...current, [cat]: !expanded }))}
        aria-expanded={expanded} className="w-full flex min-h-11 items-center gap-1.5 px-2.5 py-2 text-left">
        <span className="w-1 h-3.5 rounded-full shrink-0" style={{ background: color }} />
        <span className="text-sm font-semibold flex-1" style={{ color }}>{cat}</span>
        <span className="text-[10px] text-ink-3">{list.length} 項</span>
        {allOneGroup && <span className="text-[9px] px-1 rounded bg-s3 text-ink-3">擇一</span>}
        <span className={`text-[10px] rounded-full px-1.5 py-0.5 ${pickedCount || noOption ? 'text-ok bg-ok/10' : ''}`}>
          {pickedCount ? `已選 ${pickedCount}` : noOption ? '沒有選配' : ''}
        </span>
        <span className="text-xs text-ink-3">{expanded ? '▲' : '▼'}</span>
      </button>
      {expanded && (
        <div className="px-2.5 pb-2.5 space-y-2">
          {cat === '貨斗底板' && (
            <p className="rounded-md border border-orange-300 bg-orange-50 px-2 py-1.5 text-[11px] font-bold text-black">
              統一說明：本分類所有貨斗底板材質厚度均為 5mm。
            </p>
          )}
          {list.some((addon) => isPaintCombo(addon.id)) && <p className="text-xs font-semibold text-ink-2">完整改色售價，素色／珍珠漆／消光霧面／珍珠＋消光擇一，不需重複加價。</p>}
          {cat === '底盤強化' && (
            <p className="rounded-md border border-warn/35 bg-warn/10 px-2 py-1.5 text-[11px] font-semibold text-warn leading-relaxed">
              ⚠️ 車尾貨斗基準：改避震約 +{heightConfig.shockLiftCm} cm、加葉片約 +{heightConfig.leafLiftCm} cm。未加裝帆布、箱體或 H 架等上裝時，通常不影響由車頭決定的整車最高點；實際高度仍須實測。
            </p>
          )}
          {showDesc ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {list.map((addon) => {
                const picked = isPicked(addon);
                const pickedTailgate = picked && addon.tailgateAccessoriesIncluded ? selectedItemForAddon(addon) : null;
                const legacyTailgate = pickedTailgate && !pickedTailgate.tailgateAccessoriesIncluded;
                const lockedBy = bundleLocks.get(addon.id);
                const packageAddon = isPackageAddon(addon);
                const heightImpact = addonHeightImpact(addon, heightConfig);
                const descriptionLines = numberedDescription(addon);
                const bundleParts = (Array.isArray(addon.includes) ? addon.includes : [])
                  .map((id) => allAddons.find((candidate) => candidate.id === id))
                  .filter(Boolean);
                return (
                  <div key={addon.id}
                    className={`flex flex-col rounded-lg px-2.5 py-2 transition-colors ${packageAddon ? 'border-2 border-red-500 shadow-sm' : 'border'} ${picked ? '' : packageAddon ? 'bg-red-50/40' : 'bg-white border-slate-300'} ${lockedBy ? 'opacity-70' : ''}`}
                    style={picked ? { background: '#fff7ed', borderColor: packageAddon ? '#dc2626' : color } : undefined}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold leading-snug" style={{ color: '#c55a11' }}>
                        {addon.parentId && <span className="text-ink-3">↳ </span>}
                        {picked && <span style={{ color }}>✓ </span>}{addon.name}
                        {packageAddon && <span className="ml-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">套餐</span>}
                      </p>
                      <span className="text-xs font-bold shrink-0" style={{ color }}>
                        {pickedTailgate ? (pickedTailgate.pending ? '待廠商報價' : formatMoney(pickedTailgate.price)) : addon.pendingPrice ? '待廠商報價' : formatMoney(addon.price)}
                      </span>
                    </div>
                    {addon.warrantyMonths != null && (
                      <span className="mt-1.5 self-start rounded-full border border-ok/30 bg-ok/10 px-2 py-0.5 text-[10px] font-semibold text-ok">
                        保固 {Number(addon.warrantyMonths) % 12 === 0 ? `${Number(addon.warrantyMonths) / 12} 年` : `${addon.warrantyMonths} 個月`}
                      </span>
                    )}
                    {hasChoices(addon) && (
                      <p className="mt-1 text-[10px] font-semibold text-accent">需選{choiceGroupsOf(addon).map((g) => `${g.label}（${g.choices.join(' / ')}）`).join('、')}</p>
                    )}
                    {descriptionLines.length > 0 && (
                      packageAddon ? (
                        <>
                          {CAB_PACKAGE_SUMMARY[addon.id] && (
                            <p className="mt-1.5 text-[11px] leading-relaxed text-black">
                              {CAB_PACKAGE_SUMMARY[addon.id]}
                            </p>
                          )}
                          {!CAB_PACKAGE_SUMMARY[addon.id] && (
                            <ol className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-black list-none">
                              {descriptionLines.map((line, index) => (
                                <li key={`${addon.id}-desc-${index}`} className="flex items-start gap-1.5">
                                  <span className="font-bold shrink-0" style={{ color: '#c55a11' }}>{index + 1}.</span>
                                  <span className="text-black">{line}</span>
                                </li>
                              ))}
                            </ol>
                          )}
                          {CAB_PACKAGE_SUMMARY[addon.id] && bundleParts.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {bundleParts.map((part, index) => (
                                <div key={part.id} className="flex items-start justify-between gap-2 text-[11px] leading-relaxed text-black">
                                  <span><span className="font-bold mr-1" style={{ color: '#c55a11' }}>{index + 1}.</span>{part.name}</span>
                                  <span className="font-bold shrink-0">{part.pendingPrice ? '待報價' : formatMoney(part.price)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {addon.gifts?.length > 0 && (
                            <p className="mt-1.5 text-[11px] font-semibold leading-relaxed text-ok">
                              🎁 加贈：{addon.gifts.map((id) => allAddons.find((x) => x.id === id)?.name).filter(Boolean).join('、')}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-[11px] text-black mt-1.5 leading-relaxed">{legacyTailgate ? `舊報價（原單價保留）；新選購才${TAILGATE_INCLUDED_TEXT}` : addon.desc}</p>
                      )
                    )}
                    {heightImpact && (
                      <p className="mt-1.5 rounded-md border border-warn/35 bg-warn/10 px-2 py-1.5 text-[10px] font-semibold text-warn leading-relaxed">
                        ⚠️ {heightImpact.detail}
                      </p>
                    )}
                    {lockedBy && <p className="text-[10px] text-warn mt-1 leading-relaxed">🔒 {lockedBy.overlap ? `與「${lockedBy.name}」重疊，不可同時加入` : `已含於「${lockedBy.name}」，不可重複加入`}</p>}
                    <button type="button" onClick={() => toggleLine(addon)} disabled={!!lockedBy}
                      className={`text-[10px] px-2 py-0.5 mt-1.5 self-end rounded-md border transition-colors ${lockedBy ? 'cursor-not-allowed' : ''}`}
                      style={picked ? { background: color, borderColor: color, color: '#fff' } : { borderColor: color + '66', color }}>
                      {lockedBy ? (lockedBy.overlap ? '🔒 重疊' : '🔒 套裝已含') : picked ? '✓ 已加入' : '＋ 加入報價'}
                    </button>
                    {choiceBlock(addon)}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {(() => {
                const renderRow = (addon) => {
                const picked = isPicked(addon);
                const pickedTailgate = picked && addon.tailgateAccessoriesIncluded ? selectedItemForAddon(addon) : null;
                const legacyTailgate = pickedTailgate && !pickedTailgate.tailgateAccessoriesIncluded;
                const lockedBy = bundleLocks.get(addon.id);
                const packageAddon = isPackageAddon(addon);
                const heightImpact = addonHeightImpact(addon, heightConfig);
                return (
                  <div key={addon.id}>
                  <button type="button" disabled={!!lockedBy}
                    title={lockedBy ? (lockedBy.overlap ? `與「${lockedBy.name}」重疊，不可同時加入` : `已含於「${lockedBy.name}」，不可重複加入`) : addon.desc || ''}
                    onClick={() => toggleLine(addon)}
                    className={`flex w-full min-h-12 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${packageAddon ? 'border-2 border-red-500' : 'border'} ${lockedBy ? 'opacity-60 cursor-not-allowed' : ''}`}
                    style={picked
                      ? { background: color, borderColor: packageAddon ? '#dc2626' : color, color: '#fff' }
                      : { borderColor: packageAddon ? '#dc2626' : color + '55' }}>
                    <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-sm font-bold ${picked ? 'border-white bg-white/25 text-white' : 'border-ink-3/60 text-transparent'}`}>{lockedBy ? '🔒' : '✓'}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                    {addon.parentId && <span className={picked ? '' : 'text-ink-3'}>↳</span>}
                    <span style={picked ? { color: '#fff' } : undefined} className={picked ? 'font-semibold' : 'text-ink'}>{addon.name}</span>
                    {addon.tailgateAccessoriesIncluded && <span className={`block w-full text-[10px] font-semibold ${picked ? 'text-white/90' : 'text-ink-3'}`}>{legacyTailgate ? '舊報價・原單價保留' : TAILGATE_INCLUDED_TEXT}</span>}
                    {packageAddon && <span className="rounded bg-red-600 px-1 py-0.5 text-[9px] font-bold text-white">套餐</span>}
                    {addon.warrantyMonths != null && (
                      <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${picked ? 'bg-white/20 text-white' : 'bg-ok/10 text-ok'}`}>
                        {warrantyText(addon)}
                      </span>
                    )}
                    {hasChoices(addon) && (
                      <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${picked ? 'bg-white/20 text-white' : 'bg-accent/10 text-accent'}`}>
                        需選{choiceGroupsOf(addon).map((g) => g.label).join('、')}
                      </span>
                    )}
                    {heightImpact && <span className={`text-[9px] font-bold ${picked ? '' : 'text-warn'}`}>⚠️ {heightImpact.shortLabel}</span>}
                    {catalogAddonFitWarning(addon.id, fitVariant, allAddons) && <span className={`rounded px-1 py-0.5 text-[9px] font-bold ${picked ? 'bg-white/25 text-white' : 'bg-warn/15 text-black'}`}>⚠️ {catalogAddonFitWarning(addon.id, fitVariant, allAddons)}</span>}
                    </span>
                    <span className="shrink-0 text-right text-sm font-bold" style={{ color: picked ? '#fff' : color }}>
                      {lockedBy ? (lockedBy.overlap ? '重疊' : '套裝已含') : pickedTailgate ? (pickedTailgate.pending ? '待報價' : formatMoney(pickedTailgate.price)) : addon.pendingPrice ? '待報價' : formatMoney(addon.price)}
                      {addon.gifts?.length > 0 && !lockedBy && (
                        <span className={`block text-[10px] font-semibold ${picked ? 'text-white/90' : 'text-ok'}`}>🎁 送 {addon.gifts.length} 項</span>
                      )}
                    </span>
                  </button>
                  {choiceBlock(addon)}
                  </div>
                );
                };
                // 依車廂分區（單廂／大單廂／雙廂）：名稱帶車廂的品項在有 2 種以上時用色塊標題分開
                const groups = cabGroups(list);
                if (!groups) return list.map(renderRow);
                return groups.map((group) => (
                  <div key={group.key} className="overflow-hidden rounded-lg border-2" style={{ borderColor: group.color }}>
                    <div className="flex items-center justify-between px-3 py-1.5 text-sm font-bold text-white" style={{ background: group.color }}>
                      <span>{group.label}</span><span className="text-xs font-semibold opacity-90">{group.items.length} 項</span>
                    </div>
                    <div className="space-y-1.5 bg-s1/60 p-1.5">{group.items.map(renderRow)}</div>
                  </div>
                ));
              })()}
            </div>
          )}
          {list.filter((addon) => addon.pendingPrice && isPicked(addon)).map((addon) => {
            const selectedItem = selectedItemForAddon(addon);
            if (!selectedItem) return null;
            return (
              <div key={`${addon.id}-inquiry`} className="rounded-lg border border-warn/35 bg-warn/10 p-2.5">
                <label className="block text-[11px] font-semibold text-warn" htmlFor={`vendor-inquiry-${selectedItem.id}`}>
                  詢價需求－{addon.name}
                </label>
                <textarea id={`vendor-inquiry-${selectedItem.id}`} rows={2}
                  value={selectedItem.vendorInquiryNote || ''}
                  onChange={(event) => updateVendorInquiryNote(selectedItem.id, event.target.value)}
                  placeholder="要跟廠商問的規格（選填）"
                  className="mt-1.5 w-full text-xs" />
                <p className="mt-1 text-[10px] text-ink-3">僅供內部向廠商詢價，不會顯示在客戶報價圖片。</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


/** 由字串推導 4 碼英數（報價單編號用，同輸入固定輸出） */
function shortHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h.toString(36).toUpperCase().padStart(4, '0').slice(-4);
}

/**
 * 建立報價單：填需求、車型、項目與優惠 → 產生固定淺色的客戶報價圖片。
 * 可由客戶頁寫入時間軸，也可由主導覽的報價管理工作區儲存草稿。
 */
// 連結既有客戶：直接打字搜尋（姓名、電話、公司），不用捲下拉選單（使用者 2026-12-08）
function ClientSearchPicker({ clients, value, onPick }) {
  const [query, setQuery] = useState('');
  const selected = value ? clients.find((row) => row.id === value) : null;
  if (selected) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-accent bg-s1 px-3 py-2">
        <p className="flex-1 min-w-0 truncate text-sm font-semibold">✓ {selected.name || '未命名客戶'}{selected.phone ? `・${selected.phone}` : ''}</p>
        <button type="button" className="btn-outline text-xs px-2 py-1 shrink-0" onClick={() => { setQuery(''); onPick(''); }}>換客戶</button>
      </div>
    );
  }
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const digits = query.replace(/\D/g, '');
  const matches = clients.filter((row) => {
    if (!words.length) return true;
    const text = [row.name, row.company, row.phone, row.note].filter(Boolean).join(' ').toLowerCase();
    const phone = String(row.phone || '').replace(/\D/g, '');
    return words.every((w) => text.includes(w)) || (digits.length >= 3 && phone.includes(digits));
  });
  const shown = matches.slice(0, 30);
  return (
    <div className="space-y-1.5">
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus
        placeholder="🔎 打客戶名字或電話搜尋" aria-label="搜尋既有客戶" className="w-full text-sm" />
      <div className="max-h-64 overflow-y-auto rounded-lg border border-bdr bg-s1 divide-y divide-bdr">
        {shown.length === 0 && <p className="px-3 py-3 text-xs text-ink-3">找不到「{query.trim()}」，可以改按「建立新客戶」。</p>}
        {shown.map((row) => (
          <button key={row.id} type="button" onClick={() => onPick(row.id)}
            className="block w-full text-left px-3 py-2.5 hover:bg-s2 active:bg-s2">
            <span className="text-sm font-semibold">{row.name || '未命名客戶'}</span>
            {row.phone && <span className="ml-2 text-xs text-ink-3">{row.phone}</span>}
          </button>
        ))}
        {matches.length > shown.length && <p className="px-3 py-2 text-[11px] text-ink-3">還有 {matches.length - shown.length} 位，請多打幾個字縮小範圍。</p>}
      </div>
    </div>
  );
}

export default function QuoteModal({ client, clients = [], quote, initialCaseId = '', onSaveQuote, onRequestConfirmDeal, onClose: onCloseProp, wip = null, wipMeta = null }) {
  const { quotePresets, costCatalog, pricingRecords, cases, heightConfig, markQuoteSent } = useApp();
  const isEdit = !!quote && !wip?.isNew; // 還原的「新報價」草稿仍算新增
  // 關閉＝放棄草稿：一併清掉自動暫存
  const onClose = () => { clearQuoteWip(); onCloseProp?.(); };
  const [quoteId] = useState(() => quote?.id || generateId('quote'));
  const [recordError, setRecordError] = useState('');
  const [recordSaving, setRecordSaving] = useState(false);
  const existingPricingRecord = pricingRecords.find((row) => row.id === `quote:${quoteId}`) || null;
  const synchronizedQuote = quote ? synchronizeQuoteDiscounts(quote, existingPricingRecord) : null;
  const normalizedInitial = normalizeQuoteItems(synchronizedQuote?.items || []);
  const dedupedInitialItems = removeBundledQuoteItems(normalizedInitial.items, quotePresets.addons);
  const [model, setModel] = useState(quote?.model || '');
  const [modelYear, setModelYear] = useState(() => String(quote?.modelYear || DEFAULT_QUOTE_MODEL_YEAR));
  const [modelId, setModelId] = useState(() => quote?.modelId
    || quotePresets.models?.find((row) => row.name === quote?.model)?.id
    || null);
  const [excludeVehiclePrice, setExcludeVehiclePrice] = useState(!!quote?.excludeVehiclePrice);
  const [items, setItems] = useState(() =>
    dedupedInitialItems.length
      ? dedupedInitialItems.map((it) => {
        const catalogItem = quotePresets.addons.find((addon) => addon.id === it.catalogId);
        const restorePackage = catalogItem && isPackageAddon(catalogItem) && it.bundlePricingMode === 'components';
        // 舊報價裡的「入門版／進階版／高階版」改叫「○○套餐」（使用者 2026-12-08）
        const renamedTier = /^qa-tier-/.test(it.catalogId || '') && /^(入門版|進階版|高階版)（/.test(it.name || '') && catalogItem ? catalogItem.name
          : it.catalogId === 'qa-double-cab-package' && /^(雙廂高階套裝|雙廂旗艦套餐)/.test(it.name || '') ? it.name.replace(/^(雙廂高階套裝|雙廂旗艦套餐)/, '雙廂旗艦套裝') : null;
        return {
          ...it,
          ...(renamedTier ? { name: renamedTier } : {}),
          price: String(restorePackage ? catalogItem.price : it.price),
          description: restorePackage ? (catalogItem.desc || '') : it.description,
          pending: !!it.pending,
          gift: !!it.gift,
          bundlePricingMode: null,
          bundleIncludedIds: null,
          bundleExcludedIds: [],
          discounts: (it.discounts || []).map((row) => ({ ...row, amount: String(row.amount) })),
          deductions: (it.deductions || []).map((row) => ({ ...row, amount: String(row.amount) })),
        };
      })
      : [{ id: generateId('qi'), name: '車輛售價', price: '', pending: false, gift: false, kind: 'vehicle', catalogId: null, discounts: [] }]
  );
  const [generalDiscounts, setGeneralDiscounts] = useState(() =>
    mergeQuoteDiscounts(synchronizedQuote?.generalDiscounts || quote?.generalDiscounts, normalizedInitial.legacyDiscounts).map((row) => {
    const normalized = normalizeDiscount(row);
    return { ...normalized, amount: String(normalized.amount) };
  }));
  const [heightEstimateSettings, setHeightEstimateSettings] = useState(() => ({
    drive: quote?.heightEstimateSettings?.drive || '',
    mode: quote?.heightEstimateSettings?.mode === 'limited' ? 'limited' : 'general',
    clearanceCm: quote?.heightEstimateSettings?.clearanceCm ?? '',
    reserveCm: quote?.heightEstimateSettings?.reserveCm ?? '',
    vehicleHeightCm: quote?.heightEstimateSettings?.vehicleHeightCm ?? '',
  }));
  const [note, setNote] = useState(quote?.note || '');
  const [planName, setPlanName] = useState(quote?.planName || ''); // 報價名稱／方案名稱，例：A方案 (實用路線)
  const [requirements, setRequirements] = useState(quote?.requirements || '');
  const [linkedClientId, setLinkedClientId] = useState(quote?.clientId || client?.id || '');
  const initialClientId = quote?.clientId || client?.id || '';
  const initialCaseCandidates = cases.filter((row) => row.clientId === initialClientId && !['completed', 'closed'].includes(row.status));
  const [linkedCaseId, setLinkedCaseId] = useState(quote?.caseId || initialCaseId
    || (initialCaseCandidates.length === 1 ? initialCaseCandidates[0].id : ''));
  const [caseError, setCaseError] = useState('');
  const [customerName, setCustomerName] = useState(quote?.customerName || (client?.pendingCustomerDetails ? '' : client?.name) || '');
  const [customerPhone, setCustomerPhone] = useState(quote?.customerPhone || client?.phone || '');
  const [customerMode, setCustomerMode] = useState(() => {
    if (wip?.customerMode) return wip.customerMode;
    if (quote?.clientId || client?.id) return 'existing';
    return quote ? 'quote-only' : 'new';
  });
  const [customerError, setCustomerError] = useState('');
  const [extraAddon, setExtraAddon] = useState({ name: '', price: '', pending: false });
  const [profile, setProfile] = useState({ name: '', phone: '' });
  const [watermark, setWatermark] = useState('報價僅供參考'); // 浮水印文字（設定可改，留空不顯示）
  const [showDesc, setShowDesc] = useState(false); // 配件介紹展開
  const [expandedAddonCategories, setExpandedAddonCategories] = useState({});
  const [expandedAddonSections, setExpandedAddonSections] = useState({});
  const [addonSearch, setAddonSearch] = useState('');
  const [noOptionCategories, setNoOptionCategories] = useState(() =>
    Array.isArray(quote?.noOptionCategories) ? quote.noOptionCategories : []);
  const [capturing, setCapturing] = useState(false);
  const [exportedImage, setExportedImage] = useState(null);
  const [exportError, setExportError] = useState('');
  const [showCatalog, setShowCatalog] = useState(false); // 產品型錄覆蓋層
  const [showTextQuote, setShowTextQuote] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [textCopyStatus, setTextCopyStatus] = useState('');
  const [sentNote, setSentNote] = useState('');
  const [showModelPicker, setShowModelPicker] = useState(() => !quote?.model);
  const [modelChange, setModelChange] = useState(null);
  const [modelChangeNotice, setModelChangeNotice] = useState('');
  const [customModel, setCustomModel] = useState(() => quote?.model || '');
  const [customYear, setCustomYear] = useState(() => String(quote?.modelYear || DEFAULT_QUOTE_MODEL_YEAR));
  const hasSelectedModel = !!model.trim();

  // 報價送出（分享圖片／下載／複製文字）後自動幫他記一筆並排追蹤，不用自己記。
  async function noteQuoteSent() {
    if (!linkedCaseId || !markQuoteSent) return '';
    try {
      const nextDate = await markQuoteSent(linkedCaseId);
      const note = nextDate ? `已幫你記「已傳報價」，${dayjs(nextDate).format('M/D')} 提醒追蹤` : '';
      if (note) setSentNote(note);
      return note;
    } catch { return ''; }
  }
  const previewRef = useRef(null);
  // 貸款試算：頭期（可用 % 或自訂金額）＋選期數；年利率由設定帶入。
  const [loan, setLoan] = useState({
    down: quote?.loan?.down != null ? String(quote.loan.down) : '',
    downPct: null, // 選了百分比時依總價自動算頭期；自訂金額時為 null
    months: quote?.loan?.months != null ? String(quote.loan.months) : '',
  });
  // 期數/年利率表（設定帶入）
  const [loanTerms, setLoanTerms] = useState(DEFAULT_LOAN_TERMS);

  // 業務署名、浮水印、貸款月利率記在設定，下次自動帶入
  useEffect(() => {
    db.get('settings', 'quoteProfile')
      .then((row) => { if (row) setProfile({ name: row.name || '', phone: row.phone || '' }); })
      .catch(() => {});
    db.get('settings', 'quoteWatermark')
      .then((row) => { if (row) setWatermark(row.text || ''); })
      .catch(() => {});
    db.get('settings', 'quoteLoan')
      .then((row) => setLoanTerms(resolveLoanTerms(row?.terms)))
      .catch(() => {});
  }, [quote]);

  useEffect(() => () => {
    if (exportedImage?.url) URL.revokeObjectURL(exportedImage.url);
  }, [exportedImage]);

  function saveProfile(next) {
    setProfile(next);
    db.put('settings', { key: 'quoteProfile', ...next }).catch(() => {});
  }

  const selectedItems = includedQuoteItems(items, excludeVehiclePrice)
    .filter((it) => it.name.trim() && (it.pending || it.gift || Number(it.price) > 0));
  const tailgateRuleMessage = tailgateSupportMissing(selectedItems, quotePresets.addons);
  useEffect(() => { if (!tailgateRuleMessage && exportError.startsWith('加了尾門')) setExportError(''); }, [tailgateRuleMessage, exportError]);
  const selectedBodyItems = selectedItems.map((item) => ({
    item,
    addon: quotePresets.addons.find((addon) => addon.id === item.catalogId) || null,
  })).filter(({ item, addon }) => isHeightBodyAddon(addon, item));
  const selectedAddonIds = new Set();
  for (const item of selectedItems) {
    if (!item.catalogId) continue;
    selectedAddonIds.add(item.catalogId);
    for (const includedId of bundledAddonIds(quotePresets.addons, item.catalogId)) selectedAddonIds.add(includedId);
  }
  const hasShock = selectedAddonIds.has('qa-ts');
  const hasLeaf = selectedAddonIds.has('qa-leaf') || selectedAddonIds.has('qa-spring');
  const suspensionPlan = hasShock && hasLeaf ? '避震＋葉片' : hasShock ? '改避震' : hasLeaf ? '加葉片' : '原廠高度';
  const selectedModelName = quotePresets.models?.find((row) => row.id === modelId)?.name || model;
  const selectedVehicleVariant = quoteFitVariant(modelId, model);
  const fitConflicts = quoteAddonConflicts(items, selectedVehicleVariant, quotePresets.addons);
  // 套餐原價與套餐優惠（含套餐附送的贈品）：報價圖、LINE 文字共用 quoteBenefits
  const presetLookup = (id) => quotePresets.addons.find((addon) => addon.id === id);
  // 自動換成套餐的提示（顯示在底部固定列，8 秒後自動收起）
  // 舊報價（或改完規格後）目前的選配已經湊滿套餐：提示一鍵換（不自動改，避免打開舊報價就被動到）
  const [dismissedBundleKey, setDismissedBundleKey] = useState('');
  const bundleSuggestion = autoBundle(items, quotePresets.addons, { fitVariant: selectedVehicleVariant });
  const bundleSuggestionKey = bundleSuggestion.converted.join('|');
  const bundleGiftCount = bundleSuggestion.items.filter((it) => it.gift).length - items.filter((it) => it.gift).length;
  function applyBundleSuggestion() {
    setItems(bundleSuggestion.items);
    setAutoBundleNotice(bundleSuggestion.converted);
  }
  const [autoBundleNotice, setAutoBundleNotice] = useState(null);
  useEffect(() => {
    if (!autoBundleNotice) return undefined;
    const timer = setTimeout(() => setAutoBundleNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [autoBundleNotice]);
  const inferredDrive = /4WD|四輪/u.test(selectedModelName) ? '4WD' : selectedModelName.trim() ? '2WD' : '';
  const effectiveDrive = heightEstimateSettings.drive || inferredDrive;
  const heightCapacity = calculateHeightCapacity({
    ...heightEstimateSettings,
    drive: effectiveDrive,
    suspensionPlan,
    vehicleHeightCm: Number(heightEstimateSettings.vehicleHeightCm) > 0
      ? heightEstimateSettings.vehicleHeightCm : selectedVehicleVariant?.heightMm / 10,
  }, heightConfig);
  const selectedBodyPlans = selectedBodyItems.map(({ item, addon }) => {
    const presetCm = presetBodyHeight(addon, heightConfig);
    const bodyHeightCm = presetCm || (Number(item.bodyHeightCm) > 0 ? Number(item.bodyHeightCm) : null);
    return {
      item, addon, presetCm, bodyHeightCm,
      estimate: calculateHeightCapacity({
        ...heightEstimateSettings,
        drive: effectiveDrive,
        suspensionPlan,
        vehicleHeightCm: Number(heightEstimateSettings.vehicleHeightCm) > 0
          ? heightEstimateSettings.vehicleHeightCm : selectedVehicleVariant?.heightMm / 10,
        bodyHeightCm,
      }, heightConfig),
    };
  });
  const undergroundBodyEstimate = selectedBodyPlans.find(({ bodyHeightCm }) => bodyHeightCm != null)?.estimate || null;
  const pricedItems = selectedItems.filter((it) => !it.pending && (it.gift || Number(it.price) > 0));
  const pendingItems = selectedItems.filter((it) => it.pending);
  const validGeneralDiscounts = generalDiscounts
    .filter((row) => row.name.trim() && Number(row.amount) > 0);
  const totals = calculateQuoteTotals(pricedItems, validGeneralDiscounts);
  const benefits = quoteBenefits(pricedItems, totals, presetLookup);
  const packageSavingTotal = benefits.packageSavingTotal;
  const total = totals.total;
  const textQuote = buildQuoteMessage({
    customerName,
    planName,
    model,
    modelYear,
    items: selectedItems,
    generalDiscounts: validGeneralDiscounts,
    addons: quotePresets.addons,
  });

  // 報價單編號：由日期＋此單 id 推導（同一張單編號固定，看起來更正式）
  const quoteNo = `Q${dayjs(quote?.date || undefined).format('YYMMDD')}-${shortHash(quote?.id || client?.id || quoteId)}`;

  // 頭期：選了 % 依總價自動算，否則用自訂金額
  const effectiveDown = loan.downPct != null ? Math.round(total * loan.downPct / 100) : (Number(loan.down) || 0);
  const loanPrincipal = Math.max(0, total - effectiveDown);
  const selMonths = Math.min(84, Number(loan.months) || 0);
  // 選到的期數對應年利率（設定帶入）；找不到就用標準 4.5% 概算（不可退成 0% 單純除法）
  const selTerm = loanTerms.find((t) => Number(t.months) === selMonths);
  const annualRate = selTerm ? Number(selTerm.rate) || 0 : 4.5;
  const monthlyPay = calcMonthlyPayment(loanPrincipal, annualRate, selMonths);

  // 舊報價與新報價共用：先預覽相容性，按確認才一起變更車型、車價、配件。
  function requestModelChange(m, { isCustom = false, sameModelReview = false } = {}) {
    const catalogYear = String(m.catalogYear ?? DEFAULT_QUOTE_MODEL_YEAR);
    const nextYear = String(m.year ?? (sameModelReview ? modelYear : catalogYear));
    const name = String(m.name || '').trim();
    if (!name || (!sameModelReview && (!/^\d{4}$/.test(nextYear) || Number(nextYear) < 2000 || Number(nextYear) > 2100))) return;
    if (!sameModelReview && modelId === (m.id || null) && model === name && String(nextYear) === String(modelYear)) {
      setShowModelPicker(false);
      return;
    }
    const nextVariant = quoteFitVariant(m.id, name);
    const plan = planQuoteModelChange({
      items,
      fromVariant: selectedVehicleVariant,
      toVariant: nextVariant,
      addons: quotePresets.addons,
    });
    const manualPrice = !sameModelReview && (isCustom || nextYear !== catalogYear);
    const proposed = { model: { ...m, name, year: nextYear }, plan, isCustom, sameModelReview, manualPrice, enteredPrice: '' };
    // 已有車型就明確確認；首次選車型若有衝突／待核對配件也需確認。
    if (hasSelectedModel || plan.changes.length || plan.review.length || manualPrice) setModelChange(proposed);
    else applyModelChange(proposed);
  }

  function applyModelChange(change) {
    const next = change.model;
    const actualModelChanged = !change.sameModelReview && (modelId !== (next.id || null) || model !== next.name || String(modelYear) !== next.year);
    if (change.manualPrice && !excludeVehiclePrice && !(Number(change.enteredPrice) > 0 && Number.isFinite(Number(change.enteredPrice)))) return;
    const chosenPrice = change.manualPrice ? (excludeVehiclePrice ? '' : change.enteredPrice) : next.price;
    setItems(change.sameModelReview || !actualModelChanged
      ? change.plan.items
      : applyQuoteVehicle(change.plan.items, { ...next, price: chosenPrice }, () => generateId('qi')));
    setModel(next.name);
    setModelId(next.id || null);
    setModelYear(String(next.year || modelYear));
    if (actualModelChanged) {
      setHeightEstimateSettings((current) => ({ ...current, drive: '', vehicleHeightCm: '' }));
      // 車型不再相同，配件分類先前的「不選」狀態不可直接視為新車已核對。
      setNoOptionCategories([]);
      setDismissedBundleKey('');
    }
    setRecordError(''); setExportError('');
    setShowModelPicker(false);
    setModelChange(null);
    if (change.plan.changes.length || change.plan.review.length || (actualModelChanged && hasSelectedModel)) {
      const replaced = change.plan.changes.filter((entry) => entry.replacement).length;
      const removed = change.plan.changes.length - replaced;
      setModelChangeNotice([
        change.sameModelReview ? '已重新核對配件' : '已更換車型',
        replaced ? `已換 ${replaced} 項適用配件` : '',
        removed ? `已移除 ${removed} 項不適用配件` : '',
        change.plan.review.length ? `${change.plan.review.length} 項待重新核對` : '',
        change.manualPrice && actualModelChanged && !excludeVehiclePrice ? '已採用手動確認車價' : '',
      ].filter(Boolean).join('・') + '，請核對總價與優惠後儲存。');
    }
  }

  function reviewCurrentModel() {
    requestModelChange({ id: modelId, name: model, year: modelYear }, { isCustom: !modelId, sameModelReview: true });
  }

  function toggleVehiclePrice(exclude) {
    setExcludeVehiclePrice(exclude);
    if (exclude) return;
    const selectedModel = quotePresets.models?.find((row) => row.id === modelId);
    setItems((list) => list.some((item) => item.kind === 'vehicle') ? list : [{
      id: generateId('qi'), name: '車輛售價', price: selectedModel && String(modelYear) === String(DEFAULT_QUOTE_MODEL_YEAR) ? String(selectedModel.price) : '',
      pending: false, gift: false, kind: 'vehicle', catalogId: selectedModel?.id || null, discounts: [],
    }, ...list]);
  }

  function pickClient(clientId) {
    setLinkedClientId(clientId);
    setCustomerError('');
    const picked = clients.find((row) => row.id === clientId);
    if (picked) {
      setCustomerName(picked.pendingCustomerDetails ? '' : (picked.name || ''));
      setCustomerPhone(picked.phone || '');
    }
    const matches = cases.filter((row) => row.clientId === clientId && !['completed', 'closed'].includes(row.status));
    setLinkedCaseId(matches.length === 1 ? matches[0].id : '');
    setCaseError('');
  }

  const duplicateClient = customerMode === 'new'
    ? findDuplicateClient(clients, { name: customerName, phone: customerPhone })
    : null;

  function switchCustomerMode(nextMode) {
    setCustomerMode(nextMode);
    setCustomerError('');
    if (nextMode !== 'existing') {
      setLinkedClientId('');
      setLinkedCaseId('');
      setCaseError('');
    }
  }

  // 此配件/折抵是否已在報價項目中（用於顯示已選狀態）
  const isCatalogPicked = (catalogId) => items.some((it) => it.catalogId === catalogId);
  const isPicked = (addon) => items.some((it) => it.catalogId === addon.id || it.name.trim() === addon.name);
  const selectedCatalogIds = new Set(items.map((item) => item.catalogId).filter(Boolean));
  const bundleLocks = new Map();
  for (const addon of quotePresets.addons) {
    if (!selectedCatalogIds.has(addon.id) || !Array.isArray(addon.includes)) continue;
    const activeIncludedIds = addon.includes
      .flatMap((includedId) => [includedId, ...bundledAddonIds(quotePresets.addons, includedId)]);
    for (const includedId of activeIncludedIds) {
      if (!bundleLocks.has(includedId)) bundleLocks.set(includedId, addon);
    }
  }
  // 重疊規則（locks）：選了 A（或含有 A 的套裝），與 A 重疊的項目就鎖住不能再選
  for (const addon of quotePresets.addons) {
    if (!selectedCatalogIds.has(addon.id)) continue;
    for (const holderId of [addon.id, ...bundledAddonIds(quotePresets.addons, addon.id)]) {
      for (const lockedId of quotePresets.addons.find((x) => x.id === holderId)?.locks || []) {
        if (!bundleLocks.has(lockedId)) bundleLocks.set(lockedId, { ...addon, overlap: true });
      }
    }
  }
  // 可選數量的配件（allowQuantity）：金額＝單價×數量，品名加「×N」，其餘（出圖、LINE、配件核對）自動跟著走
  function setItemQuantity(it, addon, next) {
    const qty = Math.max(1, Math.min(99, Math.floor(next) || 1));
    const oldQty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    const unit = (Number(it.price) || 0) / oldQty;
    setItem(it.id, {
      quantity: qty,
      name: qty > 1 ? `${addon.name} ×${qty}` : addon.name,
      price: String(Math.round(unit * qty)),
    });
  }

  const visibleAddons = quotePresets.addons.filter((addon) => ((!addon.parentId && !addon.parentIds)
    || [addon.parentId, ...(addon.parentIds || [])].filter(Boolean).some((id) => isCatalogPicked(id)))
    && (!isPaintCombo(addon.id) || !selectedVehicleVariant?.cab || paintComboCab(addon.id) === selectedVehicleVariant.cab || isPicked(addon)));
  const addonGroups = groupAddonsByCat(visibleAddons, quotePresets.addonCategories);
  const addonSections = groupAddonSections(addonGroups, quotePresets.addonCategoryAliases);
  const reviewedNoOptionCategories = canonicalAddonCategories(noOptionCategories, quotePresets.addonCategoryAliases);
  // 搜尋配件：空白分隔的每個字都要出現在 分類／品名／說明 才算符合
  const searchTokens = addonSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searchGroups = searchTokens.length === 0 ? [] : addonGroups
    .map(([cat, list]) => [cat, list.filter((addon) => {
      const hay = `${cat} ${addon.name || ''} ${addon.desc || ''} ${addon.group || ''}`.toLowerCase();
      return searchTokens.every((token) => hay.includes(token));
    })])
    .filter(([, list]) => list.length > 0);
  const searchResultCount = searchGroups.reduce((total, [, list]) => total + list.length, 0);
  const reviewedAddonCount = addonGroups.filter(([cat, list]) => reviewedNoOptionCategories.includes(cat)
    || list.some((addon) => isPicked(addon))).length;

  function setSectionNoOptions(section, noOptions) {
    const sectionCategories = section.groups.map(([cat]) => cat);
    setNoOptionCategories((current) => {
      const canonical = canonicalAddonCategories(current, quotePresets.addonCategoryAliases);
      if (noOptions) return [...new Set([...canonical, ...sectionCategories])];
      return canonical.filter((category) => !sectionCategories.includes(category));
    });
  }

  /** 切換一筆項目：已選→移除；未選→加入。有 group 者為擇一，加入時先移除同組其他項 */
  function toggleLine(addon) {
    const { id: catalogId, name, price, group, cat, desc = '', pendingPrice = false } = addon;
    if (bundleLocks.has(catalogId)) return;
    if (isPaintCombo(catalogId) && !isPicked(addon) && catalogAddonFitWarning(catalogId, selectedVehicleVariant, quotePresets.addons)) return;
    const currentlyPicked = isPicked({ id: catalogId, name });
    // 產品介紹是否展開完全由使用者控制；選擇套餐或其他產品不可擅自重新展開。
    if (!currentlyPicked && cat) {
      setNoOptionCategories((list) => canonicalAddonCategories(list, quotePresets.addonCategoryAliases)
        .filter((category) => category !== cat));
    }
    setItems((list) => {
      const picked = list.some((it) => it.catalogId === catalogId || it.name.trim() === name);
      if (picked) {
        const dependentIds = new Set(quotePresets.addons
          .filter((addon) => addon.parentId === catalogId || (addon.parentIds || []).includes(catalogId))
          .map((addon) => addon.id));
        // 版本附送的贈品（giftFrom）跟著版本一起拿掉
        const next = list.filter((it) => it.catalogId !== catalogId
          && it.name.trim() !== name
          && !dependentIds.has(it.catalogId)
          && it.giftFrom !== catalogId
          && !(isPaintCombo(catalogId) && PAINT_LEGACY_UPGRADES.includes(it.catalogId)));
        return next.length ? next : [{ id: generateId('qi'), name: '', price: '', pending: false, gift: false, kind: 'other', catalogId: null, discounts: [] }];
      }
      let base = list;
      const includedIds = new Set(bundledAddonIds(quotePresets.addons, catalogId));
      for (const holderId of [catalogId, ...includedIds]) {
        for (const lockedId of quotePresets.addons.find((x) => x.id === holderId)?.locks || []) includedIds.add(lockedId);
      }
      if (includedIds.size > 0) {
        base = base.filter((item) => !includedIds.has(item.catalogId));
      }
      // 選完整烤漆組合時替換所有舊烤漆版本，避免再收一次珍珠／消光加價。
      const previousPaint = isPaintCombo(catalogId) ? base.find((it) => isPaintCombo(it.catalogId)) : null;
      if (isPaintCombo(catalogId)) base = base.filter((it) => !isPaintSelection(it.catalogId));
      if (group) {
        const siblingAddons = quotePresets.addons.filter((x) => x.group === group);
        const siblings = siblingAddons.map((x) => x.name);
        const siblingIds = new Set(siblingAddons.map((x) => x.id));
        base = base.filter((it) => !siblings.includes(it.name.trim()) && !siblingIds.has(it.giftFrom));
      }
      const emptyIdx = base.findIndex((it) => !it.name.trim() && !Number(it.price));
      const value = {
        name,
        price: pendingPrice ? '' : String(price),
        pending: !!pendingPrice,
        gift: false,
        kind: 'addon',
        catalogId,
        description: desc,
        tailgateAccessoriesIncluded: !!addon.tailgateAccessoriesIncluded,
        note: previousPaint?.note || '',
        optionLabel: choiceLabelOf(addon),
        optionValue: '',
        bodyHeightCm: '',
        vendorInquiryNote: '',
        discounts: [],
      };
      let next = emptyIdx !== -1
        ? base.map((it, i) => (i === emptyIdx ? { ...it, ...value } : it))
        : [...base, { id: generateId('qi'), ...value }];
      // 版本附送的贈品自動帶入（排在版本後面）
      if (addon.gifts?.length) next = addPackageGifts(next, addon, quotePresets.addons);
      // 湊滿套餐不自動換：由底部「💡 一鍵換成套餐」提示，使用者自己按才換（2026-12-10）
      return next;
    });
  }

  function setItem(id, patch) {
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  // 扣項：客人不要套裝（特仕版、安全科技版…）裡的某一項時，記下名稱與扣多少。
  // 單價 price 一律是「扣完後」的金額，原價 = price + 扣項合計，所以總額、貸款、成交都自動跟著對。
  function setItemDeductions(id, nextRows) {
    setItems((list) => list.map((it) => {
      if (it.id !== id) return it;
      const base = (Number(it.price) || 0) + deductionTotal(it.deductions);
      return { ...it, deductions: nextRows, price: String(Math.max(0, base - deductionTotal(nextRows))) };
    }));
  }

  function addItem() {
    setItems((list) => [...list, {
      id: generateId('qi'), name: '', price: '', pending: false, gift: false, kind: 'other', catalogId: null, discounts: [],
    }]);
  }

  function addExtraAddon() {
    const name = extraAddon.name.trim();
    if (!name || (!extraAddon.pending && !(Number(extraAddon.price) > 0))) return;
    const value = {
      id: generateId('qi'),
      name,
      price: extraAddon.pending ? '' : String(Math.max(0, Number(extraAddon.price) || 0)),
      pending: !!extraAddon.pending,
      gift: false,
      kind: 'addon',
      catalogId: null,
      discounts: [],
    };
    setItems((list) => {
      const emptyIdx = list.findIndex((item) => !item.name.trim() && !Number(item.price));
      if (emptyIdx === -1) return [...list, value];
      return list.map((item, index) => (index === emptyIdx ? { ...item, ...value, id: item.id } : item));
    });
    setExtraAddon({ name: '', price: '', pending: false });
  }

  function removeItem(id) {
    setItems((list) => (list.length > 1 ? list.filter((it) => it.id !== id) : list));
  }

  function setCentralItemDiscount(itemId, amount) {
    setItems((list) => list.map((item) => {
      if (item.id !== itemId) return item;
      const value = Math.min(Math.max(0, Number(item.price) || 0), Math.max(0, Number(amount) || 0));
      return {
        ...item,
        gift: false,
        discounts: value > 0 ? [{
          id: `pricing-discount:${item.id}`,
          name: '優惠',
          amount: String(value),
        }] : [],
      };
    }));
  }

  function addGeneralDiscount(row = null) {
    const value = row ? normalizeDiscount(row) : { name: '優惠折扣', amount: 0, funding: 'company' };
    setGeneralDiscounts((list) => [...list, {
      id: generateId('discount'), name: value.name, amount: value.amount ? String(value.amount) : '',
      funding: value.funding || 'company',
    }]);
  }

  function setGeneralDiscount(id, patch) {
    setGeneralDiscounts((list) => list.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function removeGeneralDiscount(id) {
    setGeneralDiscounts((list) => list.filter((row) => row.id !== id));
  }

  function makeQuotePayload() {
    return {
      ...(quote || {}),
      id: quoteId,
      clientId: client?.id || linkedClientId || null,
      caseId: linkedCaseId || null,
      date: quote?.date || dayjs().format('YYYY-MM-DD'),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      planName: planName.trim(),
      model: model.trim(),
      modelYear: Number(modelYear) || null,
      modelId,
      excludeVehiclePrice,
      noOptionCategories: reviewedNoOptionCategories,
      items: selectedItems.map((it) => ({
        id: it.id,
        catalogId: it.catalogId || null,
        kind: it.kind || 'other',
        name: it.name.trim(),
        price: it.pending ? 0 : (Number(it.price) || 0),
        pending: !!it.pending,
        gift: !!it.gift,
        ...(it.giftFrom ? { giftFrom: it.giftFrom } : {}),
        quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
        description: withWarrantyDescription(
          quotePresets.addons.find((addon) => addon.id === it.catalogId),
          it.description,
          !!it.tailgateAccessoriesIncluded,
        ),
        ...(it.tailgateAccessoriesIncluded ? { tailgateAccessoriesIncluded: true } : {}),
        note: String(it.note || '').trim(),
        optionLabel: String(it.optionLabel || choiceLabelOf(quotePresets.addons.find((addon) => addon.id === it.catalogId)) || '').trim(),
        optionValue: String(it.optionValue || '').trim(),
        bodyHeightCm: Number(it.bodyHeightCm) > 0 ? Number(it.bodyHeightCm) : null,
        requirementStatus: it.requirementStatus || null,
        vendorInquiryNote: String(it.vendorInquiryNote || '').trim(),
        bundlePricingMode: it.bundlePricingMode || null,
        bundleIncludedIds: Array.isArray(it.bundleIncludedIds) ? [...it.bundleIncludedIds] : null,
        bundleExcludedIds: Array.isArray(it.bundleExcludedIds) ? [...it.bundleExcludedIds] : [],
        backendCustom: !!it.backendCustom,
        deductions: it.pending || it.gift ? [] : (it.deductions || [])
          .filter((row) => String(row.name || '').trim() && Number(row.amount) > 0)
          .map((row) => ({ id: row.id, name: String(row.name).trim(), amount: Number(row.amount) || 0 })),
        discounts: it.pending || it.gift ? [] : (it.discounts || [])
          .filter((row) => row.name.trim() && Number(row.amount) > 0)
          .map((row) => ({ id: row.id, name: row.name.trim(), amount: Number(row.amount) || 0 })),
      })),
      generalDiscounts: validGeneralDiscounts.map((row) => ({
        id: row.id, name: row.name.trim(), amount: Number(row.amount) || 0,
        funding: row.funding === 'sales' ? 'sales' : 'company',
      })),
      originalTotal: totals.originalTotal,
      itemDiscountTotal: totals.itemDiscountTotal,
      generalDiscountTotal: totals.generalDiscountTotal,
      profitDiscountTotal: totals.profitDiscountTotal,
      discountTotal: totals.discountTotal,
      giftValueTotal: totals.giftValueTotal,
      customerBenefitTotal: totals.customerBenefitTotal,
      total,
      heightEstimateSettings: {
        drive: heightEstimateSettings.drive || '',
        mode: heightEstimateSettings.mode === 'limited' ? 'limited' : 'general',
        clearanceCm: Number(heightEstimateSettings.clearanceCm) > 0 ? Number(heightEstimateSettings.clearanceCm) : '',
        reserveCm: heightEstimateSettings.reserveCm === '' ? '' : Math.max(0, Number(heightEstimateSettings.reserveCm) || 0),
        vehicleHeightCm: heightEstimateSettings.vehicleHeightCm === '' ? '' : Math.max(0, Number(heightEstimateSettings.vehicleHeightCm) || 0),
      },
      requirements: requirements.trim(),
      note: note.trim(),
      loan: { down: effectiveDown, months: selMonths, rate: annualRate },
      text: `報價單：${model.trim() || '未填車型'}｜${selectedItems.map((i) => i.name.trim()).join('、')}`,
    };
  }

  function pricingForCurrentQuote() {
    const draft = makeQuotePayload();
    const existing = pricingRecords.find((row) => row.id === `quote:${quoteId}`)
      || (wipMeta?.copySourceId ? quoteCopyPricingSeed(pricingRecords.find((row) => row.id === `quote:${wipMeta.copySourceId}`)) : null);
    return buildPricingRecord({ quote: draft, costCatalog, existing });
  }

  function confirmAddonReview() {
    const vehicleRow = items.find((item) => item.kind === 'vehicle');
    if (hasSelectedModel && !excludeVehiclePrice && vehicleRow && !vehicleRow.pending && !(Number(vehicleRow.price) > 0)) {
      setExportError('請先填寫車輛售價，若只報改裝請勾選不含車輛售價。');
      return false;
    }
    if (fitConflicts.length) {
      setExportError(`目前車型有 ${fitConflicts.length} 項不適用配件。請先核對並修正配件，再儲存或出圖。`);
      reviewCurrentModel();
      return false;
    }
    const missingChoice = selectedItems.find((item) => {
      const addon = quotePresets.addons.find((candidate) => candidate.id === item.catalogId);
      return hasChoices(addon) && !isChoiceComplete(addon, item.optionValue);
    });
    if (missingChoice) {
      const addon = quotePresets.addons.find((candidate) => candidate.id === missingChoice.catalogId);
      setExportError(`請先選擇「${missingChoice.name}」的${missingChoiceLabels(addon, missingChoice.optionValue).join('、')}。`);
      return false;
    }
    const ruleMessage = tailgateSupportMissing(selectedItems, quotePresets.addons);
    if (ruleMessage) {
      setExportError(ruleMessage);
      return false;
    }
    // 不再逐一確認 27 個配件分類，也不跳原生確認視窗。
    return true;
  }

  function closeExportPreview() {
    setExportedImage(null);
    setExportError('');
  }

  function openTextQuote() {
    if (!confirmAddonReview()) return;
    setTextCopyStatus('');
    setShowTextQuote(true);
  }

  async function copyTextQuote() {
    try {
      await navigator.clipboard.writeText(textQuote);
      setTextCopyStatus('已複製，可直接貼到 LINE');
      const note = await noteQuoteSent();
      if (note) setTextCopyStatus(`已複製，可直接貼到 LINE・${note}`);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = textQuote;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      setTextCopyStatus(copied ? '已複製，可直接貼到 LINE' : '無法自動複製，請長按文字全選複製');
    }
  }

  function downloadExportedImage() {
    if (!exportedImage) return;
    const a = document.createElement('a');
    a.href = exportedImage.url;
    a.download = exportedImage.fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    noteQuoteSent();
  }

  function openExportedImage() {
    if (!exportedImage) return;
    const opened = window.open(exportedImage.url, '_blank', 'noopener');
    if (!opened) window.location.href = exportedImage.url;
  }

  async function shareExportedImage() {
    if (!exportedImage) return;
    setExportError('');
    if (navigator.canShare?.({ files: [exportedImage.file] }) && navigator.share) {
      try {
        // 由「分享／存到相簿」按鈕直接呼叫，保留手機要求的使用者點擊權限。
        await navigator.share({ files: [exportedImage.file], title: exportedImage.fileName });
        noteQuoteSent();
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setExportError('這台手機無法直接分享，請改按「開啟圖片」後長按儲存。');
        return;
      }
    }
    downloadExportedImage();
  }

  // 先把整張報價單輸出成 PNG 預覽，再讓使用者以第二次點擊分享／儲存。
  async function downloadImage() {
    const src = previewRef.current;
    if (!src || capturing) return;
    if (!confirmAddonReview()) return;
    setCapturing(true);
    setExportError('');
    // 複製一份到頁面底層、完整展開（脫離捲動容器），避免 WebKit 不繪製超出畫面很遠的元素。
    const clone = src.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = '0';
    clone.style.left = '-10000px';
    clone.style.zIndex = '1';
    clone.style.pointerEvents = 'none';
    clone.style.margin = '0';
    clone.style.transform = 'none';
    clone.style.maxHeight = 'none';
    clone.style.overflow = 'visible';
    clone.style.width = `${src.offsetWidth}px`; // 保持與畫面上相同的斷行
    document.body.appendChild(clone);
    try {
      if (document.fonts?.ready) {
        await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 1500))]);
      }
      const width = Math.max(1, clone.offsetWidth);
      const height = Math.max(1, clone.offsetHeight);
      // iOS Safari 的大畫布容易失敗；保留清晰度，同時將總像素控制在安全範圍。
      const pixelBudgetScale = Math.sqrt(8_000_000 / (width * height));
      const dimensionScale = Math.min(8192 / width, 8192 / height);
      const scale = Math.max(1, Math.min(2, window.devicePixelRatio || 1, pixelBudgetScale, dimensionScale));
      const capture = html2canvas(clone, {
        scale, backgroundColor: '#ffffff', useCORS: true, logging: false,
        imageTimeout: 4000, removeContainer: true,
        width, height, windowWidth: width, windowHeight: height,
      });
      const canvas = await Promise.race([
        capture,
        new Promise((_, reject) => setTimeout(() => reject(new Error('capture timeout')), 20000)),
      ]);
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('capture failed');
      const fileName = `報價單-${(customerName || (client?.pendingCustomerDetails ? '貴賓' : client?.name) || '客戶').replace(/[\\/:*?"<>|]/g, '')}-${dayjs().format('YYYYMMDD')}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      setExportedImage((previous) => {
        if (previous?.url) URL.revokeObjectURL(previous.url);
        return { blob, file, fileName, url: URL.createObjectURL(blob) };
      });
    } catch (error) {
      console.error('quote image export failed', error);
      setExportError(error?.message === 'capture timeout'
        ? '圖片產生超過 20 秒，已自動停止。請先關閉其他 App 後重試，或改用 LINE 文字版。'
        : '圖片產生失敗。請先重新開啟這張報價；若仍失敗，請回報手機型號與瀏覽器。');
    } finally {
      if (clone.parentNode) clone.parentNode.removeChild(clone);
      setCapturing(false);
    }
  }

  async function handleRecord(_event, confirmAfterSave = false) {
    if (recordSaving) return;
    setCustomerError(''); setCaseError(''); setRecordError(''); setExportError('');
    if (!confirmAddonReview()) return;
    if (!client?.id && customerMode === 'new' && !customerName.trim()) {
      setCustomerError('請先填客戶姓名／公司名，才能建立客戶。');
      return;
    }
    if (!client?.id && customerMode === 'existing' && !linkedClientId) {
      setCustomerError('請先選擇要連結的既有客戶。');
      return;
    }
    const effectiveClientId = client?.id || (customerMode === 'existing' ? linkedClientId : null);
    const activeCases = cases.filter((row) => row.clientId === effectiveClientId && !['completed', 'closed'].includes(row.status));
    if (effectiveClientId && activeCases.length > 1 && !linkedCaseId) {
      setCaseError('這位客戶有多筆進行中案件，請先選擇報價要歸入哪一筆。');
      return;
    }
    const payload = makeQuotePayload();
    setRecordSaving(true);
    setRecordError('');
    try {
      await onSaveQuote({
        ...payload,
        clientId: client?.id || (customerMode === 'existing' ? linkedClientId : null),
        _customerMode: client?.id ? 'existing' : customerMode,
        _pricingRecord: pricingForCurrentQuote(),
        _confirmAfterSave: Boolean(confirmAfterSave),
      });
      clearQuoteWip();
      if (confirmAfterSave) onRequestConfirmDeal?.(quoteId);
    } catch (cause) {
      setRecordError(cause?.message || '儲存報價失敗，請重試。');
    } finally {
      setRecordSaving(false);
    }
  }

  const previewGroups = [
    { key: 'vehicle', label: '車輛', rows: sortQuoteRows(selectedItems.filter((item) => item.kind === 'vehicle')) },
    { key: 'addon', label: '專屬改裝', rows: sortQuoteRows(selectedItems.filter((item) => item.kind === 'addon')) },
    { key: 'other', label: '其他費用', rows: sortQuoteRows(selectedItems.filter((item) => item.kind !== 'vehicle' && item.kind !== 'addon')) },
  ].filter((group) => group.rows.length > 0);

  // 沒有改動（或還沒選任何品項）就直接關閉，有改動才問一次
  const editSnapshot = JSON.stringify([model, items, note, requirements, customerName, planName]);
  const baselineRef = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => { baselineRef.current = editSnapshot; }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 編輯到一半自動暫存：重新整理後會回到這張報價（改動停手 0.5 秒就存）
  useEffect(() => {
    if (baselineRef.current === null || baselineRef.current === editSnapshot) return undefined;
    const timer = setTimeout(() => {
      saveQuoteWip({ isNew: !isEdit, customerMode, meta: wipMeta, payload: makeQuotePayload() });
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editSnapshot, planName, customerPhone, loan, generalDiscounts, heightEstimateSettings, linkedClientId, linkedCaseId, customerMode, modelYear, excludeVehiclePrice, noOptionCategories]);

  function requestClose() {
    if (selectedItems.length === 0) { onClose(); return; }
    if (baselineRef.current !== null && baselineRef.current === editSnapshot) { onClose(); return; }
    setShowCloseConfirm(true);
  }

  return (
    <>
      <div className="overlay" onClick={requestClose} />
      <div className="safe-screen fixed inset-0 z-50 overflow-y-auto px-4 flex items-start justify-center">
        <div className="bg-s1 rounded-2xl shadow-panel border border-bdr w-full max-w-md md:max-w-2xl p-4 md:p-5 anim-scale-in my-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-lg text-ink">🧾 {wipMeta?.copySourceId ? '編輯報價副本' : isEdit ? '編輯報價單' : '建立報價單'}</h3>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setShowCatalog(true)}
                className="btn-outline text-xs gap-1 py-1">📖 看型錄</button>
              <button onClick={requestClose} className="btn-ghost text-xl leading-none px-2 py-1" aria-label="關閉報價單">✕</button>
            </div>
          </div>
          {wipMeta?.copySourceId && <p role="status" className="mb-3 rounded-lg border border-teal/30 bg-teal/8 px-3 py-2 text-xs font-semibold text-ink-2">已帶入原方案，可直接調整。按儲存才會新增報價，原報價與成交紀錄不變。</p>}
          {/* 輸入區 */}
          <div className="space-y-2 mb-4">
            {!client?.id && (
              <div className="bg-s2 rounded-xl p-3 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-ink-2">👤 客戶資料</p>
                  <p className="text-[11px] text-ink-3 mt-0.5">不用先走接待流程；可在儲存報價時直接建立客戶。</p>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-s1 p-1 border border-bdr">
                  <button type="button" onClick={() => switchCustomerMode('new')}
                    className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${customerMode === 'new' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    建立新客戶
                  </button>
                  <button type="button" onClick={() => switchCustomerMode('existing')}
                    className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${customerMode === 'existing' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    連結既有
                  </button>
                  <button type="button" onClick={() => switchCustomerMode('quote-only')}
                    className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${customerMode === 'quote-only' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    只做報價
                  </button>
                </div>
                {customerMode === 'existing' ? (
                  <ClientSearchPicker clients={clients} value={linkedClientId} onPick={pickClient} />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input value={customerName} onChange={(e) => { setCustomerName(e.target.value); setCustomerError(''); }}
                      placeholder={customerMode === 'new' ? '客戶姓名／公司 *' : '報價抬頭（選填）'} className="w-full text-sm" />
                    <input value={customerPhone} onChange={(e) => { setCustomerPhone(e.target.value); setCustomerError(''); }}
                      placeholder="聯絡電話（選填）" className="w-full text-sm" />
                  </div>
                )}
                {customerMode === 'new' && (
                  <p className="text-[11px] text-ok">儲存後會自動進入「客戶」，客戶階段設為「報價」，並連結這張報價。</p>
                )}
                {duplicateClient && (
                  <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 flex items-center gap-2">
                    <p className="text-[11px] text-warn flex-1">已有{duplicateClient.reason === 'phone' ? '相同電話' : '同名'}客戶「{duplicateClient.client.name}」。</p>
                    <button type="button" className="btn-outline text-[10px] px-2 py-1 shrink-0"
                      onClick={() => { setCustomerMode('existing'); pickClient(duplicateClient.client.id); }}>
                      改為連結
                    </button>
                  </div>
                )}
                {customerError && <p role="alert" className="text-xs text-danger">{customerError}</p>}
              </div>
            )}
            {(client?.id || (customerMode === 'existing' && linkedClientId)) && (() => {
              const effectiveClientId = client?.id || linkedClientId;
              const activeCases = cases.filter((row) => row.clientId === effectiveClientId && !['completed', 'closed'].includes(row.status));
              return (
                <div className="rounded-xl border border-teal/30 bg-teal/8 px-3 py-2 space-y-2">
                  {activeCases.length === 1 && linkedCaseId === activeCases[0].id
                    ? <p className="truncate text-xs font-semibold text-teal">📁 歸入案件：{activeCases[0].type === 'modification' ? '改裝' : '買車'}・{activeCases[0].title || '未命名案件'}</p>
                    : <p className="text-xs font-semibold text-teal">📁 這張報價歸入哪筆案件</p>}
                  {activeCases.length === 1 && linkedCaseId === activeCases[0].id ? null : activeCases.length > 0 ? <ChipSelect value={linkedCaseId} onChange={(event) => { setLinkedCaseId(event.target.value); setCaseError(''); }} className="w-full text-sm">
                    {activeCases.length > 1 && <option value="">請選擇案件…</option>}
                    {activeCases.map((row) => <option key={row.id} value={row.id}>{row.type === 'modification' ? '改裝' : '買車'}・{row.title || '未命名案件'}</option>)}
                  </ChipSelect> : <p className="text-xs text-ink-2">儲存後會自動建立一筆新案件。</p>}
                  {caseError && <p role="alert" className="text-xs text-danger">{caseError}</p>}
                </div>
              );
            })()}
            <div className="rounded-xl border border-bdr bg-s1 p-3">
              <label htmlFor="quote-plan-name" className="block text-xs font-bold text-ink-2">📝 報價名稱（選填）</label>
              <p className="mt-0.5 text-[11px] text-ink-3">同一位客戶做好幾種方案時，自己寫名稱分開，客戶看得到。</p>
              <input id="quote-plan-name" value={planName} onChange={(e) => setPlanName(e.target.value)} maxLength={40} autoComplete="off"
                placeholder="例：B方案 (外觀＋實用)" className="mt-2 min-h-11 w-full text-sm font-semibold" />
            </div>
            {(quote?.internalHeightPlanSummary || quote?.pendingRequirements?.length > 0) && (
              <details className="rounded-xl border border-warn/35 bg-warn/10 p-3" defaultOpen={quote?.pendingRequirements?.length > 0}>
                <summary className="cursor-pointer text-sm font-semibold text-warn">⚠️ 接待需求與施工檢查（僅內部顯示）</summary>
                <div className="mt-3 space-y-3">
                  {quote?.pendingRequirements?.length > 0
                    ? <div><p className="text-xs font-semibold text-warn mb-2">這是初步報價，仍待確認：</p><div className="flex flex-wrap gap-1.5">{quote.pendingRequirements.map((item) => <span key={item} className="badge bg-s1 text-ink-2">○ {item}</span>)}</div></div>
                    : <p className="text-xs text-ok">高度與改裝需求目前沒有缺漏項目。</p>}
                  {quote?.internalHeightPlanSummary && <pre className="whitespace-pre-wrap rounded-lg bg-s1 border border-bdr p-3 text-xs leading-relaxed font-sans">{quote.internalHeightPlanSummary}</pre>}
                  <p className="text-[11px] text-ink-3">此區不會出現在客戶報價圖片；未確認項目仍可先報初步價格，但不能視為施工規格已確認。</p>
                </div>
              </details>
            )}
            <div role="group" aria-label="車型" className="rounded-xl border border-bdr bg-s1 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-2">車型</span>
                {hasSelectedModel && <button type="button" aria-label={showModelPicker ? "取消更換" : "更換車型"}
                  onClick={() => { setShowModelPicker((v) => !v); setCustomModel(model); setCustomYear(modelYear); }}
                  className="btn-outline min-h-11 px-3 text-sm font-bold text-teal">{showModelPicker ? '取消更換' : '更換車型'}</button>}
              </div>
              {hasSelectedModel && <div className="rounded-lg border border-teal/50 bg-teal/10 px-3 py-2 text-sm font-bold text-ink">
                ✓ {modelYear ? `${modelYear} ` : ''}{model}
              </div>}
              {(!hasSelectedModel || showModelPicker) && <div className="space-y-1.5">
                <p className="text-xs text-ink-3">{hasSelectedModel ? '選擇新車型，系統會重新核對車價及已選配件。型錄為當前年式；其他年式請自己輸入車名／年式。' : '請選擇車型'}</p>
                {(quotePresets.models || []).map((m) => (
                  <button key={m.id} type="button" onClick={() => requestModelChange(m)}
                    className={`flex w-full min-h-12 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${modelId === m.id ? 'border-teal bg-teal/10' : 'border-bdr'}`}>
                    <span className="min-w-0 flex-1 text-ink">{m.name}</span>
                    <span className="shrink-0 font-bold text-teal">{formatMoney(m.price)}</span>
                  </button>
                ))}
                <details className="rounded-lg border border-bdr">
                  <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-ink-2">自己輸入車名／年式</summary>
                  <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 border-t border-bdr p-2">
                    <input type="number" min="2000" max="2100" value={customYear}
                      onChange={(e) => setCustomYear(e.target.value)} aria-label="車輛年式"
                      placeholder="年式" className="w-full text-sm" />
                    <input value={customModel} onChange={(e) => setCustomModel(e.target.value)}
                      aria-label="自訂車名" placeholder="例：單廂三人座 手排六速" className="flex-1 min-w-0 text-sm" />
                    <button type="button" disabled={!customModel.trim() || !/^\d{4}$/.test(customYear) || Number(customYear) < 2000 || Number(customYear) > 2100} onClick={() => {
                      const matched = (quotePresets.models || []).find((m) => m.name === customModel.trim());
                      requestModelChange({ ...(matched || { id: null, name: customModel }), year: customYear }, { isCustom: !matched });
                    }} className="btn-outline col-span-2 min-h-11 text-xs">套用自訂車型</button>
                  </div>
                </details>
              </div>}
              {modelChangeNotice && <p role="status" className="rounded-lg border border-ok/30 bg-ok/10 p-2 text-xs font-semibold text-ink">{modelChangeNotice}</p>}
              {fitConflicts.length > 0 && (
                <div className="rounded-lg border border-danger/40 bg-danger/10 p-2 space-y-1">
                  <p className="text-xs font-bold text-danger">目前有 {fitConflicts.length} 項配件與車型不符</p>
                  {fitConflicts.map(({ item, reason }) => <p key={item.id} className="text-[11px] text-ink-2">{item.name}：{reason}</p>)}
                  <button type="button" onClick={reviewCurrentModel} className="btn-outline w-full min-h-11 text-sm font-bold">核對並修正配件</button>
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                <input type="checkbox" checked={excludeVehiclePrice}
                  onChange={(event) => toggleVehiclePrice(event.target.checked)} />
                此單只報改裝，不含車輛售價
              </label>
              {excludeVehiclePrice && <p className="text-[11px] text-ink-3">保留車型供選配與成本比對；車價不計入總額，也不顯示在報價圖片。</p>}
            </div>

            {/* 選購配件（依類別分組、組內金額由高到低；可展開看產品介紹） */}
            {quotePresets.addons.length > 0 && (
              <div className="bg-s2 rounded-xl p-2.5 md:p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-2">🚚 選購配件</span>
                  <button type="button" onClick={() => setShowDesc((v) => !v)}
                    className={`text-[11px] px-2 py-0.5 rounded-full transition-colors ${
                      showDesc ? 'bg-accent text-on-accent' : 'text-accent hover:bg-accent/10'}`}>
                    {showDesc ? '✓ 顯示介紹中' : '📖 看產品介紹'}
                  </button>
                </div>
                <p className="text-[10px] text-ink-3 -mt-1">點分類展開、點一下就加入；總價在最下面隨時看得到。</p>
                <div className="relative">
                  <input type="search" value={addonSearch} onChange={(e) => setAddonSearch(e.target.value)}
                    aria-label="搜尋配件" placeholder="🔎 搜尋配件（例：帆布、行車、鋁圈）" autoComplete="off"
                    className="min-h-11 w-full text-sm pr-16" />
                  {addonSearch && (
                    <button type="button" onClick={() => setAddonSearch('')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-9 px-3 text-xs font-semibold text-accent">清除</button>
                  )}
                </div>
                {searchTokens.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-ink-2">
                      {searchResultCount > 0 ? `找到 ${searchResultCount} 項` : '沒有符合的配件，換個關鍵字試試'}
                    </p>
                    {searchGroups.map(([cat, list]) => (
                      <AddonCategoryCard key={`s-${cat}`} cat={cat} list={list}
                        aliases={quotePresets.addonCategoryAliases} expanded
                        isPicked={isPicked} reviewedNoOptionCategories={reviewedNoOptionCategories}
                        setExpandedAddonCategories={() => {}}
                        setNoOptionCategories={setNoOptionCategories} showDesc={showDesc} toggleLine={toggleLine}
                        bundleLocks={bundleLocks} allAddons={quotePresets.addons}
                        heightConfig={heightConfig} fitVariant={selectedVehicleVariant}
                        selectedItemForAddon={(addon) => items.find((item) => item.catalogId === addon.id || item.name.trim() === addon.name)}
                        updateVendorInquiryNote={(itemId, value) => setItem(itemId, { vendorInquiryNote: value })} onPickChoice={(itemId, patch) => setItem(itemId, patch)} />
                    ))}
                  </div>
                )}
                {searchTokens.length === 0 && addonSections.map((section) => {
                  if (!section.nested) {
                    const [cat, list] = section.groups[0];
                    return <AddonCategoryCard key={section.key} cat={cat} list={list}
                      aliases={quotePresets.addonCategoryAliases} expanded={!!expandedAddonCategories[cat]}
                      isPicked={isPicked} reviewedNoOptionCategories={reviewedNoOptionCategories}
                      setExpandedAddonCategories={setExpandedAddonCategories}
                      setNoOptionCategories={setNoOptionCategories} showDesc={showDesc} toggleLine={toggleLine}
                      bundleLocks={bundleLocks} allAddons={quotePresets.addons}
                      heightConfig={heightConfig} fitVariant={selectedVehicleVariant}
                      selectedItemForAddon={(addon) => items.find((item) => item.catalogId === addon.id || item.name.trim() === addon.name)}
                      updateVendorInquiryNote={(itemId, value) => setItem(itemId, { vendorInquiryNote: value })} onPickChoice={(itemId, patch) => setItem(itemId, patch)} />;
                  }
                  const expanded = !!expandedAddonSections[section.key];
                  const itemCount = section.groups.reduce((total, [, list]) => total + list.length, 0);
                  const pickedCount = section.groups.reduce((total, [, list]) =>
                    total + list.filter((addon) => isPicked(addon)).length, 0);
                  const reviewedCount = section.groups.filter(([cat, list]) => reviewedNoOptionCategories.includes(cat)
                    || list.some((addon) => isPicked(addon))).length;
                  const complete = reviewedCount === section.groups.length;
                  const sectionCategories = section.groups.map(([cat]) => cat);
                  const sectionNoOptions = pickedCount === 0
                    && sectionCategories.every((cat) => reviewedNoOptionCategories.includes(cat));
                  const partiallyMarkedNoOptions = !sectionNoOptions && pickedCount === 0
                    && sectionCategories.some((cat) => reviewedNoOptionCategories.includes(cat));
                  const color = catColor(section.label);
                  return (
                    <div key={section.key} className="rounded-xl border-2 border-bdr/70 bg-s1/45 overflow-hidden">
                      <button type="button"
                        onClick={() => setExpandedAddonSections((current) => ({ ...current, [section.key]: !expanded }))}
                        aria-expanded={expanded} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
                        <span className="w-1.5 h-5 rounded-full shrink-0" style={{ background: color }} />
                        <span className="text-xs font-bold text-ink flex-1">{section.label}</span>
                        <span className="text-[10px] text-ink-3">{section.groups.length} 類・{itemCount} 項</span>
                        <span className={`text-[10px] rounded-full px-1.5 py-0.5 ${pickedCount ? 'text-ok bg-ok/10' : ''}`}>
                          {pickedCount ? `已選 ${pickedCount}` : ''}
                        </span>
                        <span className="text-xs text-ink-3">{expanded ? '▲' : '▼'}</span>
                      </button>
                      {expanded && (
                        <div className="border-t border-bdr/60 bg-s2/45 p-2 space-y-2">
                          {section.groups.map(([cat, list]) => (
                            <AddonCategoryCard key={cat} cat={cat} list={list}
                              aliases={quotePresets.addonCategoryAliases} expanded={!!expandedAddonCategories[cat]}
                              isPicked={isPicked} reviewedNoOptionCategories={reviewedNoOptionCategories}
                              setExpandedAddonCategories={setExpandedAddonCategories}
                              setNoOptionCategories={setNoOptionCategories} showDesc={showDesc} toggleLine={toggleLine}
                              bundleLocks={bundleLocks} allAddons={quotePresets.addons}
                              heightConfig={heightConfig} fitVariant={selectedVehicleVariant}
                              selectedItemForAddon={(addon) => items.find((item) => item.catalogId === addon.id || item.name.trim() === addon.name)}
                              updateVendorInquiryNote={(itemId, value) => setItem(itemId, { vendorInquiryNote: value })} onPickChoice={(itemId, patch) => setItem(itemId, patch)} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {selectedBodyPlans.length > 0 && (
              <section className="rounded-xl border-2 border-accent/30 bg-accent/5 p-3 space-y-3">
                <div>
                  <p className="text-sm font-bold text-ink">📏 這台車的箱體／帆布能做多高？</p>
                  <p className="mt-0.5 text-[11px] text-ink-3">車型和底盤配件已自動帶入，直接看下面答案即可。</p>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-s2 p-1">
                  {[['', `自動${inferredDrive ? `（${inferredDrive}）` : ''}`], ['2WD', '2WD'], ['4WD', '4WD']].map(([value, label]) => (
                    <button key={value || 'auto'} type="button"
                      onClick={() => setHeightEstimateSettings((current) => ({ ...current, drive: value }))}
                      className={`min-h-11 rounded-lg px-1 text-xs font-semibold ${heightEstimateSettings.drive === value ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <label className="block text-[10px] text-ink-3">車頭實測總高（cm，可留空自動使用所選車型）
                  <input type="number" inputMode="decimal" min="0" value={heightEstimateSettings.vehicleHeightCm}
                    onChange={(event) => setHeightEstimateSettings((current) => ({ ...current, vehicleHeightCm: event.target.value }))}
                    placeholder={selectedVehicleVariant ? `自動 ${selectedVehicleVariant.heightMm / 10} cm` : '請輸入實測高度'}
                    className="mt-1 min-h-11 w-full text-sm" />
                </label>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-s2 p-1">
                  <button type="button" onClick={() => setHeightEstimateSettings((current) => ({ ...current, mode: 'general' }))}
                    className={`min-h-11 rounded-lg px-2 text-xs font-semibold ${heightEstimateSettings.mode !== 'limited' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    一般控制 {heightConfig.generalControlCm} cm
                  </button>
                  <button type="button" onClick={() => setHeightEstimateSettings((current) => ({ ...current, mode: 'limited' }))}
                    className={`min-h-11 rounded-lg px-2 text-xs font-semibold ${heightEstimateSettings.mode === 'limited' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    地下室／限高場所
                  </button>
                </div>
                {heightEstimateSettings.mode === 'limited' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] text-ink-3">場所限高（cm）
                      <input type="number" inputMode="decimal" min="0" value={heightEstimateSettings.clearanceCm}
                        onChange={(event) => setHeightEstimateSettings((current) => ({ ...current, clearanceCm: event.target.value }))}
                        placeholder="例如 240" className="mt-1 min-h-11 w-full text-sm" />
                    </label>
                    <label className="text-[10px] text-ink-3">安全預留（cm）
                      <input type="number" inputMode="decimal" min="0" value={heightEstimateSettings.reserveCm}
                        onChange={(event) => setHeightEstimateSettings((current) => ({ ...current, reserveCm: event.target.value }))}
                        placeholder={String(heightConfig.basementReserveCm)} className="mt-1 min-h-11 w-full text-sm" />
                    </label>
                  </div>
                )}
                {heightEstimateSettings.mode === 'limited' && heightCapacity.controlTotalCm != null && (
                  <div className="rounded-xl border-2 border-warn/45 bg-warn/10 p-3">
                    <p className="text-[11px] font-bold text-ink-2">地下室結果</p>
                    <div className="mt-2 space-y-2">
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-s1/80 px-3 py-2">
                        <span className="text-xs font-bold text-ink-2">1. 最高能做</span>
                        <strong className="text-lg text-accent">{heightCapacity.availableCm} cm</strong>
                      </div>
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-s1/80 px-3 py-2">
                        <span className="text-xs font-bold text-ink-2">2. 建議下單</span>
                        <strong className="text-lg text-ink">{heightCapacity.recommendedCm} cm 以下</strong>
                      </div>
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-s1/80 px-3 py-2">
                        <span className="text-xs font-bold text-ink-2">3. 做完還剩</span>
                        <strong className={`text-lg ${undergroundBodyEstimate == null ? 'text-ink-3' : undergroundBodyEstimate.kind === 'danger' ? 'text-danger' : undergroundBodyEstimate.kind === 'warning' ? 'text-warn' : 'text-ok'}`}>
                          {undergroundBodyEstimate == null ? '先填預計高度' : undergroundBodyEstimate.marginCm < 0 ? `超高 ${Math.abs(undergroundBodyEstimate.marginCm)} cm` : `${undergroundBodyEstimate.marginCm} cm`}
                        </strong>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] font-semibold text-ink-3">限高 {heightCapacity.clearanceCm} cm｜貨斗 {heightCapacity.adjustedBedCm} cm｜安全預留 {heightCapacity.reserveCm} cm</p>
                  </div>
                )}
                {heightEstimateSettings.mode !== 'limited' && <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <QuoteHeightMetric label="車尾目前狀況" value={suspensionPlan} />
                    <QuoteHeightMetric label="貨斗底板離地" value={heightCapacity.adjustedBedCm == null ? '待選車型' : `${heightCapacity.adjustedBedCm} cm`} />
                    <QuoteHeightMetric label="車頭高度" value={heightCapacity.vehicleHeightCm == null ? '待補資料' : `${heightCapacity.vehicleHeightCm} cm`} />
                    <QuoteHeightMetric label="要跟車頭一樣高，請做" value={heightCapacity.cabLevelBodyHeightCm == null ? '待補資料' : `${heightCapacity.cabLevelBodyHeightCm} cm`} emphasis />
                    <QuoteHeightMetric label={`${heightCapacity.controlTotalCm || heightConfig.generalControlCm} cm 總高下最多可做`} value={heightCapacity.availableCm == null ? '待補資料' : `${heightCapacity.availableCm} cm`} emphasis />
                    <QuoteHeightMetric label="建議保守抓在" value={heightCapacity.recommendedCm == null ? '待補資料' : `${heightCapacity.recommendedCm} cm 以下`} emphasis />
                  </div>
                  {heightCapacity.vehicleHeightCm != null && heightCapacity.adjustedBedCm != null && (
                    <p className="rounded-lg border border-bdr bg-s2 px-3 py-2 text-xs leading-relaxed text-ink-2">
                      想跟車頭做齊：箱體／帆布從貨斗底板往上做約 <strong className="text-accent">{heightCapacity.cabLevelBodyHeightCm} cm</strong>。
                    </p>
                  )}
                </>}
                <div className="space-y-2">
                  {selectedBodyPlans.map(({ item, presetCm, bodyHeightCm, estimate }) => (
                    <div key={item.id} className="rounded-xl border border-bdr bg-s1 p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">{item.name}</p>
                        {presetCm != null && <span className="badge shrink-0 bg-accent/10 text-accent">預設約 {presetCm} cm</span>}
                      </div>
                      {presetCm == null && (
                        <label className="block text-[10px] text-ink-3">廠商預計做的高度（從貨斗底板往上量）
                          <input type="number" inputMode="decimal" min="0" value={item.bodyHeightCm ?? ''}
                            onChange={(event) => setItem(item.id, { bodyHeightCm: event.target.value })}
                            placeholder="輸入廠商預計高度" className="mt-1 min-h-11 w-full text-sm" />
                        </label>
                      )}
                      {bodyHeightCm == null ? (
                        <p className="text-xs font-semibold text-warn">還沒填廠商要做的高度，目前只能先看最多能做多高。</p>
                      ) : estimate.estimatedTotalCm == null ? (
                        <p className="text-xs font-semibold text-warn">請先確認 2WD／4WD 與限高條件。</p>
                      ) : (
                        <div className="space-y-1.5">
                          <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${estimate.kind === 'danger' ? 'bg-danger/10 text-danger' : estimate.kind === 'warning' ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok'}`}>
                            預估完工總高約 {estimate.estimatedTotalCm} cm；
                            {estimate.kind === 'danger' ? `超過控制值 ${Math.abs(estimate.marginCm)} cm` : estimate.kind === 'warning' ? `只剩 ${estimate.marginCm} cm，接近上限` : `尚有 ${estimate.marginCm} cm 空間`}。
                          </p>
                          {estimate.cabLevelDeltaCm != null && (
                            <p className="text-[11px] font-semibold text-ink-2">
                              相對車頭：{estimate.cabLevelDeltaCm === 0 ? '約與車頭等高' : estimate.cabLevelDeltaCm > 0 ? `約高出車頭 ${estimate.cabLevelDeltaCm} cm` : `約低於車頭 ${Math.abs(estimate.cabLevelDeltaCm)} cm`}。
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[10px] leading-relaxed text-warn">⚠️ 理論上限不是施工保證值；仍須實車量測、確認最高突出物、空載／載重差異，並由合法車身廠及監理檢驗確認。</p>
              </section>
            )}
            {/* 優惠折扣範本：加入後才出現可編輯欄位 */}
            {quotePresets.subsidies.length > 0 && (
              <div className="flex gap-1.5 flex-wrap items-center">
                <span className="text-[11px] text-ink-3 shrink-0">🏷 優惠範本：</span>
                {quotePresets.subsidies.map((s) => (
                  <button key={s.id} type="button" onClick={() => addGeneralDiscount(s)}
                    className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg border text-ok border-ok/40 hover:bg-ok/10">
                    ＋ {s.name} -{formatMoney(Math.abs(s.amount))}
                  </button>
                ))}
              </div>
            )}
            <details className="rounded-xl border border-bdr">
              <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-ink-2">＋ 加入型錄沒有的配件</summary>
              <div className="border-t border-bdr p-2">
            <div className="rounded-xl border border-accent/35 bg-accent/5 p-3 space-y-2">
              <div>
                <p className="text-xs font-semibold text-ink-2">➕ 額外配件／未列配件</p>
                <p className="text-[10px] text-ink-3 mt-0.5">型錄沒有的配件可自行輸入；贈送項目須由後台利潤試算核定。</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <input value={extraAddon.name}
                  onChange={(e) => setExtraAddon((value) => ({ ...value, name: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') addExtraAddon(); }}
                  placeholder="額外配件名稱" className="w-full text-sm" />
                <input type="number" min="0" value={extraAddon.price}
                  onChange={(e) => setExtraAddon((value) => ({ ...value, price: e.target.value }))}
                  disabled={extraAddon.pending}
                  placeholder={extraAddon.pending ? '待確認' : '金額'} className="w-full text-sm disabled:opacity-40" />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="flex items-center gap-2 text-[11px] text-ink-2 cursor-pointer min-h-11">
                  <input type="checkbox" checked={extraAddon.pending}
                    onChange={(e) => setExtraAddon((value) => ({
                      ...value, pending: e.target.checked, price: e.target.checked ? '' : value.price,
                    }))} />
                  待廠商報價
                </label>
                <button type="button" onClick={addExtraAddon}
                  disabled={!extraAddon.name.trim() || (!extraAddon.pending && !(Number(extraAddon.price) > 0))}
                  className="btn-primary text-xs shrink-0 disabled:opacity-40">加入報價</button>
              </div>
            </div>
            <div className="flex gap-2 text-[11px] font-medium text-ink-3">
              <span className="flex-1">項目名稱</span>
              <span className="w-28">金額／待廠商報價</span>
              <span className="w-4" />
            </div>
              </div>
            </details>
            {tailgateRuleMessage && <p role="alert" className="rounded-lg border-2 border-danger/60 bg-danger/10 px-3 py-2 text-sm font-bold text-danger">⚠️ {tailgateRuleMessage}</p>}
            {selectedItems.length > 0 && <p className="text-xs font-bold text-ink-2">已選項目（可改價、給優惠、選規格、扣項）</p>}
            {includedQuoteItems(items, excludeVehiclePrice).map((it, itemIndex) => {
              const selected = it.name.trim() && (it.pending || it.gift || Number(it.price) > 0);
              const discountSum = (it.discounts || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
              const needsColorNote = isPaintCombo(it.catalogId);
              const isModificationItem = it.kind === 'addon';
              const catalogAddon = quotePresets.addons.find((addon) => addon.id === it.catalogId);
              const heightImpact = addonHeightImpact(catalogAddon || it.catalogId, heightConfig);
              return (
                <div key={it.id} className="rounded-xl border-2 border-accent/45 bg-s1 shadow-card overflow-hidden">
                  <div className="flex flex-wrap items-start gap-2 bg-accent/15 border-b-2 border-accent/30 px-2.5 py-2">
                    <span className="shrink-0 mt-1.5 w-6 h-6 rounded-full bg-accent text-on-accent text-[11px] font-bold flex items-center justify-center">{itemIndex + 1}</span>
                    <textarea value={it.name} onChange={(e) => setItem(it.id, { name: e.target.value.replace(/\n/g, ' ') })}
                      rows={Math.min(3, Math.max(1, Math.ceil(String(it.name || '').length / 13)))}
                      placeholder="配件 / 保險 / 領牌…" aria-label="項目名稱"
                      className="flex-1 text-sm font-semibold min-w-0 resize-none leading-snug" />
                    <input type="number" min="0" value={it.price}
                      onChange={(e) => setItem(it.id, { price: e.target.value })}
                      disabled={it.pending} placeholder={it.pending ? '待廠商報價' : it.gift ? '贈送價值' : '0'}
                      aria-label="金額" className="order-last w-full text-sm disabled:opacity-40" />
                    <ConfirmDeleteButton onConfirm={() => removeItem(it.id)} ariaLabel="刪除此項目"
                      className="text-danger/50 hover:text-danger shrink-0 px-1" />
                  </div>
                  <div className="p-2.5 space-y-2.5">
                  {heightImpact && (
                    <p className="rounded-lg border border-warn/35 bg-warn/10 px-2.5 py-2 text-[11px] font-semibold text-warn leading-relaxed">
                      ⚠️ {heightImpact.detail}
                    </p>
                  )}
                  {hasChoices(catalogAddon) && (
                    <div className="rounded-lg border border-accent/30 bg-accent/5 p-2">
                      <ChoicePicker addon={catalogAddon} value={it.optionValue} small
                        onChange={(optionValue) => setItem(it.id, { optionLabel: choiceLabelOf(catalogAddon), optionValue })} />
                      {!isChoiceComplete(catalogAddon, it.optionValue) && <p className="mt-1.5 text-[10px] font-semibold text-warn">尚未選擇完，儲存或輸出前必須跟客戶確認。</p>}
                    </div>
                  )}
                  {catalogAddon?.allowQuantity && !it.pending && (
                    <div className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/5 p-2">
                      <span className="flex-1 text-xs font-semibold text-ink-2">數量（金額與成本會跟著乘）</span>
                      <button type="button" aria-label="減少數量" disabled={(Number(it.quantity) || 1) <= 1}
                        onClick={() => setItemQuantity(it, catalogAddon, (Number(it.quantity) || 1) - 1)}
                        className="min-h-11 min-w-11 rounded-lg border border-bdr text-lg font-bold disabled:opacity-30">−</button>
                      <span className="w-8 text-center text-base font-bold">{Number(it.quantity) || 1}</span>
                      <button type="button" aria-label="增加數量"
                        onClick={() => setItemQuantity(it, catalogAddon, (Number(it.quantity) || 1) + 1)}
                        className="min-h-11 min-w-11 rounded-lg border border-bdr text-lg font-bold">＋</button>
                    </div>
                  )}
                  {isModificationItem && (
                    <div className="rounded-lg border border-accent/25 bg-accent/5 p-2">
                      <label htmlFor={`item-note-${it.id}`} className="block text-[10px] font-medium text-ink-2 mb-1">
                        {needsColorNote ? '🎨 車色／施工備註' : '📝 項目備註'}
                      </label>
                      <textarea id={`item-note-${it.id}`} value={it.note || ''}
                        onChange={(e) => setItem(it.id, { note: e.target.value })}
                        placeholder={needsColorNote
                          ? '例如：珍珠白、消光黑、指定色號、施工要求…'
                          : '例如：安裝位置、尺寸、顏色、施工要求、客戶交代事項…'}
                        rows={2}
                        className="w-full min-h-11 resize-y text-xs" />
                    </div>
                  )}
                  {it.name.trim() && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-ink-3">
                        {it.pending
                          ? '此項待向廠商確認價格，暫不列入總額'
                          : it.gift
                          ? `此項贈送${Number(it.price) > 0 ? `・價值 ${formatMoney(it.price)}` : ''}`
                          : (it.discounts || []).length > 0
                          ? `已優惠 ${formatMoney(discountSum)}・折後 ${formatMoney(Math.max(0, Number(it.price) - discountSum))}`
                          : selected ? '此項目目前沒有優惠' : '請輸入金額或標記待廠商報價'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {!it.gift && <button type="button" onClick={() => setItem(it.id, {
                          pending: !it.pending, discounts: it.pending ? it.discounts : [],
                        })}
                          className={`text-[11px] rounded-lg border px-2 py-1 ${it.pending ? 'border-warn bg-warn/10 text-warn' : 'border-bdr text-ink-3'}`}>
                          {it.pending ? '✓ 待廠商報價' : '設為待廠商報價'}
                        </button>}
                        {it.gift && <span className="text-[11px] rounded-lg border border-ok bg-ok/10 text-ok px-2 py-1">🎁 後台核定贈送</span>}
                      </div>
                    </div>
                  )}
                  {selected && !it.pending && !it.gift && it.kind !== 'vehicle' && (
                    <ItemDeductions item={it} suggestions={deductionSuggestions(catalogAddon, quotePresets.addons)}
                      onChange={(rows) => setItemDeductions(it.id, rows)} />
                  )}
                  {selected && !it.pending && !it.gift && (
                    <div className="flex items-center gap-2 rounded-lg border border-ok/30 bg-ok/5 p-2">
                      <label htmlFor={`central-discount-${it.id}`} className="flex-1 min-w-0">
                        <span className="block text-[11px] font-semibold text-ink-2">單項優惠</span>
                        <span className="block text-[10px] text-ink-3">與後台利潤試算同步，此品項只保留一筆</span>
                      </label>
                      <input id={`central-discount-${it.id}`} type="number" min="0" max={Math.max(0, Number(it.price) || 0)}
                        value={(it.discounts || [])[0]?.amount || ''}
                        onChange={(e) => setCentralItemDiscount(it.id, e.target.value)}
                        placeholder="0" className="w-28 min-h-11 text-xs" />
                    </div>
                  )}
                  </div>
                </div>
              );
            })}
            <button onClick={addItem} className="btn-outline text-xs">＋ 新增其他費用</button>

            <div className="bg-ok/5 border border-ok/25 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-ink-2">🏷 總優惠折扣區</p>
                  <p className="text-[10px] text-ink-3">放不屬於單一項目的活動、補助或整單折抵。</p>
                </div>
                <button type="button" onClick={() => addGeneralDiscount()}
                  className="btn-outline text-[11px] shrink-0">＋ 新增優惠折扣</button>
              </div>
              {generalDiscounts.map((discount) => (
                <div key={discount.id} className="grid grid-cols-[minmax(0,1fr)_7rem_1.5rem] sm:grid-cols-[minmax(0,1fr)_7rem_13rem_1.5rem] gap-2 items-center">
                  <input value={discount.name}
                    onChange={(e) => setGeneralDiscount(discount.id, { name: e.target.value })}
                    placeholder="優惠名稱" className="flex-1 text-xs min-w-0" />
                  <input type="number" min="0" value={discount.amount}
                    onChange={(e) => setGeneralDiscount(discount.id, { amount: e.target.value })}
                    placeholder="折扣金額" className="w-full text-xs" />
                  <ChipSelect value={discount.funding || 'company'}
                    onChange={(e) => setGeneralDiscount(discount.id, { funding: e.target.value })}
                    aria-label={`${discount.name || '優惠'}負擔來源`}
                    className="col-span-2 sm:col-span-1 text-xs">
                    <option value="company">公司／活動負擔（不扣傭金）</option>
                    <option value="sales">業務讓利（扣利潤）</option>
                  </ChipSelect>
                  <button type="button" onClick={() => removeGeneralDiscount(discount.id)}
                    className="text-danger/50 hover:text-danger px-1 col-start-3 row-start-1 sm:col-start-4">✕</button>
                </div>
              ))}
              {generalDiscounts.length === 0 && <p className="text-[11px] text-ink-3">尚未加入優惠折扣。</p>}
            </div>

            {/* 貸款試算：只提供期數、利率與月付概算，不揭露配合公司或總利息。 */}
            <div className="bg-s2 rounded-lg p-2.5 space-y-2">
              <div>
                <p className="text-[11px] font-medium text-ink-2">🏦 貸款概算（選填）</p>
                <p className="text-[10px] text-ink-3 mt-1 leading-relaxed">預設用年利率 4.5% 試算；正式利率由貸款公司依客戶信用、金額與方案核定。</p>
              </div>
              <div>
                <p className="text-[11px] text-ink-3 mb-1">頭期款</p>
                <div className="flex gap-1.5 flex-wrap items-center">
                  {[0, 10, 20, 30].map((p) => {
                    const sel = loan.downPct === p;
                    return (
                      <button key={p} type="button"
                        onClick={() => setLoan((v) => ({ ...v, downPct: sel ? null : p, down: '' }))}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          sel ? 'bg-accent text-on-accent border-accent' : 'border-bdr text-ink-2 hover:bg-s3'}`}>
                        {p === 0 ? '頭款 0 元試算' : `${p}%`}
                      </button>
                    );
                  })}
                  <input type="number" min="0" placeholder="自訂金額"
                    value={loan.downPct != null ? '' : loan.down}
                    onChange={(e) => setLoan((v) => ({ ...v, down: e.target.value, downPct: null }))}
                    className="text-xs w-24" />
                </div>
                {effectiveDown > 0 && (
                  <p className="text-[10px] text-ink-3 mt-1">頭期 NT$ {formatMoney(effectiveDown)}</p>
                )}
              </div>
              <div>
                <p className="text-[11px] text-ink-3 mb-1">選擇期數（點一下算月付）</p>
                <div className="flex gap-1.5 flex-wrap">
                  {loanTerms.map((t) => {
                    const sel = selMonths === Number(t.months);
                    return (
                      <button key={t.months} type="button"
                        onClick={() => setLoan((v) => ({ ...v, months: sel ? '' : String(t.months) }))}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          sel ? 'bg-accent text-on-accent border-accent' : 'border-bdr text-ink-2 hover:bg-s3'}`}>
                        {t.months} 期
                      </button>
                    );
                  })}
                </div>
              </div>
              {monthlyPay > 0 && (
                <div className="bg-s1 rounded-lg px-3 py-2 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] text-ink-3">分 {selMonths} 期・年利率 {annualRate}% 概算</span>
                    <span className="text-sm text-ink">每月約 <strong className="text-accent text-base">NT$ {formatMoney(monthlyPay)}</strong></span>
                  </div>
                </div>
              )}
              {selMonths > 0 && monthlyPay === 0 && (
                <p className="text-[10px] text-ink-3">此期數尚未在「設定 → 報價選單」設定年利率</p>
              )}
              <p className="text-[10px] text-ink-3 leading-relaxed">以上僅供概算；實際利率、額度、頭期款與還款方式仍以金融機構正式核定為準。</p>
            </div>

            <details className="rounded-xl border border-bdr bg-s2/50 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-ink-2">更多選項（需求備忘、備註、業務資料）</summary>
              <div className="mt-3 space-y-2">
            <Field label="客戶需求／用途（內部備忘，不會出現在報價圖片）">
              <textarea value={requirements} onChange={(e) => setRequirements(e.target.value)} rows={3}
                placeholder="例：市場載貨、需要防滑底板、尾門載重與平台尺寸待確認…"
                className="w-full text-sm resize-y" />
            </Field>
            <Field label="備註">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2}
                placeholder="有效期限、交車條件…（也會帶進選配表）" className="w-full text-sm resize-y" />
            </Field>
            <div className="flex gap-2">
              <Field label="業務姓名" className="flex-1">
                <input value={profile.name} onChange={(e) => saveProfile({ ...profile, name: e.target.value })}
                  className="w-full text-sm min-w-0" />
              </Field>
              <Field label="聯絡電話" className="flex-1">
                <input value={profile.phone} onChange={(e) => saveProfile({ ...profile, phone: e.target.value })}
                  className="w-full text-sm min-w-0" />
              </Field>
            </div>
              </div>
            </details>
          </div>

          {/* 報價單預覽 — 固定淺色、專業排版，可下載成整張 PNG */}
          <div ref={previewRef} className="mx-auto" style={{
            position: 'relative', maxWidth: 380, background: '#ffffff', borderRadius: 14, overflow: 'hidden',
            boxShadow: '0 8px 30px rgba(45,58,66,0.18)', border: '1px solid #eceef1',
            fontFamily: '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif',
          }}>
            {/* 浮水印：設定可自訂文字（留空不顯示）；截圖轉傳時品牌隨行、也防止竄改 */}
            {watermark && (
              <div aria-hidden style={{
                position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none',
                display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center',
                transform: 'rotate(-24deg) scale(1.5)', opacity: 0.05,
              }}>
                {Array.from({ length: 30 }).map((_, i) => (
                  <span key={i} style={{ color: '#2e3a42', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', margin: '9px 14px' }}>
                    {watermark}
                  </span>
                ))}
              </div>
            )}
            {/* 信頭 */}
            <div style={{ position: 'relative', zIndex: 1, background: 'linear-gradient(135deg,#3f4d5a 0%,#2b343d 100%)', padding: '22px 24px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <p style={{ color: '#fff', fontSize: 24, fontWeight: 800, letterSpacing: 8, lineHeight: 1 }}>報價單</p>
                  <p style={{ color: '#9db3c4', fontSize: 10, letterSpacing: 3, marginTop: 5 }}>QUOTATION</p>
                </div>
                <div style={{ textAlign: 'right', paddingTop: 3 }}>
                  <p style={{ color: '#c9d6e0', fontSize: 10.5, fontFamily: 'monospace' }}>No. {quoteNo}</p>
                  <p style={{ color: '#c9d6e0', fontSize: 10.5, marginTop: 3 }}>
                    {dayjs(quote?.date || undefined).format('YYYY.MM.DD')}
                  </p>
                </div>
              </div>
            </div>

            <div style={{ position: 'relative', zIndex: 1, padding: '18px 24px 22px' }}>
              {/* 客戶 / 業務 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ color: '#9aa7b0', fontSize: 9.5, letterSpacing: 1, marginBottom: 3 }}>客戶</p>
                  <p style={{ color: '#2e3a42', fontSize: 16, fontWeight: 700 }}>{customerName || (client?.pendingCustomerDetails ? '貴賓' : client?.name) || '貴賓'}</p>
                  {(customerPhone || client?.phone) && <p style={{ color: '#8b98a1', fontSize: 11, marginTop: 1 }}>{customerPhone || client.phone}</p>}
                </div>
                {(profile.name || profile.phone) && (
                  <div style={{ textAlign: 'right', minWidth: 0 }}>
                    <p style={{ color: '#9aa7b0', fontSize: 9.5, letterSpacing: 1, marginBottom: 3 }}>業務專員</p>
                    <p style={{ color: '#2e3a42', fontSize: 14, fontWeight: 600 }}>{profile.name || '—'}</p>
                    {profile.phone && <p style={{ color: '#8b98a1', fontSize: 11, marginTop: 1 }}>{profile.phone}</p>}
                  </div>
                )}
              </div>

              {planName.trim() && (
                <div style={{ marginBottom: 12 }}>
                  <span style={{ display: 'inline-block', background: '#3a4a56', color: '#fff', fontSize: 14, fontWeight: 800, letterSpacing: 1, padding: '6px 16px', borderRadius: 999 }}>{planName.trim()}</span>
                </div>
              )}

              {/* 車型 */}
              {model.trim() && (
                <div style={{
                  borderLeft: '3px solid #bf8a5e', background: '#faf6f1',
                  borderRadius: '0 8px 8px 0', padding: '9px 14px', marginBottom: 16,
                }}>
                  <p style={{ color: '#9aa7b0', fontSize: 9.5, letterSpacing: 1, marginBottom: 2 }}>車型</p>
                  <p style={{ color: '#5a4632', fontSize: 14, fontWeight: 700 }}>
                    {modelYear ? `${modelYear}年式 ${model}` : model}
                  </p>
                  {excludeVehiclePrice && <p style={{ color: '#8b98a1', fontSize: 10, marginTop: 3 }}>本報價不含車輛售價</p>}
                </div>
              )}

              {/* 客戶版項目：有優惠才顯示刪除線、折後價與優惠標籤 */}
              <div>
                {previewGroups.map((group) => (
                  <div key={group.key} style={{ marginBottom: 13 }}>
                    <p style={{
                      color: group.key === 'addon' ? '#9a6d3e' : '#8b98a1', fontSize: 9.5,
                      fontWeight: 700, letterSpacing: 1.5, paddingBottom: 5,
                      borderBottom: '1.5px solid #e8ecef',
                    }}>{group.label}</p>
                    {group.rows.map((item) => {
                      const itemTotal = totals.itemTotals[item.id] || { original: 0, discount: 0, net: 0 };
                      const hasDiscount = itemTotal.discount > 0;
                      const itemName = splitQuoteItemName(item.name);
                      const catalogItem = quotePresets.addons.find((addon) => addon.id === item.catalogId);
                      const itemDescription = withWarrantyDescription(catalogItem, item.description, !!item.tailgateAccessoriesIncluded);
                      return (
                        <div key={item.id} style={{ padding: '10px 0', borderBottom: '1px solid #f0f3f5' }}>
                          <div style={{
                            display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 92px',
                            columnGap: 12, alignItems: 'start',
                          }}>
                            <span style={{
                              color: '#4a5862', fontSize: 12.5, lineHeight: 1.45,
                              minWidth: 0, overflowWrap: 'anywhere',
                            }}>
                              {itemName.main}
                              {itemName.detail && (
                                <span style={{ display: 'block', color: '#7f8d97', fontSize: 9.5, lineHeight: 1.5, marginTop: 2 }}>
                                  {itemName.detail}
                                </span>
                              )}
                              {benefits.byItemId.get(item.id) && (
                                <span style={{ display: 'block', color: '#b23b3b', fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>
                                  原價 {formatMoney(benefits.byItemId.get(item.id).list)}{benefits.byItemId.get(item.id).giftValue ? `（含贈品 ${formatMoney(benefits.byItemId.get(item.id).giftValue)}）` : ''}，套餐優惠 {formatMoney(benefits.byItemId.get(item.id).saving)}
                                </span>
                              )}
                              {itemDescription && (
                                <span style={{ display: 'block', color: '#8b98a1', fontSize: 9.2, lineHeight: 1.55, marginTop: 3 }}>
                                  {itemDescription}
                                </span>
                              )}
                              {item.optionValue && (
                                <span style={{ display: 'block', color: '#9a6d3e', fontSize: 10, fontWeight: 700, marginTop: 3 }}>
                                  {item.optionLabel || '規格'}：{item.optionValue}
                                </span>
                              )}
                              {item.note && (
                                <span style={{ display: 'block', color: '#8b98a1', fontSize: 10.5, marginTop: 2 }}>
                                  備註：{item.note}
                                </span>
                              )}
                              {(item.deductions || []).filter((row) => Number(row.amount) > 0).map((row) => (
                                <span key={row.id} style={{ display: 'block', color: '#9a6d3e', fontSize: 10.5, marginTop: 2 }}>
                                  不含：{row.name}（扣 {formatMoney(row.amount)}）
                                </span>
                              ))}
                            </span>
                            <span style={{
                              width: 92, minWidth: 92, textAlign: 'right', whiteSpace: 'nowrap',
                              fontVariantNumeric: 'tabular-nums', lineHeight: 1.2,
                            }}>
                              {item.pending ? (
                                <span style={{ color: '#a9793f', background: '#fff7e8', border: '1px solid #ecd8b7', borderRadius: 999, padding: '2px 7px', fontSize: 9.5, fontWeight: 700 }}>
                                  待廠商報價
                                </span>
                              ) : item.gift ? (
                                <>
                                  {itemTotal.original > 0 && (
                                    <span style={{ display: 'block', color: '#aab4bc', fontSize: 9.5, marginBottom: 3 }}>
                                      價值 {formatMoney(itemTotal.original)}
                                    </span>
                                  )}
                                  <span style={{ color: '#3f7652', background: '#edf5ef', border: '1px solid #d8e9dc', borderRadius: 999, padding: '3px 8px', fontSize: 10, fontWeight: 800 }}>
                                    🎁 贈送
                                  </span>
                                </>
                              ) : hasDiscount ? (
                                <>
                                  <span style={{ display: 'block', color: '#aab4bc', fontSize: 10.5, marginBottom: 3 }}>
                                    <span style={{ display: 'inline-block', position: 'relative', padding: '0 1px' }}>
                                      {formatMoney(itemTotal.original)}
                                      <span aria-hidden style={{
                                        position: 'absolute', left: 0, right: 0, top: '50%',
                                        borderTop: '1px solid #9ba8b0', transform: 'translateY(-50%)',
                                      }} />
                                    </span>
                                  </span>
                                  <span style={{ display: 'block', color: '#3f7652', fontSize: 15, fontWeight: 800 }}>
                                    {formatMoney(itemTotal.net)}
                                  </span>
                                </>
                              ) : (
                                <span style={{ display: 'block', color: '#2e3a42', fontSize: 13.5, fontWeight: 800 }}>
                                  {formatMoney(itemTotal.net)}
                                </span>
                              )}
                            </span>
                          </div>
                          {!item.pending && !item.gift && hasDiscount && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                              {(item.discounts || []).filter((row) => Number(row.amount) > 0).map((discount) => (
                                <span key={discount.id} style={{
                                  color: '#5f8669', background: '#edf5ef', border: '1px solid #d8e9dc',
                                  borderRadius: 999, padding: '2px 6px', fontSize: 9,
                                }}>
                                  {discount.name || '專案優惠'} −{formatMoney(discount.amount)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
                {selectedItems.length === 0 && (
                  <p style={{ color: '#b3bdc4', fontSize: 12, padding: '14px 0', textAlign: 'center' }}>（尚未輸入項目）</p>
                )}
              </div>

              {validGeneralDiscounts.length > 0 && (
                <div style={{ background: '#f4f8f5', borderRadius: 9, padding: '9px 12px', marginTop: 8 }}>
                  <p style={{ color: '#6f957a', fontSize: 9.5, fontWeight: 700, letterSpacing: 1.5, marginBottom: 5 }}>優惠折扣</p>
                  {validGeneralDiscounts.map((discount) => (
                    <div key={discount.id} style={{ display: 'flex', justifyContent: 'space-between', color: '#5f7f67', fontSize: 11.5, padding: '2px 0' }}>
                      <span>{discount.name}</span><strong>−{formatMoney(discount.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {/* 客戶版只顯示售價、優惠折扣與專案價；細項優惠仍列在各項目下方。 */}
              <div style={{ borderTop: '1px solid #e8ecef', marginTop: 14, paddingTop: 10 }}>
                {[
                  ...(packageSavingTotal > 0 ? [
                    [benefits.packageGiftTotal > 0 ? '原價（含贈品）' : '原價', benefits.originalWithGifts],
                    ['套餐優惠', -packageSavingTotal],
                    ...(totals.discountTotal > 0 ? [['價格折扣', -totals.discountTotal]] : []),
                    ...(benefits.otherGiftTotal > 0 ? [['贈品優惠', -benefits.otherGiftTotal]] : []),
                    ['總優惠', benefits.benefitTotal],
                  ] : [
                    ['原價', totals.originalTotal],
                    ['價格折扣', -totals.discountTotal],
                    ...(totals.giftValueTotal > 0 ? [['贈品價值', totals.giftValueTotal], ['總優惠（折扣＋贈品）', totals.customerBenefitTotal]] : []),
                  ]),
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', color: value < 0 ? '#6f957a' : '#8b98a1', fontSize: 10.5, padding: '2px 2px' }}>
                    <span>{label}</span><span>{value < 0 ? '−' : ''}{formatMoney(Math.abs(value))}</span>
                  </div>
                ))}
              </div>
              <div style={{
                background: 'linear-gradient(135deg,#3f4d5a,#2b343d)', borderRadius: 10,
                padding: '13px 18px', marginTop: 10,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                  <span style={{ color: '#c9d6e0', fontSize: 12, fontWeight: 600, letterSpacing: 2, flexShrink: 0 }}>
                    {pendingItems.length > 0 ? '目前已確認金額' : '最終專案價'}
                  </span>
                  <div style={{ color: '#fff', fontSize: 23, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#bf8a5e', marginRight: 4 }}>NT$</span>
                    {formatMoney(total)}
                  </div>
                </div>
                <div style={{
                  color: '#c9d6e0', borderTop: '1px solid rgba(201,214,224,0.22)',
                  fontSize: 10.5, fontWeight: 600, lineHeight: 1.4, letterSpacing: 0.7,
                  marginTop: 7, paddingTop: 6, textAlign: 'right', whiteSpace: 'nowrap',
                }}>
                  {formatChineseTwd(total)}
                </div>
              </div>
              {pendingItems.length > 0 && (
                <p style={{ color: '#9a6d3e', background: '#fff8ec', borderRadius: 8, padding: '7px 10px', fontSize: 9.5, lineHeight: 1.5, marginTop: 8 }}>
                  尚有 {pendingItems.length} 項待廠商報價，以上金額不包含待廠商報價項目，完整總價確認後更新。
                </p>
              )}

              {/* 分期試算：使用 4.5% 或設定值做概算，實際條件仍以核貸為準 */}
              {monthlyPay > 0 && (
                <div style={{ border: '1px solid #ecdfce', background: '#fdfaf6', borderRadius: 10, padding: '12px 16px', marginTop: 12 }}>
                  <p style={{ color: '#b08650', fontSize: 10, fontWeight: 700, letterSpacing: 2, marginBottom: 8 }}>貸款概算</p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ color: '#8b7355', fontSize: 11, fontWeight: 600 }}>
                      分 {selMonths} 期
                    </span>
                    <span style={{ color: '#2e3a42', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                      <span style={{ fontSize: 11, fontWeight: 600, marginRight: 3 }}>每月約</span>
                      <span style={{ fontSize: 19 }}>{formatMoney(monthlyPay)}</span>
                    </span>
                  </div>
                  <p style={{ color: '#a5937e', fontSize: 8.8, lineHeight: 1.5, marginTop: 6 }}>以上為概算；實際額度、還款方式與核貸結果以核貸為準。</p>
                </div>
              )}

              {/* 備註 */}
              {note.trim() && (
                <p style={{ color: '#9aa7b0', fontSize: 10.5, marginTop: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>備註　{note}</p>
              )}

            </div>
          </div>

          {/* 固定在底部：儲存、預覽／出圖、文字版。成交不放這裡（使用者反映容易誤按），請到案件裡「指定這張成交」。 */}
          <div className="sticky -bottom-4 -mx-4 md:-mx-5 -mb-4 md:-mb-5 mt-4 px-4 md:px-5 pt-2 pb-[calc(1rem+max(0.5rem,env(safe-area-inset-bottom)))] bg-s1/95 backdrop-blur border-t border-bdr rounded-b-2xl z-10 space-y-2">
            {/* 錯誤一律顯示在固定列上，不論目前捲到哪裡都看得到 */}
            {(recordError || exportError || caseError || customerError) && <p role="alert" className="rounded-lg bg-danger/10 border border-danger/30 px-3 py-2 text-xs font-semibold text-danger">{recordError || exportError || caseError || customerError}</p>}
            {!autoBundleNotice && bundleSuggestionKey && bundleSuggestionKey !== dismissedBundleKey && (
              <div role="status" className="rounded-lg border-2 border-ok/60 bg-ok/10 px-3 py-2">
                <p className="text-sm font-bold text-ok">
                  💡 目前的選配已經湊滿「{bundleSuggestion.converted.join('」「')}」{bundleGiftCount > 0 ? `，換了多送 ${bundleGiftCount} 項贈品` : ''}
                </p>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                  <button type="button" onClick={applyBundleSuggestion} className="btn-primary min-h-11 text-sm">一鍵換成套餐</button>
                  <button type="button" onClick={() => setDismissedBundleKey(bundleSuggestionKey)} className="btn-outline min-h-11 px-4 text-sm">不用</button>
                </div>
              </div>
            )}
            {autoBundleNotice && (
              <p role="status" className="rounded-lg border-2 border-ok/60 bg-ok/10 px-3 py-2 text-sm font-bold text-ok">
                ✨ 已換成套餐「{autoBundleNotice.join('」「')}」（套餐贈品已帶入）
              </p>
            )}
            {selectedItems.length === 0 && <p className="text-[11px] text-ink-3 text-center">先選車型或配件，才能儲存、出圖</p>}
            {selectedItems.length > 0 && <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs text-ink-2">已選 {selectedItems.length} 項{pendingItems.length > 0 ? `・${pendingItems.length} 項待報價` : ''}</p>
              <p className="shrink-0 text-lg font-bold text-gold">NT$ {formatMoney(total)}</p>
            </div>}
            <div className="grid grid-cols-3 gap-2">
              <button onClick={handleRecord} disabled={selectedItems.length === 0 || recordSaving}
                className="btn-primary min-h-12 px-1 text-sm disabled:opacity-40">
                {recordSaving ? '儲存中…' : isEdit ? '儲存' : (customerMode === 'new' && !client?.id ? '建客戶並儲存' : '儲存')}
              </button>
              <button onClick={downloadImage} disabled={selectedItems.length === 0 || capturing}
                className="btn-outline min-h-12 px-1 text-sm whitespace-nowrap disabled:opacity-40">
                {capturing ? '產生中…' : '預覽出圖'}
              </button>
              <button type="button" onClick={openTextQuote} disabled={selectedItems.length === 0}
                className="btn-outline min-h-12 px-1 text-sm whitespace-nowrap disabled:opacity-40">LINE 文字</button>
            </div>
          </div>
        </div>
      </div>
      {modelChange && (
        <div className="safe-screen fixed inset-0 z-[100] bg-black/70 px-3 flex items-center justify-center">
          <section role="dialog" aria-modal="true" aria-labelledby="model-change-title"
            className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-2xl border border-bdr bg-s1 shadow-panel">
            <div className="shrink-0 border-b border-bdr p-4">
              <h3 id="model-change-title" className="text-lg font-bold text-ink">{modelChange.sameModelReview ? '核對不相容配件' : '確認更換車型'}</h3>
              {!modelChange.sameModelReview && <p className="mt-2 text-sm text-ink-2">{model ? `${modelYear} 年式 ${model}` : '未選車型'} → <strong className="text-ink">{modelChange.model.year} 年式 {modelChange.model.name}</strong></p>}
              {!modelChange.sameModelReview && !modelChange.manualPrice && !excludeVehiclePrice && <p className="mt-1 text-sm font-bold text-teal">{modelChange.model.year} 年式型錄售價 NT$ {formatMoney(modelChange.model.price)}</p>}
              {modelChange.manualPrice && !modelChange.sameModelReview && <p className="mt-1 text-xs font-bold text-warn">此年式／車型沒有可直接套用的型錄售價，不沿用舊車價。</p>}
              {!modelChange.sameModelReview && String(modelYear) !== modelChange.model.year && <p className="mt-1 text-xs font-bold text-warn">年式將由 {modelYear} 改為 {modelChange.model.year}，請確認符合客戶選購年式。</p>}
            </div>
            <div className="min-h-0 overflow-y-auto p-4 space-y-3">
              {modelChange.manualPrice && !excludeVehiclePrice && <label className="block rounded-lg border border-warn/40 bg-s2 p-3 space-y-1">
                <span className="block text-sm font-bold text-ink">請輸入已確認的車輛售價（元）</span>
                <input type="number" min="1" step="1" inputMode="numeric" aria-label="確認車輛售價" placeholder="車價需自行核對"
                  value={modelChange.enteredPrice} onChange={(e) => setModelChange((current) => ({ ...current, enteredPrice: e.target.value }))} className="w-full text-base" />
              </label>}
              {modelChange.plan.changes.length === 0 && <p className="rounded-lg bg-ok/10 p-3 text-sm font-semibold text-ink">未發現明確不相容配件，已選項目予以保留。</p>}
              {modelChange.plan.changes.length > 0 && <>
                <p className="text-sm font-bold text-ink">以下 {modelChange.plan.changes.length} 項需要調整</p>
                {modelChange.plan.changes.map(({ item, reason, replacement }) => (
                  <div key={item.id} className="rounded-lg border border-bdr bg-s2 p-3">
                    <p className="text-sm font-semibold text-ink">{item.name} <span className="font-normal text-xs text-ink-3">{item.pending ? '待報價' : item.gift ? '贈送' : `NT$ ${formatMoney(item.price)}`}</span></p>
                    <p className="mt-1 text-xs text-danger">{reason}</p>
                    {replacement ? <div className="mt-2 border-l-2 border-teal pl-2">
                      <p className="text-xs font-bold text-teal">改為 {replacement.name}</p>
                      <p className="text-xs text-ink-2">新型錄價 {replacement.pending ? '待報價' : `NT$ ${formatMoney(replacement.price)}`}；原項目優惠／扣項需重新確認。</p>
                    </div> : <p className="mt-2 text-xs font-bold text-danger">移除此項，若有需要請再選適用配件。</p>}
                  </div>
                ))}
              </>}
              {modelChange.plan.review.length > 0 && <div className="rounded-lg border border-warn/40 bg-warn/10 p-3 space-y-1">
                <p className="text-xs font-bold text-ink">下列配件先保留，請重新核對</p>
                {modelChange.plan.review.map(({ item, reason }) => <p key={item.id} className="text-xs text-ink-2">{item.name}：{reason}</p>)}
              </div>}
              <p className="text-xs text-ink-3">未確認前不改動；確認後會重新計算，仍需按「儲存」才更新原報價。</p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-bdr p-3">
              <button type="button" onClick={() => setModelChange(null)} className="btn-outline min-h-12 text-sm">取消，保留原報價</button>
              <button type="button" onClick={() => applyModelChange(modelChange)} disabled={modelChange.manualPrice && !excludeVehiclePrice && !(Number(modelChange.enteredPrice) > 0 && Number.isFinite(Number(modelChange.enteredPrice)))} className="btn-primary min-h-12 text-sm disabled:opacity-40">{modelChange.sameModelReview ? '確認調整配件' : '確認更換車型'}</button>
            </div>
          </section>
        </div>
      )}
      {showCloseConfirm && (
        <div className="safe-screen fixed inset-0 z-[100] bg-black/70 px-4 flex items-center justify-center">
          <section role="alertdialog" aria-modal="true" aria-labelledby="quote-close-title"
            className="w-full max-w-sm rounded-2xl border border-danger/35 bg-s1 p-5 shadow-panel space-y-4">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-danger">關閉前確認</p>
              <h3 id="quote-close-title" className="mt-1 text-lg font-bold text-ink">確定要關閉這張報價單？</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">尚未按「儲存」的內容會消失。若只是按錯，請選擇繼續編輯。</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setShowCloseConfirm(false)} className="btn-primary min-h-11">繼續編輯</button>
              <button type="button" onClick={onClose} className="btn-outline min-h-11 border-danger/40 text-danger">確認關閉</button>
            </div>
          </section>
        </div>
      )}
      {showTextQuote && (
        <div className="safe-screen fixed inset-0 z-[85] bg-black/80 overflow-y-auto px-3 flex items-start justify-center">
          <div className="w-full max-w-md my-3 rounded-2xl bg-s1 border border-bdr shadow-panel p-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="font-bold text-ink">📝 文字版報價</h3>
                <p className="text-[11px] text-ink-3 mt-0.5">會隨車型、配件、優惠與總價自動更新。</p>
              </div>
              <button type="button" onClick={() => setShowTextQuote(false)}
                className="btn-ghost text-2xl leading-none px-2" aria-label="關閉文字報價">✕</button>
            </div>
            <textarea readOnly value={textQuote} aria-label="文字版報價內容"
              className="w-full min-h-[22rem] resize-y text-sm leading-relaxed bg-s2 p-3" />
            <button type="button" onClick={copyTextQuote} className="btn-primary w-full mt-3 text-base py-2.5">
              📋 複製文字報價
            </button>
            {textCopyStatus && <p role="status" className="text-center text-xs text-ok font-semibold mt-2">{textCopyStatus}</p>}
            <p className="text-center text-[11px] text-ink-3 mt-2">複製後可直接貼到客人 LINE，也可在 LINE 內再調整。</p>
          </div>
        </div>
      )}
      {showCatalog && <ProductCatalog onClose={() => setShowCatalog(false)} />}
      {exportedImage && (
        <div className="safe-screen fixed inset-0 z-[80] bg-black/85 overflow-y-auto px-3 flex items-start justify-center">
          <div className="w-full max-w-md my-2 rounded-2xl bg-s1 border border-bdr shadow-panel p-3">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="font-bold text-ink">報價圖片已產生</h3>
                <p className="text-[11px] text-ink-3 mt-0.5">請檢查內容，再選擇分享或儲存。</p>
              </div>
              <button type="button" onClick={closeExportPreview} className="btn-ghost text-2xl leading-none px-2" aria-label="關閉圖片預覽">✕</button>
            </div>
            <img src={exportedImage.url} alt="報價單圖片預覽" className="block w-full h-auto rounded-xl bg-white border border-bdr" />
            {exportError && <p role="alert" className="mt-3 rounded-lg bg-danger/10 border border-danger/30 px-3 py-2 text-xs text-danger">{exportError}</p>}
            {sentNote && <p role="status" className="mt-3 rounded-lg bg-ok/10 border border-ok/30 px-3 py-2 text-xs font-semibold text-ok">✓ {sentNote}</p>}
            <div className="grid grid-cols-1 gap-2 mt-3">
              <button type="button" onClick={shareExportedImage} className="btn-primary w-full text-base py-2.5">
                📤 分享／存到相簿／傳 LINE
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={openExportedImage} className="btn-outline">開啟圖片（可長按儲存）</button>
                <a href={exportedImage.url} download={exportedImage.fileName} className="btn-outline">下載 PNG</a>
              </div>
            </div>
            <p className="text-center text-[11px] text-ink-3 mt-2">若 iPhone 沒有「儲存影像」，請點「開啟圖片」後長按圖片。</p>
          </div>
        </div>
      )}
    </>
  );
}

function deductionTotal(rows) {
  return (rows || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
}

// 特仕版、安全科技版這類套裝，列出裡面的項目，點一下就帶入扣項名稱。
function deductionSuggestions(catalogAddon, addons) {
  if (!catalogAddon) return [];
  if (Array.isArray(catalogAddon.includes) && catalogAddon.includes.length) {
    return catalogAddon.includes.map((id) => addons.find((a) => a.id === id)?.name).filter(Boolean);
  }
  if (catalogAddon.id === 'qa-pkg1') return String(catalogAddon.desc || '').split('、').map((x) => x.trim()).filter(Boolean);
  return [];
}

function ItemDeductions({ item, suggestions, onChange }) {
  const rows = item.deductions || [];
  const [open, setOpen] = useState(rows.length > 0);
  const sum = deductionTotal(rows);
  const original = (Number(item.price) || 0) + sum;
  const update = (id, patch) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (name = '') => { setOpen(true); onChange([...rows, { id: generateId('qd'), name, amount: '' }]); };
  if (!open) {
    return (
      <button type="button" onClick={() => (suggestions.length ? setOpen(true) : add())}
        className="w-full min-h-11 rounded-lg border-2 border-dashed border-warn/60 bg-warn/10 text-[12px] font-semibold text-ink-2">
        ➖ 客人不要其中一項（備註＋扣款）
      </button>
    );
  }
  return (
    <div className="rounded-lg border-2 border-warn/60 bg-warn/10 p-2 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-bold text-ink-2">➖ 扣項（客人不要的項目）</p>
        <button type="button" onClick={() => add()} className="btn-outline text-[11px] shrink-0">＋ 自己輸入</button>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((name) => (
            <button key={name} type="button" onClick={() => add(name)}
              className="min-h-9 rounded-lg border border-bdr bg-s1 px-2 text-[11px] text-ink-2">{name}</button>
          ))}
        </div>
      )}
      {rows.map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_6.5rem_1.5rem] gap-2 items-center">
          <input value={row.name} onChange={(e) => update(row.id, { name: e.target.value })}
            placeholder="不要的項目，例如：行車紀錄器" className="text-xs min-w-0" />
          <input type="number" min="0" inputMode="numeric" value={row.amount}
            onChange={(e) => update(row.id, { amount: e.target.value })} placeholder="扣多少" className="text-xs w-full" />
          <button type="button" aria-label="刪除此扣項" onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            className="text-danger/50 hover:text-danger px-1">✕</button>
        </div>
      ))}
      {sum > 0 && (
        <p className="text-[11px] text-ink-3">原價 {formatMoney(original)}　扣 {formatMoney(sum)}　→ 這項實收 <b className="text-ink">{formatMoney(Number(item.price) || 0)}</b></p>
      )}
    </div>
  );
}
