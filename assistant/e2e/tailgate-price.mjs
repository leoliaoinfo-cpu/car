// 執行：npm run preview -- --port 4173，另開終端 node e2e/tailgate-price.mjs（需 playwright-core）。
// 可用 CHROMIUM_PATH 指向測試環境的 Chromium，僅在本機隔離測試資料庫建立虛構報價。
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}), args:['--no-sandbox'] });
const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
await ctx.addInitScript(() => {localStorage.setItem('car-sales.gate.unlockUntil',String(Date.now()+864e5));localStorage.setItem('car-sales.theme','light');});
const p=await ctx.newPage(); p.setDefaultTimeout(15000);
const errors=[];p.on('pageerror',e=>errors.push(String(e)));
const initialYear=2027;
await p.goto('http://127.0.0.1:4173/'); await p.waitForTimeout(800);
await p.evaluate((initialYear)=>new Promise((resolve,reject)=>{const req=indexedDB.open('car_sales_assistant_v1');req.onsuccess=()=>{const db=req.result;const tx=db.transaction(['quoteDrafts'],'readwrite'); const stamp=Date.now(); const day=new Date(stamp).toISOString().slice(0,10);
tx.objectStore('quoteDrafts').put({id:'quote-test',customerName:'尾門測試',model:'單廂3人座 5速手自排',modelYear:initialYear,modelId:'qm-2',date:day,createdAt:new Date(stamp).toISOString(),updatedAt:new Date(stamp).toISOString(),_ts:stamp,items:[
{id:'vehicle',name:'車輛售價',kind:'vehicle',catalogId:'qm-2',price:858000},
 {id:'gate',name:'升降尾門（3.5尺）',kind:'addon',catalogId:'qa-tailgate-35',price:40000},
{id:'remote',name:'尾門遙控',kind:'addon',catalogId:'qa-tailgate-remote',price:2000},
{id:'step',name:'尾門腳踏',kind:'addon',catalogId:'qa-tailgate-step',price:1000},
{id:'spring',name:'彈簧鋼板',kind:'addon',catalogId:'qa-spring',price:5500}],total:906500});
tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};req.onerror=()=>reject(req.error)}),initialYear);
await p.reload(); await p.waitForTimeout(800);
const closePrompt=p.getByLabel('關閉提示');if(await closePrompt.count())await closePrompt.click();
await p.locator('nav').getByText('報價',{exact:true}).click();
await p.getByText('尾門測試',{exact:true}).waitFor();
await p.getByRole('button',{name:'開啟報價',exact:true}).click();
await p.getByRole('button',{name:'更換車型',exact:true}).waitFor();

const lineText=()=>p.getByLabel('文字版報價內容').inputValue();
await p.getByRole('button',{name:'LINE 文字',exact:true}).click();
assert.match(await lineText(),/尾門遙控/);
assert.match(await lineText(),/尾門腳踏/);
assert.doesNotMatch(await lineText(),/含遙控及腳踏收合/);
await p.getByLabel('關閉文字報價').click();
const section=p.getByRole('button',{name:/^尾門系統/});
if(await section.getAttribute('aria-expanded')!=='true') await section.click();
const category=p.getByRole('button',{name:/^滑特\(升降尾門\)/});
if(await category.getAttribute('aria-expanded')!=='true') await category.click();
const newGate=p.getByRole('button',{name:/升降尾門（4尺）/});
assert.match(await newGate.innerText(),/46,000/);
const oldGate=p.getByRole('button',{name:/升降尾門（3.5尺）/});
assert.match(await oldGate.innerText(),/40,000/);
assert.match(await oldGate.innerText(),/舊報價・原單價保留/);
assert.match(await newGate.innerText(),/含遙控及腳踏收合/);
assert.equal(await p.getByRole('button',{name:/^尾門配件/}).count(),0);
await newGate.scrollIntoViewIfNeeded();
await p.screenshot({path:'/tmp/tailgate-catalog-light.png'});
await newGate.click();
await p.getByRole('button',{name:'LINE 文字',exact:true}).click();
const message=await lineText();
assert.match(message,/4呎升降尾門：\+4\.6\s*萬/);
assert.match(message,/含遙控及腳踏收合/);
assert.doesNotMatch(message,/尾門遙控：/);
assert.doesNotMatch(message,/尾門腳踏：/);
await p.screenshot({path:'/tmp/tailgate-line-price.png'});
await p.getByLabel('關閉文字報價').click();
await p.getByRole('button',{name:'儲存',exact:true}).click();
await p.getByRole('button',{name:'開啟報價',exact:true}).waitFor();
const saved=await p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const g=db.transaction('quoteDrafts').objectStore('quoteDrafts').get('quote-test');g.onsuccess=()=>{res(g.result);db.close()};g.onerror=()=>rej(g.error)};r.onerror=()=>rej(r.error)}));
assert.equal(saved.total,909500);
assert.equal(saved.items.find(i=>i.catalogId==='qa-tailgate-40').price,46000);
assert.equal(saved.items.find(i=>i.catalogId==='qa-tailgate-40').tailgateAccessoriesIncluded,true);
assert.ok(!saved.items.some(i=>['qa-tailgate-remote','qa-tailgate-step','qa-tailgate-35'].includes(i.catalogId)));
assert.deepEqual(errors,[]);
console.log('PASS 390x844: legacy quote stays unchanged until new tailgate selected → correct inclusive price → LINE → save');
await browser.close();
