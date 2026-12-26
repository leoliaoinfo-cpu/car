// 執行：npm run preview -- --port 4173，另開終端 node e2e/quote-model-change.mjs（需 playwright-core）。
// 可用 CHROMIUM_PATH 指向測試環境的 Chromium，僅在本機隔離測試資料庫建立虛構報價。
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}), args:['--no-sandbox'] });
const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
await ctx.addInitScript(() => {localStorage.setItem('car-sales.gate.unlockUntil',String(Date.now()+864e5));localStorage.setItem('car-sales.theme','light');});
const p=await ctx.newPage(); p.setDefaultTimeout(15000);
const errors=[];p.on('pageerror',e=>errors.push(String(e)));
const initialYear=Number(process.env.QUOTE_TEST_YEAR || 2027);
await p.goto('http://127.0.0.1:4173/'); await p.waitForTimeout(800);
await p.evaluate((initialYear)=>new Promise((resolve,reject)=>{const req=indexedDB.open('car_sales_assistant_v1');req.onsuccess=()=>{const db=req.result;const tx=db.transaction(['quoteDrafts'],'readwrite'); const stamp=Date.now(); const day=new Date(stamp).toISOString().slice(0,10);
tx.objectStore('quoteDrafts').put({id:'quote-test',customerName:'測試換車',model:'單廂3人座 5速手自排',modelYear:initialYear,modelId:'qm-2',date:day,createdAt:new Date(stamp).toISOString(),updatedAt:new Date(stamp).toISOString(),_ts:stamp,items:[
{id:'vehicle',name:'車輛售價',kind:'vehicle',catalogId:'qm-2',price:858000},
{id:'canvas',name:'三面帆布－單廂標準高',kind:'addon',catalogId:'qa-canvas-single-standard',price:19500,note:'備註保留'},
{id:'light',name:'LED 室內燈＋牌照燈組（單廂）',kind:'addon',catalogId:'qa-interior-led-single',price:600},
{id:'common',name:'ATC 防傾桿',kind:'addon',catalogId:'qa-atc',price:18500},
{id:'custom',name:'自訂施工',kind:'addon',price:3000},
{id:'fee',name:'文件費',kind:'other',price:1000}],generalDiscounts:[{id:'discount',name:'優惠',amount:1000,funding:'company'}],total:899600,requirements:'原需求',note:'備註'});
tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};req.onerror=()=>reject(req.error)}),initialYear);
await p.reload(); await p.waitForTimeout(800);
const closePrompt=p.getByLabel('關閉提示');if(await closePrompt.count())await closePrompt.click();
await p.locator('nav').getByText('報價',{exact:true}).click();
await p.getByText('測試換車',{exact:true}).waitFor();
await p.getByRole('button',{name:'開啟報價',exact:true}).click();
await p.getByRole('button',{name:'更換車型',exact:true}).waitFor();
await p.getByRole('button',{name:'更換車型',exact:true}).scrollIntoViewIfNeeded();
await p.screenshot({path:'/tmp/car-quote-before.png'});
await p.getByRole('button',{name:'更換車型',exact:true}).click();
await p.getByRole('button',{name:/^雙廂6人座 5速手自排/}).click();
const dialog=p.getByRole('dialog',{name:'確認更換車型'});
await dialog.waitFor();
if(initialYear===2026) assert.match(await dialog.innerText(),/年式將由 2026 改為 2027/);
assert.match(await dialog.innerText(),/雙廂標準高/);assert.match(await dialog.innerText(),/LED 室內燈＋牌照燈組（雙廂）/);assert.match(await dialog.innerText(),/自訂施工/);
await p.screenshot({path:'/tmp/car-quote-conflict-light.png'});
await dialog.getByRole('button',{name:'取消，保留原報價'}).click();
await p.getByRole('button',{name:/^雙廂6人座 5速手自排/}).click();
await dialog.getByRole('button',{name:'確認更換車型'}).click();
assert.match(await p.getByRole('group',{name:'車型',exact:true}).innerText(),/雙廂6人座 5速手自排/);
assert.match(await p.getByRole('group',{name:'車型',exact:true}).innerText(),/已換 2 項適用配件/);
await p.getByRole('button',{name:'更換車型',exact:true}).scrollIntoViewIfNeeded();
await p.screenshot({path:'/tmp/car-quote-changed-light.png'});
await p.getByRole('button',{name:'儲存',exact:true}).click();
await p.getByRole('button',{name:'開啟報價',exact:true}).waitFor();
const saved=await p.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const g=db.transaction('quoteDrafts').objectStore('quoteDrafts').get('quote-test');g.onsuccess=()=>{resolve(g.result);db.close()};g.onerror=()=>reject(g.error)};r.onerror=()=>reject(r.error)}));
assert.equal(saved.modelYear,2027);assert.equal(saved.modelId,'qm-6');assert.equal(saved.items.find(i=>i.kind==='vehicle').price,1038000);
assert.equal(saved.items.find(i=>i.id==='canvas').catalogId,'qa-canvas-double-standard');
assert.equal(saved.items.find(i=>i.id==='light').catalogId,'qa-interior-led-double');
assert.equal(saved.items.find(i=>i.id==='canvas').note,'備註保留');
assert.equal(saved.items.find(i=>i.id==='common').price,18500);
assert.equal(saved.items.find(i=>i.id==='fee').price,1000);
assert.equal(saved.requirements,'原需求');assert.equal(saved.generalDiscounts[0].amount,1000);
assert.equal(saved.total,1074700); // 1,038,000 + 14,500 + 700 + 18,500 + 3,000 + 1,000 - 1,000
await p.reload();await p.waitForTimeout(700);await p.locator('nav').getByText('報價',{exact:true}).click();
await p.getByRole('button',{name:'開啟報價',exact:true}).click();
assert.match(await p.getByRole('group',{name:'車型',exact:true}).innerText(),/2027 雙廂6人座 5速手自排/);
await p.getByRole('button',{name:'LINE 文字',exact:true}).click();
assert.match(await p.getByLabel('文字版報價內容').inputValue(),/2027 年式 KIA 卡旺 K2500/);
assert.match(await p.getByLabel('文字版報價內容').inputValue(),/103\.8/);
await p.getByLabel('關閉文字報價').click();
await p.getByRole('button',{name:'更換車型',exact:true}).click();
await p.getByRole('button',{name:/^4WD四輪傳動 雙廂6人座 6速手排/}).click();
await dialog.waitFor();assert.match(await dialog.innerText(),/ATC 防傾桿/);assert.match(await dialog.innerText(),/移除此項/);
await p.evaluate(()=>{document.documentElement.dataset.theme='dark';document.documentElement.classList.add('dark')});
await p.screenshot({path:'/tmp/car-quote-conflict-dark.png'});
await dialog.getByRole('button',{name:'取消，保留原報價'}).click();
await p.getByRole('button',{name:/^4WD四輪傳動 雙廂6人座 6速手排/}).click();
await dialog.getByRole('button',{name:'確認更換車型'}).click();
await p.getByRole('button',{name:'儲存',exact:true}).click();
await p.getByRole('button',{name:'開啟報價',exact:true}).waitFor();
await p.getByRole('button',{name:'開啟報價',exact:true}).click();
assert.match(await p.getByRole('group',{name:'車型',exact:true}).innerText(),/4WD四輪傳動/);
const final=await p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const g=db.transaction('quoteDrafts').objectStore('quoteDrafts').get('quote-test');g.onsuccess=()=>{res(g.result);db.close()};g.onerror=()=>rej(g.error)};r.onerror=()=>rej(r.error)}));
assert.equal(final.modelId,'qm-8');assert.ok(!final.items.some(i=>i.catalogId==='qa-atc'));assert.equal(final.total,1096200);
if(initialYear===2026){
  // 保留 2026 年式須自行確認售價，未輸入不可套用；並驗證自訂車型不沿用型錄 ID。
  await p.getByRole('button',{name:'更換車型',exact:true}).click();
  await p.getByText('自己輸入車名／年式',{exact:true}).click();
  await p.getByLabel('車輛年式').fill('2026');
  await p.getByRole('button',{name:'套用自訂車型'}).click();
  await dialog.waitFor();
  const confirm=dialog.getByRole('button',{name:'確認更換車型'});
  assert.ok(await confirm.isDisabled());
  await p.getByLabel('確認車輛售價').fill('1048000');
  await confirm.click();
  assert.match(await p.getByRole('group',{name:'車型',exact:true}).innerText(),/2026 4WD/);
  await p.getByRole('button',{name:'LINE 文字',exact:true}).click();
  assert.match(await p.getByLabel('文字版報價內容').inputValue(),/2026 年式 KIA 卡旺 K2500/);
  assert.match(await p.getByLabel('文字版報價內容').inputValue(),/104\.8/);
  await p.getByLabel('關閉文字報價').click();
  await p.getByRole('button',{name:'更換車型',exact:true}).click();
  await p.getByText('自己輸入車名／年式',{exact:true}).click();
  await p.getByLabel('自訂車名').fill('測試雙廂4WD手排');
  await p.getByRole('button',{name:'套用自訂車型'}).click();
  await dialog.waitFor();
  assert.ok(await confirm.isDisabled());
  await p.screenshot({path:'/tmp/car-quote-custom-dark.png'});
  await p.getByLabel('確認車輛售價').fill('1000000');
  await confirm.click();
  await p.getByRole('button',{name:'儲存',exact:true}).click();
  await p.getByRole('button',{name:'開啟報價',exact:true}).waitFor();
  const custom=await p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const g=db.transaction('quoteDrafts').objectStore('quoteDrafts').get('quote-test');g.onsuccess=()=>{res(g.result);db.close()};g.onerror=()=>rej(g.error)};r.onerror=()=>rej(r.error)}));
  assert.equal(custom.modelYear,2026);
  assert.equal(custom.modelId,null);
  assert.equal(custom.items.find(i=>i.kind==='vehicle').catalogId,null);
  assert.equal(custom.items.find(i=>i.kind==='vehicle').price,1000000);
}
assert.deepEqual(errors,[]);
console.log('PASS 390x844: reopened existing quote → cancel → switch cab with replacement → save and reload → 4WD incompatibility');
await browser.close();
