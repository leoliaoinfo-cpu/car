// Mobile UI test; runs on isolated browser DB with synthetic data only.
// npm run preview -- --port 4173; CHROMIUM_PATH=/usr/bin/chromium node e2e/quote-duplicate.mjs
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}), args:['--no-sandbox'] });
try {
  const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await ctx.addInitScript(() => {localStorage.setItem('car-sales.gate.unlockUntil',String(Date.now()+864e5));localStorage.setItem('car-sales.theme','light');});
  const p=await ctx.newPage();p.setDefaultTimeout(15000);
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.goto('http://127.0.0.1:4173/');await p.waitForTimeout(1000);
  await p.evaluate(()=>new Promise((res,rej)=>{
    const req=indexedDB.open('car_sales_assistant_v1');
    req.onsuccess=()=>{const db=req.result;const tx=db.transaction(['clients','cases','quoteDrafts','deals','pricingRecords'],'readwrite');
      const stamp=Date.now(), now=new Date(stamp).toISOString(), day=now.slice(0,10);
      const fixture=(id,name,won)=>{
        const clientId='client-'+id,caseId='case-'+id,quoteId='quote-'+id;
        const quote={id:quoteId,clientId,caseId,customerName:name,model:'單廂3人座 5速手自排',modelId:'qm-2',modelYear:2027,planName:'A方案',date:day,createdAt:now,updatedAt:now,_ts:stamp,
          items:[{id:'vehicle',name:'車輛售價',kind:'vehicle',catalogId:'qm-2',price:858000},{id:'custom',name:'自訂施工',kind:'addon',price:3000,note:'保留施工備註'},{id:'gift',name:'測試贈品',kind:'other',price:1000,gift:true}],
          generalDiscounts:[{id:'discount',name:'專案折扣',amount:1000,funding:'sales'}],total:860000,note:'原備註',requirements:'原需求',loan:{down:100000,months:60,rate:4.5}};
        tx.objectStore('clients').put({id:clientId,name,log:[],todos:[],createdAt:now,_ts:stamp});
        tx.objectStore('cases').put({id:caseId,clientId,clientName:name,type:'purchase',title:'測試卡旺',status:'active',pipelineStage:won?'won':'quote',quoteIds:[quoteId],dealId:won?'deal-won':null,createdAt:now,updatedAt:now,_ts:stamp});
        tx.objectStore('quoteDrafts').put(quote);
        if(won) tx.objectStore('deals').put({id:'deal-won',caseId,clientId,clientName:name,quoteId,quoteSnapshot:quote,amount:quote.total,model:quote.model,date:day,createdAt:now,_ts:stamp});
        tx.objectStore('pricingRecords').put({id:'quote:'+quoteId,kind:'quote',quoteId,clientId,modelId:'qm-2',lineCosts:{custom:1234},lineCostSources:{custom:'manual'},lines:[{id:'custom',catalogId:null,kind:'addon',salePrice:3000,netPrice:3000,cost:1234}]});
      };
      fixture('pending','洽談測試客戶',false);fixture('won','成交測試客戶',true);
      tx.oncomplete=()=>{db.close();res()};tx.onerror=()=>rej(tx.error);
    };req.onerror=()=>rej(req.error);
  }));
  await p.reload();await p.waitForTimeout(900);
  const closePrompt=p.getByLabel('關閉提示');if(await closePrompt.count()) await closePrompt.click();
  await p.locator('nav').getByText('報價',{exact:true}).click();
  const read=()=>p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('car_sales_assistant_v1');r.onsuccess=()=>{const db=r.result;const stores=['quoteDrafts','cases','deals','pricingRecords'];const tx=db.transaction(stores);const result={};for(const store of stores){const q=tx.objectStore(store).getAll();q.onsuccess=()=>{result[store]=q.result;};}tx.oncomplete=()=>{db.close();res(result)};tx.onerror=()=>rej(tx.error)};r.onerror=()=>rej(r.error)}));
  const initial=await read();
  const pending=p.locator('article').filter({hasText:'洽談測試客戶'});
  await pending.getByRole('button',{name:'複製報價單',exact:true}).click();
  await p.getByText('編輯報價副本',{exact:false}).first().waitFor();
  assert.equal(await p.locator('#quote-plan-name').inputValue(),'A方案（副本）');
  assert.equal((await read()).quoteDrafts.length,2); // 未按儲存不建新單
  await p.reload();await p.getByText('編輯報價副本',{exact:false}).first().waitFor();
  await p.locator('#quote-plan-name').fill('B方案實用');
  await p.getByPlaceholder('折扣金額',{exact:true}).fill('2000');
  await p.screenshot({path:'/tmp/car-quote-duplicate-mobile.png'});
  await p.getByRole('button',{name:'儲存',exact:true}).click();
  await p.locator('article').filter({hasText:'B方案實用'}).getByRole('button',{name:'開啟報價',exact:true}).waitFor();
  await p.getByLabel('關閉報價單').waitFor({state:'hidden'});
  const updated=await read();
  const copy=updated.quoteDrafts.find(q=>q.planName==='B方案實用');
  assert.ok(copy&&copy.id!=='quote-pending');
  assert.equal(copy.caseId,'case-pending');assert.equal(copy.clientId,'client-pending');
  assert.equal(copy.generalDiscounts[0].amount,2000);
  assert.equal(copy.items.find(i=>i.id==='gift').gift,true);
  assert.equal(copy.items.find(i=>i.id==='custom').note,'保留施工備註');
  assert.equal(copy.loan.down,100000);assert.equal(copy.loan.months,60);
  assert.deepEqual(updated.quoteDrafts.find(q=>q.id==='quote-pending'),initial.quoteDrafts.find(q=>q.id==='quote-pending'));
  assert.deepEqual(updated.deals,initial.deals);
  assert.equal(updated.cases.length,initial.cases.length);
  assert.ok(updated.cases.find(c=>c.id==='case-pending').quoteIds.includes(copy.id));
  assert.equal(updated.pricingRecords.find(r=>r.quoteId===copy.id).lineCosts.custom,1234);
  await p.reload();await p.waitForTimeout(700);await p.locator('nav').getByText('報價',{exact:true}).click();
  await p.locator('article').filter({hasText:'B方案實用'}).getByRole('button',{name:'開啟報價',exact:true}).click();
  assert.equal(await p.locator('#quote-plan-name').inputValue(),'B方案實用');
  await p.waitForTimeout(800);await p.getByLabel('關閉報價單').click();

  // 已成交的固定版本可複製，但不能把成交金額、配件核對表或原報價改掉。
  const won=p.locator('article').filter({hasText:'成交測試客戶'});
  await won.getByRole('button',{name:'查看成交版本',exact:true}).click();
  await p.getByRole('button',{name:'複製報價單（原成交不變）',exact:true}).click();
  await p.locator('#quote-plan-name').fill('成交方案另議');
  await p.getByRole('button',{name:'儲存',exact:true}).click();
  await p.locator('article').filter({hasText:'成交方案另議'}).getByRole('button',{name:'開啟報價',exact:true}).waitFor();
  await p.getByLabel('關閉報價單').waitFor({state:'hidden'});
  const final=await read();
  assert.equal(final.quoteDrafts.length,4);
  assert.deepEqual(final.deals,initial.deals);
  assert.deepEqual(final.quoteDrafts.find(q=>q.id==='quote-won'),initial.quoteDrafts.find(q=>q.id==='quote-won'));
  assert.equal(final.cases.find(c=>c.id==='case-won').dealId,'deal-won');
  assert.ok(final.cases.find(c=>c.id==='case-won').quoteIds.includes(final.quoteDrafts.find(q=>q.planName==='成交方案另議').id));
  // 案件詳頁也能直接複製；取消不新增資料，回到原案件。
  await p.locator('nav').getByText('案件',{exact:true}).click();
  await p.getByRole('button',{name:/洽談測試客戶/}).first().click();
  await p.getByRole('heading',{name:'案件報價與成交'}).waitFor();
  await p.locator('#case-quotes').getByRole('button',{name:'複製報價單',exact:true}).first().click();
  await p.getByText('編輯報價副本',{exact:false}).first().waitFor();
  await p.screenshot({path:'/tmp/car-quote-duplicate-case.png'});
  await p.waitForTimeout(900);
  await p.getByLabel('關閉報價單').click();
  await p.getByRole('heading',{name:'案件報價與成交'}).waitFor();
  assert.deepEqual((await read()).quoteDrafts,final.quoteDrafts);
  assert.deepEqual(errors,[]);
  console.log('PASS 390x844: duplicate, reload, adjust discount, independent save, manual cost, original and won deal intact');
} finally {await browser.close();}
