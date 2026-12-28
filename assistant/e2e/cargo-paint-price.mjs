// 執行：npm run preview -- --port 4173，另開終端 node e2e/cargo-paint-price.mjs（需 playwright-core）。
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
tx.objectStore('quoteDrafts').put({id:'quote-test',customerName:'車廂烤漆測試',model:'單廂3人座 5速手自排',modelYear:initialYear,modelId:'qm-2',date:day,createdAt:new Date(stamp).toISOString(),updatedAt:new Date(stamp).toISOString(),_ts:stamp,items:[
{id:'vehicle',name:'車輛售價',kind:'vehicle',catalogId:'qm-2',price:858000}],total:858000});
tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};req.onerror=()=>reject(req.error)}),initialYear);
await p.reload(); await p.waitForTimeout(800);
const closePrompt=p.getByLabel('關閉提示');if(await closePrompt.count())await closePrompt.click();
await p.locator('nav').getByText('報價',{exact:true}).click();
await p.getByText('車廂烤漆測試',{exact:true}).waitFor();
await p.getByRole('button',{name:'開啟報價',exact:true}).click();
await p.getByRole('button',{name:'更換車型',exact:true}).waitFor();


const section=p.getByRole('button',{name:/^車身顏色/});
if(await section.getAttribute('aria-expanded')!=='true') await section.click();
const category=p.getByRole('button',{name:/^烤漆周邊/});
if(await category.getAttribute('aria-expanded')!=='true') await category.click();
const paint=p.getByRole('button',{name:/^車廂烤漆/});
assert.match(await paint.innerText(),/12,000/);
await paint.scrollIntoViewIfNeeded();
await p.screenshot({path:'/tmp/cargo-paint-light.png'});
await paint.click();
await p.getByRole('button',{name:'LINE 文字',exact:true}).click();
const message=await p.getByLabel('文字版報價內容').inputValue();
assert.match(message,/車廂烤漆：\+1\.2\s*萬/);
assert.doesNotMatch(message,/成本/);
await p.getByLabel('關閉文字報價').click();
await p.getByRole('button',{name:'儲存',exact:true}).click();
await p.getByRole('button',{name:'開啟報價',exact:true}).waitFor();
const saved=await p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const g=db.transaction('quoteDrafts').objectStore('quoteDrafts').get('quote-test');g.onsuccess=()=>{res(g.result);db.close()};g.onerror=()=>rej(g.error)};r.onerror=()=>rej(r.error)}));
assert.equal(saved.total,870000);
assert.equal(saved.items.find(i=>i.catalogId==='qa-paint-cargo-box').price,12000);
assert.deepEqual(errors,[]);
console.log('PASS 390x844: quote paint selection, LINE text and save');
await browser.close();
