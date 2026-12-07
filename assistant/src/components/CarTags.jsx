import { colorSwatch, modelTags } from '../utils/carTags';

/** 車型／車色／烤漆改色／第幾台 標籤（客戶清單、案件清單、案件詳情共用）。compact＝客戶清單一行版。 */
export default function CarTags({ model = '', color = '', repaint = '', ordinal = null, compact = false, className = '' }) {
  const pad = compact ? 'px-1.5 text-[13px]' : 'px-2 text-sm';
  const paintText = compact ? (String(repaint).replace(/^烤漆改色：?/, '') || '烤漆') : repaint;
  const tags = modelTags(model);
  const swatch = colorSwatch(color);
  if (!tags.length && !color && !repaint && !(ordinal && ordinal.total > 1)) return null;
  return (
    <span className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {ordinal && ordinal.total > 1 && <span className={`rounded-md bg-ink py-0.5 font-extrabold text-white ${pad}`}>第 {ordinal.nth} 台</span>}
      {tags.map((tag) => <span key={tag} className={`rounded-md border-2 border-ink/70 bg-s1 py-0.5 font-bold text-ink ${pad}`}>{tag}</span>)}
      {color && (
        <span className={`inline-flex items-center gap-1 rounded-md border-2 border-ink/70 bg-s1 py-0.5 font-bold text-ink ${pad}`}>
          {swatch && <span aria-hidden="true" className="inline-block h-3.5 w-3.5 rounded-full border border-ink/40" style={{ background: swatch }} />}
          {color}
        </span>
      )}
      {repaint && <span className={`rounded-md border-2 border-warn bg-warn/25 py-0.5 font-extrabold text-black ${pad}`}>🎨 {paintText}</span>}
    </span>
  );
}
