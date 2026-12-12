// 把報價選單（預設型錄）匯出給產品介紹網頁的「自己配看看」用。
// 只匯出公開原價與說明，絕不帶成本、傭金、補助。
// 用法：node assistant/scripts/export-product-site-quote.mjs  → 寫入 product-site/quote-data.js
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_QUOTE_PRESETS as D } from '../src/utils/crm.js';

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== '' && o[k] !== null).map((k) => [k, o[k]]));
const data = {
  version: D._catalog,
  cats: D.addonCategories,
  models: D.models.map((m) => ({ id: m.id, name: m.name, price: m.price })),
  addons: D.addons.map((a) => pick(a, ['id', 'cat', 'group', 'name', 'price', 'pendingPrice', 'desc', 'warrantyMonths',
    'choiceLabel', 'choices', 'choiceGroups', 'allowQuantity', 'locks', 'includes', 'parentId', 'parentIds'])),
};
const out = fileURLToPath(new URL('../../product-site/quote-data.js', import.meta.url));
writeFileSync(out, '// 自動產生：assistant/scripts/export-product-site-quote.mjs（只有原價，沒有成本）\nwindow.QD = ' + JSON.stringify(data) + ';\n');
console.log('wrote', out, data.models.length, 'models', data.addons.length, 'addons');
