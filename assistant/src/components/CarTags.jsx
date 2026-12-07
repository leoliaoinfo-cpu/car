import { colorSwatch, modelTags } from '../utils/carTags';

/** 車型／車色／第幾台 標籤（客戶清單、案件清單共用）。 */
export default function CarTags({ model = '', color = '', ordinal = null, className = '' }) {
  const tags = modelTags(model);
  const swatch = colorSwatch(color);
  if (!tags.length && !color && !(ordinal && ordinal.total > 1)) return null;
  return (
    <span className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {ordinal && ordinal.total > 1 && <span className="rounded-md bg-ink px-2 py-0.5 text-sm font-extrabold text-white">第 {ordinal.nth} 台</span>}
      {tags.map((tag) => <span key={tag} className="rounded-md border-2 border-ink/70 bg-s1 px-2 py-0.5 text-sm font-bold text-ink">{tag}</span>)}
      {color && (
        <span className="inline-flex items-center gap-1 rounded-md border-2 border-ink/70 bg-s1 px-2 py-0.5 text-sm font-bold text-ink">
          {swatch && <span aria-hidden="true" className="inline-block h-3.5 w-3.5 rounded-full border border-ink/40" style={{ background: swatch }} />}
          {color}
        </span>
      )}
    </span>
  );
}
