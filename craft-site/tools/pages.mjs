import fs from 'fs';
import {OUT,SITE,LINE,TEL,TELH,GBIZ,MAIL,ADDR,ph,page} from './layout.mjs';
const cta=`<section class="s white"><div class="wrap"><div class="cta-box">
  <h2>每台車用途不同，歡迎傳車況照片到 LINE</h2>
  <p>每台車用途不同，歡迎傳車況照片到 LINE，我幫你評估適合的做法與費用。</p>
  <div class="cta-row"><a class="btn line" href="${LINE}" target="_blank" rel="noopener">LINE 諮詢（ID：samleo14）</a><a class="btn dark" href="${TELH}">電話預約 ${TEL}</a></div>
</div></div></section>`;
const own='<span class="tag own">自家研發製作</span>', sel='<span class="tag sel">嚴選品牌＋專業安裝</span>';
const SELNEXT=[['/mods/chassis-suspension/','底盤載重強化','嚴選品牌＋專業安裝'],['/mods/lighting-vision/','燈組與視野升級','嚴選品牌＋專業安裝'],['/mods/bed-coating/','貨斗防護漆料','嚴選品牌＋專業安裝'],['/mods/omega-wheels/','鋁圈升級','嚴選品牌＋專業安裝'],['/mods/audio-upgrade/','音響升級','嚴選品牌＋專業安裝'],['/mods/tech-packages/','配備升級套裝','嚴選品牌＋專業安裝']];
const nxt=(self)=>[...SELNEXT.filter(x=>x[0]!==self).slice(0,3),['/mods/metal-craft/','金屬製研系列','自家研發製作']];
const P=(slug,n)=>`/img/mods/${slug}/${n}`;

/* 首頁 */
const LINKS={'底盤載重強化':'/mods/chassis-suspension/','燈組與視野升級':'/mods/lighting-vision/','貨斗防護漆料':'/mods/bed-coating/','鋁圈升級':'/mods/omega-wheels/','音響升級':'/mods/audio-upgrade/','配備升級套裝':'/mods/tech-packages/'};
const soon=(t,d)=>`<a class="card" href="${LINKS[t]}"><div class="body">${sel}<h3>${t}</h3><p>${d}</p><span class="more">看工法與細節 →</span></div></a>`;
page({path:'/',cur:'/',title:`${SITE}｜適用 KIA 卡旺 K2500 改裝工藝與實務指南`,
desc:'由汽車維修乙級技師廖冠銘整理的 K2500 改裝工藝站：自家設計的金屬製研系列、灣岸空力套件、烤漆爐車身改色，並搭配嚴選品牌專業安裝。',
body:`
<section class="hero"><div class="wrap grid">
  <div>
    <div class="kicker">彰化｜卡旺 K2500 專屬改裝</div><div class="fit"><span>單廂</span><span>大單廂</span><span>雙廂</span><span>2WD／4WD</span></div>
    <h1>貨車研改社：專注適用卡旺 K2500 的自家製研工藝、底盤強化與實務改裝</h1>
    <p class="lead">這裡是由汽車維修乙級技師、具原廠經銷保修經驗的廖冠銘（Leo）整理的 K2500 改裝工藝站。不賣空泛話術、不打價格戰，我們專注於自家設計製作的原車鎖點金屬件、空力套件與烤漆工藝，並搭配嚴選品牌專業施工。每一項改裝都以實車實拍與工坊角度出發，幫全台卡旺車主找到真正耐用、好開又符合日常用途的做法。</p>
    <div class="cta-row"><a class="btn fill" href="/k2500-parts/">看自家研發改裝</a><a class="btn ghost" href="${LINE}" target="_blank" rel="noopener">LINE 傳車況討論</a></div>
  </div>
  ${ph('首頁主視覺：彰化店改裝完工實車（前 45 度，滿版）','/img/home/k2500-hero-front45.webp','彰化店完工的 K2500 改裝實車前 45 度實拍')}
</div></section>

<section class="s"><div class="wrap">
  <div class="sh"><div class="zone">${own}</div><span class="no">主打區塊 A</span><h2>自家研發製作</h2><p>自家設計、台灣開模與烤漆爐工序，不破壞原車結構的職人本業。</p></div>
  <div class="cards">
    <a class="card own" href="/mods/metal-craft/">${ph('金屬製研系列：尿素桶防撞桿實裝底盤特寫','/img/mods/metal-craft/k2500-adblue-guard-mount.webp','適用 K2500 尿素桶防撞桿原車鎖點實裝特寫','r43')}
      <div class="body">${own}<h3>金屬製研系列</h3><p>自家設計、原車鎖點直上，涵蓋尿素桶防撞桿、4WD 鋁合金下護板、延長側踏、車尾防撞鋼樑與車頂架系統。</p><span class="more">看工法與細節 →</span></div></a>
    <a class="card own" href="/mods/aero-kit/">${ph('灣岸空力套件：前下巴與原車保桿密合度特寫','/img/mods/aero-kit/k2500-aero-lip-fitment.webp','適用 K2500 灣岸空力套件前下巴原車直上密合度特寫','r43')}
      <div class="body">${own}<h3>灣岸空力套件</h3><p>台灣研發設計鋁製模具、3D 原車掃描開模，ABS 強化熱塑材質原車直上不傷保險桿。</p><span class="more">看工法與細節 →</span></div></a>
    <a class="card own" href="/mods/body-paint/">${ph('車身烤漆改色：烤漆爐內烘烤施工實景','/img/mods/body-paint/k2500-paint-booth-process.webp','K2500 全車烤漆改色於彰化店烤漆爐烘烤施工實拍','r43')}
      <div class="body">${own}<h3>車身烤漆改色</h3><p>全車烤漆爐烘烤施工，提供標準改色與 30 度雙層消光霧面漆面工藝。</p><span class="more">看工法與細節 →</span></div></a>
  </div>
</div></section>

<section class="s white"><div class="wrap">
  <div class="sh"><div class="zone">${sel}</div><span class="no">區塊 B</span><h2>嚴選品牌＋專業安裝</h2><p>非自家生產之配件，皆經實車測試嚴選並由技師以無損工法安裝。</p></div>
  <div class="cards">
    ${soon('底盤載重強化','TS 避震器、彈簧鋼板、優力膠、ATC 防傾桿、強化支撐彈簧。')}
    ${soon('燈組與視野升級','GTR 大燈、SHINDEN 魚眼霧燈、全車 LED 與後照鏡等。')}
    ${soon('貨斗防護漆料','roberlo 防刮漆料，保護貨斗與尾門。')}
    ${soon('鋁圈升級','OMEGA 鋁圈，專業拆裝與動平衡。')}
    ${soon('音響升級','韓國原裝卡旺專用喇叭組，無損線組安裝。')}
    ${soon('配備升級套裝','安全科技版、特仕版、原裝多功能方向盤。')}
  </div>
</div></section>

<section class="s"><div class="wrap">
  <div class="sh"><span class="no">車型對應指南</span><h2>單廂、大單廂、雙廂，先看哪些能搭</h2><p>細節仍依實車確認，2WD、4WD 的底盤結構也不同。</p></div>
  <table class="map"><thead><tr><th>車型</th><th>可搭配的自家研發項目</th></tr></thead><tbody>
    <tr><td><b>單廂</b></td><td>尿素桶防撞桿、車尾防撞鋼樑、灣岸空力套件、車身烤漆改色</td></tr>
    <tr><td><b>大單廂</b></td><td>尿素桶防撞桿、車尾防撞鋼樑、灣岸空力套件、車身烤漆改色</td></tr>
    <tr><td><b>雙廂</b></td><td>尿素桶防撞桿、車尾防撞鋼樑、灣岸空力套件、車身烤漆改色，另有雙廂專用的延長側踏組與 Travel 鋁合金行李橫桿</td></tr>
    <tr><td><b>4WD</b></td><td>4WD 專用鋁合金下護板</td></tr>
  </tbody></table>
  <p class="note">不確定自己的車適合哪些？傳車況照片到 LINE，我幫你確認。</p>
</div></section>

<section class="s"><div class="wrap two">
  ${ph('站長簡介：廖冠銘（Leo）在彰化店工作中或與車主交車合影','/img/about/leo-at-work.webp','廖冠銘（Leo）在彰化店進行 K2500 改裝施工','r43')}
  <div><div class="sh" style="margin-bottom:18px"><span class="no">職人站長</span><h2>廖冠銘（Leo）</h2></div>
    <p>KIA 卡旺 K2500 改裝顧問。具備汽車維修乙級證照、原廠經銷保修經驗與多年行銷經驗。</p>
    <p><b>以車會友，問車子、問改裝、問行銷，都可以來找我。</b></p>
    <p style="color:var(--mute);font-size:15px">${ADDR}</p>
    <div class="cta-row"><a class="btn line" href="${LINE}" target="_blank" rel="noopener">LINE 諮詢</a><a class="btn dark" href="/about/">關於我們</a></div></div>
</div></section>
${cta}`});

/* 關於 */
page({path:'/about/',cur:'/about/',title:`關於站長：廖冠銘（Leo）｜以車會友的 K2500 改裝職人｜${SITE}`,
desc:'廖冠銘（Leo），彰化 KIA 卡旺 K2500 改裝顧問，具汽車維修乙級證照與原廠經銷保修經驗。',
body:`
<div class="phead"><div class="wrap"><div class="crumb"><a href="/">首頁</a>　/　關於我們</div>
<h1>關於站長：廖冠銘（Leo）｜以車會友的 K2500 改裝職人</h1></div></div>
<section class="s"><div class="wrap two">
  <div>
    <p>嗨，我是廖冠銘（Leo），目前在彰化從事 KIA 卡旺 K2500 改裝顧問與相關服務，服務來自全台灣的單廂、大單廂與雙廂車主。</p>
    <p>我具備汽車維修乙級證照、原廠經銷保修經驗，以及多年行銷經驗。因為實際接觸過大量原廠保修與第一線工作車主，我很清楚貨車頭家最在意的不是華麗廣告詞，而是「鎖點會不會破壞車體」、「載重跑起來穩不穩」、「晚上跑山路照不照得清楚」，以及「裝完之後好不好保養」。</p>
    <p>這個網站不放制式價目表，因為每台卡旺的廂型、驅動方式與載貨用途都不一樣。網站上所有自家設計的金屬製研配件、空力套件、烤漆工藝，以及我們嚴選安裝的品牌套件，都堅持用彰化店內實拍照片說真話。</p>
    <p><b>以車會友，問車子、問改裝、問行銷，都可以來找我。</b></p>
    <div class="cta-row"><a class="btn line" href="${LINE}" target="_blank" rel="noopener">LINE 諮詢</a><a class="btn dark" href="/contact/">預約與交通</a></div>
  </div>
  ${ph('站長照：廖冠銘（Leo）在彰化店','/img/about/leo-portrait.webp','廖冠銘（Leo）彰化店站長形象照','r43')}
</div></section>
<section class="s white"><div class="wrap"><div class="sh"><span class="no">我們怎麼分</span><h2>自家研發，與嚴選品牌，分得清楚</h2></div>
<div class="specs"><div><h3>自家研發製作</h3><p>金屬製研系列、灣岸空力套件、車身烤漆改色。自己設計、自己施工，強調原車鎖點直上，減少不必要的車體破壞。</p></div>
<div><h3>嚴選品牌＋專業安裝</h3><p>底盤、燈組、貨斗防護漆料、鋁圈、音響、配備升級。非自家生產，皆經嚴選並由技師以無損工法安裝。</p></div>
<div><h3>為什麼不放價格</h3><p>每台車的廂型、驅動方式與用途不同，費用取決於這些條件。每個品項頁都會寫出「影響價格的因素」。</p></div>
<div><h3>保固</h3><p>選購配備皆享保固，保固詳情洽專員確認。</p></div></div>
<p class="note">本站為獨立改裝職人資訊站，非 KIA 原廠或台灣總代理官方網站。</p></div></section>
${cta}`});

/* 聯絡 */
page({path:'/contact/',cur:'/contact/',title:`預約到店與線上討論｜彰化實體據點｜${SITE}`,
desc:'LINE ID samleo14、電話 0979-670-565。彰化縣彰化市線東路一段據點，歡迎先傳車況照片線上聊聊再預約。',
body:`
<div class="phead"><div class="wrap"><div class="crumb"><a href="/">首頁</a>　/　聯絡我們</div>
<h1>預約到店與線上討論｜彰化實體據點</h1></div></div>
<section class="s"><div class="wrap contact-grid">
  <div>
    <p>每台車用途不同，歡迎傳車況照片到 LINE，我幫你評估適合的做法與費用。無論你想先看自家金屬製研件的實品做工、討論烤漆色號，或確認愛車適合哪種底盤與燈組搭配，都歡迎先線上聊聊再預約時間到彰化據點施工。</p>
    <div class="cta-row" style="margin:18px 0 26px"><a class="btn line" href="${LINE}" target="_blank" rel="noopener">LINE 諮詢（ID：samleo14）</a><a class="btn fill" href="${TELH}">電話預約 ${TEL}</a></div>
    <dl class="info">
      <div><dt>聯絡人</dt><dd>廖冠銘（Leo）</dd></div>
      <div><dt>LINE ID</dt><dd>samleo14（<a href="${LINE}" target="_blank" rel="noopener">點此直接加好友</a>）</dd></div>
      <div><dt>電話</dt><dd><a href="${TELH}">${TEL}</a></dd></div>
      <div><dt>據點地址</dt><dd>${ADDR}</dd></div>
      <div><dt>Google 商家</dt><dd><a href="${GBIZ}" target="_blank" rel="noopener">點此查看 Google 連結</a></dd></div>
      <div><dt>FB 粉專</dt><dd>Kia卡旺貨車 廖冠銘</dd></div>
      <div><dt>Email</dt><dd><a href="mailto:${MAIL}">${MAIL}</a></dd></div>
      <div><dt>保固說明</dt><dd>選購配備皆享保固，保固詳情洽銷售專員確認。</dd></div>
    </dl>
    <div class="qrs">
      <figure><img src="/img/shared/qr-line.png" alt="LINE 加好友 QR Code" width="128" height="128" loading="lazy"><figcaption>LINE</figcaption></figure>
      <figure><img src="/img/shared/qr-fb.png" alt="Facebook 粉專 QR Code" width="128" height="128" loading="lazy"><figcaption>Facebook</figcaption></figure>
    </div>
  </div>
  <div>
    ${ph('到店指引：彰化據點外觀與入口實拍','/img/contact/shop-entrance.webp','彰化據點外觀與施工車道入口實拍','r43')}
    <h2 style="font-size:19px;margin:22px 0 8px">傳照片時可以告訴我</h2>
    <ul class="dots"><li>車型：單廂、大單廂或雙廂，2WD 或 4WD</li><li>主要用途：工地、農園山路、跑市場、載重貨運</li><li>想解決的問題，或想做的改裝品項</li><li>車子正面、側面、車尾與車底的照片各一張</li></ul>
  </div>
</div></section>`});

/* 改裝品總覽 */
page({path:'/k2500-parts/',cur:'/k2500-parts/',title:`K2500 改裝品總覽｜自家金屬製研、空力改色與嚴選品牌專業安裝｜${SITE}`,
desc:'整理適用 KIA 卡旺 K2500 單廂、大單廂、雙廂改裝方案：主打自家設計金屬製研、灣岸空力套件與烤漆改色，並提供 TS 避震、燈組、防刮漆等嚴選品牌專業安裝。',
body:`
<div class="phead"><div class="wrap"><div class="crumb"><a href="/">首頁</a>　/　改裝品介紹</div>
<h1>適用 KIA 卡旺 K2500 改裝品總覽：自家研發工藝與嚴選品牌安裝</h1>
<p class="lead">本區依工藝來源分為「自家研發製作」與「嚴選品牌＋專業安裝」兩大區塊。每一項改裝品均詳列材質工法、適用車型、解決的實務問題與影響價格的因素，全站不放制式標價，協助車主依實際載貨與行車需求精準搭配。</p></div></div>
<section class="s"><div class="wrap">
  <div class="sh"><div class="zone">${own}</div><h2>自家研發製作</h2><p>自家設計、台灣開模與烤漆爐工序。</p></div>
  <div class="cards">
    <a class="card own" href="/mods/metal-craft/">${ph('金屬製研系列：尿素桶防撞桿實裝特寫','/img/mods/metal-craft/k2500-adblue-guard-mount.webp','適用 K2500 尿素桶防撞桿原車鎖點實裝特寫','r43')}<div class="body">${own}<h3>金屬製研系列</h3><p>自家設計、原車鎖點：尿素桶防撞桿、下護板、側踏、車尾防撞鋼樑、車頂架系統。</p><span class="more">查看 →</span></div></a>
    <a class="card own" href="/mods/aero-kit/">${ph('灣岸空力套件：前下巴密合度特寫','/img/mods/aero-kit/k2500-aero-lip-fitment.webp','適用 K2500 灣岸空力套件前下巴原車直上密合度特寫','r43')}<div class="body">${own}<h3>灣岸空力套件</h3><p>鋁製模具、3D 原車掃描，前下巴、鏡蓋、方向燈殼。</p><span class="more">查看 →</span></div></a>
    <a class="card own" href="/mods/body-paint/">${ph('車身烤漆改色：烤漆爐施工','/img/mods/body-paint/k2500-paint-booth-process.webp','K2500 全車烤漆改色於彰化店烤漆爐烘烤施工實拍','r43')}<div class="body">${own}<h3>車身烤漆改色</h3><p>烤漆爐烘烤全車改色，另有 30 度雙層消光霧面。</p><span class="more">查看 →</span></div></a>
  </div>
</div></section>
<section class="s white"><div class="wrap">
  <div class="sh"><div class="zone">${sel}</div><h2>嚴選品牌＋專業安裝</h2><p>非自家生產之配件，皆經實車測試嚴選並由技師以無損工法安裝。</p></div>
  <div class="cards">
    ${soon('底盤載重強化','韓國 TS 氮氣液壓避震器、彈簧鋼板、抗震優力膠、ATC 防傾桿、強化支撐彈簧。')}
    ${soon('燈組與視野升級','GTR 大燈、SHINDEN 魚眼霧燈、全車 LED、後照鏡、尾燈、照地燈、喇叭與雙手機架。')}
    ${soon('貨斗防護漆料','roberlo 防刮漆料，保護貨斗與尾門。')}
    ${soon('鋁圈升級','OMEGA 鋁圈，專業拆裝與動平衡。')}
    ${soon('音響升級','韓國原裝卡旺專用高音喇叭組。')}
    ${soon('配備升級套裝','安全科技版、特仕版、原裝多功能方向盤。')}
  </div>
</div></section>
${cta}`});

/* 品項頁 */
function product({path,name,fullTitle,desc,lead,problem,items,craft,fit,factors,photos,next,sel:isSel=false,extra=''}){
  const itemsHtml=items.map((it,i)=>`<div class="item"><div class="n">${String(i+1).padStart(2,'0')}</div><div><h3>${it[0]}${it[2]?`<span class="badge">${it[2]}</span>`:''}</h3><p>${it[1]}</p></div></div>`).join('');
  const gal=photos.map(p=>ph(p[0],p[1],p[2],'')).join('\n');
  const nx=next.map(n=>`<a href="${n[0]}"><small>${n[2]||'自家研發製作'}</small><b>${n[1]}</b></a>`).join('');
  page({path,cur:'/k2500-parts/',title:`${fullTitle}｜${SITE}`,desc,body:`
<div class="phead"><div class="wrap"><div class="crumb"><a href="/">首頁</a>　/　<a href="/k2500-parts/">改裝品介紹</a>　/　${name}</div>
${isSel?sel:own}<h1>${name}</h1><p class="lead">${lead}</p></div></div>
<section class="s" style="padding-bottom:40px"><div class="wrap"><div class="car">${gal}</div><p class="car-hint">← 左右滑動看更多實拍（照片位置預留，待放入彰化店內施工與完工照）</p></div></section>
<section class="s white"><div class="wrap two"><div><div class="sh" style="margin-bottom:0"><span class="no">這項改裝解決什麼問題</span><h2>為什麼要做</h2></div></div><div><p style="font-size:17px">${problem}</p></div></div></section>
<section class="s"><div class="wrap"><div class="sh"><span class="no">包含品項與功能特色</span><h2>有哪些品項</h2></div><div class="items">${itemsHtml}</div>${extra}</div></section>
<section class="s white"><div class="wrap"><div class="sh"><span class="no">材質工法與適用車型</span><h2>怎麼做、適合哪些車</h2></div>
<div class="specs"><div><h3>材質與工法</h3><p>${craft}</p></div><div><h3>適用車型</h3><p>${fit}</p></div></div></div></section>
<section class="s"><div class="wrap"><div class="sh"><span class="no">影響價格的因素</span><h2>本站不標價，因為這些條件會不同</h2></div>
<ul class="dots" style="max-width:780px">${factors.map(f=>`<li>${f}</li>`).join('')}</ul></div></section>
${cta}
<section class="s" style="border-bottom:0"><div class="wrap"><div class="sh"><span class="no">繼續看</span><h2>${isSel?'其他改裝品':'其他自家研發製作'}</h2></div><div class="next">${nx}</div></div></section>`});
}
product({path:'/mods/metal-craft/',name:'金屬製研系列',fullTitle:'適用 K2500 金屬製研系列（自家設計・原車鎖點）',
desc:'自家研發製作的 K2500 金屬護具與載物配件：尿素桶防撞桿、4WD 鋁合金下護板、雙廂延長側踏、車尾防撞鋼樑、車頂行李籃與 Travel 鋁合金行李橫桿。',
lead:'針對 K2500 的實際痛點，自己設計、製作護具與載物配件，強調原車鎖點直上。',
problem:'商用貨車進出工地、山路與農園時，底盤尿素桶與中冷器易受損、雙廂上下車不便、車尾無防護、車頂空間不足。這一系列就是針對這些日常痛點開發。',
items:[['尿素桶防撞桿','專為保護車底裸露之尿素桶設計，降低行經工地、農路碎石或高低落差時撞擊受損的風險。'],
['雙廂專用延長側踏組','加長側邊踏板面積，讓雙廂前後座乘客與駕駛上下車更穩固、不易踩空。','雙廂專用'],
['4WD 專用鋁合金下護板','針對四輪驅動車型底盤結構設計，防護行駛泥濘、碎石路面時跳石與汙泥擊中中冷器。','4WD 專用'],
['車尾防撞鋼樑','強化車尾下方防護結構，降低倒車靠台或後方輕微碰撞時直接傷及車體的風險。'],
['車頂行李籃','擴充車頂載物空間，方便放置長型工具、梯具或戶外裝備。'],
['Travel 鋁合金行李橫桿','提供雙廂車頂穩固的橫桿承載基礎，方便後續搭配各類車頂載運配件。','雙廂專用']],
craft:'據點自家設計開發，強調對應原車鎖點直上安裝，減少不必要的車體鑽孔破壞；依部件功能選用金屬／鋁合金材質製作。',
fit:'適用 KIA 卡旺 K2500。延長側踏組與 Travel 鋁合金行李橫桿為雙廂專用；鋁合金下護板為 4WD 專用；其餘品項依單廂、大單廂、雙廂實車確認。',
factors:['選擇單一防護件，或整套多件一起搭配施工。','車型與驅動方式差異（單廂、大單廂、雙廂，2WD、4WD 對應結構不同）。','車頂系統是否同時搭配橫桿與行李籃，以及是否需配合原車已有帆布架或設備調整安裝。','若車主有驗車或監理變更相關需求，所需配合之檢驗前置作業與文件確認。'],
photos:[['尿素桶防撞桿實裝底盤特寫',P('metal-craft','k2500-adblue-guard-mount.webp'),'適用 K2500 尿素桶防撞桿原車鎖點實裝特寫'],
['4WD 鋁合金下護板原車鎖點施工照',P('metal-craft','k2500-4wd-skidplate-install.webp'),'卡旺 4WD 鋁合金下護板彰化店底盤施工實拍'],
['雙廂延長側踏成品側拍',P('metal-craft','k2500-double-cab-step-side.webp'),'卡旺 K2500 雙廂延長側踏組完工側面實拍'],
['車尾防撞鋼樑安裝前後對比',P('metal-craft','k2500-rear-beam-before-after.webp'),'卡旺 K2500 車尾防撞鋼樑安裝前後對比'],
['車頂行李籃與 Travel 橫桿實裝三視角',P('metal-craft','k2500-roof-rack-travel-3view.webp'),'卡旺 K2500 雙廂車頂行李籃與 Travel 鋁合金橫桿實裝三視角'],
['焊道與表面處理近拍（工藝細節）',P('metal-craft','k2500-weld-finish-closeup.webp'),'卡旺 K2500 金屬護具焊道與表面處理近拍']],
next:[['/mods/aero-kit/','灣岸空力套件'],['/mods/body-paint/','車身烤漆改色']]});
product({path:'/mods/aero-kit/',name:'灣岸空力套件',fullTitle:'適用 K2500 灣岸空力套件（台灣研發・鋁製模具・3D 原車掃描）',
desc:'台灣研發設計、鋁製模具成型、3D 原車掃描的 K2500 灣岸空力套件：前下巴、後照鏡飾蓋、方向燈殼，ABS 強化熱塑材質，原車直上不破壞保險桿。',
lead:'台灣研發設計，鋁製模具成型，3D 原車掃描開發密合度。原車直上，不破壞原車保險桿。',
problem:'原廠商用車車頭造型過於單調，市面劣質玻璃纖維套件密合度差，且容易破壞原車保險桿。這套件從密合度與不傷原車出發開發。',
items:[['空力套裝','包含前下巴套件、後照鏡飾蓋、方向燈殼，打造俐落的 KDM（韓系）商用車外觀風格。']],
craft:'台灣研發設計、鋁製模具成型、3D 原車掃描開發密合度；採用 ABS 強化熱塑材質與三段式本體設計，強調原車直上、不破壞原車保險桿。',
fit:'適用 KIA 卡旺 K2500（單廂、大單廂、雙廂皆可依實車確認安裝）。',
factors:['選擇單件選配，或整組空力套裝（前下巴＋後照鏡飾蓋＋方向燈殼）。','烤漆配色需求（與車身同色烤漆、雙色跳色，或搭配消光霧面處理）。','原車前保險桿與後照鏡外殼既有車況（是否已有刮傷、變形需先整理）。'],
photos:[['完工全車前 45 度實景',P('aero-kit','k2500-aero-kit-front45.webp'),'卡旺 K2500 灣岸空力套件完工全車前 45 度實拍'],
['三段式本體開箱與合車對位施工照',P('aero-kit','k2500-aero-lip-fitment-process.webp'),'卡旺 K2500 灣岸空力套件三段式本體對位施工實拍'],
['前下巴與原車保桿密合度微距特寫（呈現不破壞保桿）',P('aero-kit','k2500-aero-lip-fitment.webp'),'適用 K2500 灣岸空力套件前下巴原車直上密合度特寫'],
['後照鏡飾蓋與方向燈殼近拍',P('aero-kit','k2500-mirror-cover-turn-lamp.webp'),'卡旺 K2500 後照鏡飾蓋與方向燈殼近拍']],
next:[['/mods/metal-craft/','金屬製研系列'],['/mods/body-paint/','車身烤漆改色']]});
product({path:'/mods/body-paint/',name:'車身烤漆改色',fullTitle:'適用 K2500 車身烤漆改色（烤漆爐烘烤・30 度雙層消光霧面）',
desc:'K2500 單廂、大單廂、雙廂全車烤漆改色，皆使用烤漆爐烘烤施工，另有 30 度雙層消光霧面漆面選項。',
lead:'全車改色皆使用烤漆爐烘烤施工，確保漆面附著度、均勻度與成色品質。',
problem:'原廠商用車色選擇有限、車漆日曬老化，或想把工作車打造成專屬品牌色、個人風格車。',
items:[['全車烤漆改色','提供單廂、大單廂、雙廂車身客製改色，打造具辨識度的個人或品牌工作車外觀。'],['消光霧面（30 度）雙層消光漆','針對偏好低調硬派質感的車主，提供 30 度消光霧面雙層漆面選項。']],
craft:'全車改色皆使用烤漆爐烘烤施工，確保漆面附著度、均勻度與成色品質；消光款式採 30 度雙層消光漆工法。',
fit:'適用 KIA 卡旺 K2500 單廂、大單廂、雙廂。',
factors:['車型廂體與烤漆面積差異（單廂、大單廂、雙廂施作面積不同）。','漆面工法選擇（一般烤漆改色，或 30 度雙層消光霧面漆，以及是否包含特殊色系）。','原車鈑金與舊漆狀況（是否有凹痕、鏽蝕，或既有貼膜、配件需先拆裝與鈑金整平）。','是否同步施作車內門框、貨斗，或加選配件同色烤漆，以及後續監理站行照車色變更之配合事項。'],
photos:[['改色前後全車對比（前 45 度、側面、車尾）',P('body-paint','k2500-repaint-before-after.webp'),'卡旺 K2500 全車烤漆改色前後對比實拍'],
['烤漆爐內烘烤施工實景',P('body-paint','k2500-paint-booth-process.webp'),'K2500 全車烤漆改色於彰化店烤漆爐烘烤施工實拍'],
['車體拆裝遮蔽前處理',P('body-paint','k2500-paint-prep-masking.webp'),'卡旺 K2500 改色前車體拆裝與遮蔽前處理實拍'],
['30 度雙層消光霧面漆面近拍（光澤質感）',P('body-paint','k2500-matte30-finish-closeup.webp'),'卡旺 30 度雙層消光霧面漆面質感近拍']],
next:[['/mods/metal-craft/','金屬製研系列'],['/mods/aero-kit/','灣岸空力套件']]});

const ph1=(slug,list)=>list.map(([a,b,c])=>[a,P(slug,b),c]);
product({sel:true,path:'/mods/chassis-suspension/',name:'底盤載重強化',fullTitle:'適用 K2500 底盤載重強化（TS 避震器・防傾桿・優力膠）',
desc:'K2500 底盤載重強化：韓國 TS 氮氣液壓避震器、彈簧鋼板、抗震優力膠、ATC 防傾桿與強化支撐彈簧，由技師依載重與路況搭配安裝調校。',
lead:'嚴選針對商用車載重特性的底盤件，由技師依你的載重與路況搭配安裝與阻尼調校。',
problem:'原廠貨車空車彈跳、重載後車尾下沉軟腳、跑山路或高速變換車道時側傾過大，都是底盤支撐與阻尼不足造成的行車不穩。',
items:[['韓國 TS 氮氣液壓避震器','具備 16 段阻尼調整與 11mm 支撐承重彈簧，可依空車與載重習慣微調路感。'],['彈簧鋼板','強化後軸載重支撐結構。'],['抗震優力膠 4P','減少底盤震動與異音傳遞，提升行路紮實度。'],['ATC 防傾桿','抑制貨車高重心過彎時的車身側傾。'],['強化支撐彈簧','輔助提升承載支撐性。']],
craft:'嚴選針對商用車載重特性開發的品牌底盤件，由具汽車維修乙級證照與原廠保修背景的技師，依車主實際載重與路況搭配安裝與阻尼調校。',
fit:'適用 KIA 卡旺 K2500（依 2WD、4WD，單廂、大單廂、雙廂底盤結構對應選配）。',
factors:['單項升級（例如只改避震器或防傾桿）與全套底盤載重強化組合之差異。','車型驅動方式（2WD 與 4WD 前後懸吊結構不同）與日常載重需求。','安裝後是否需同步進行底盤定位、既有老化襯套或零件檢查更換。'],
photos:ph1('chassis-suspension',[['TS 氮氣液壓避震器 16 段阻尼旋鈕與 11mm 彈簧特寫','k2500-ts-shock-16click.webp','適用 K2500 韓國 TS 氮氣液壓避震器 16 段阻尼實裝照'],['頂車機上拆裝施工照','k2500-suspension-lift-install.webp','卡旺 K2500 底盤避震器於彰化店頂車機拆裝施工實拍'],['彈簧鋼板、優力膠、ATC 防傾桿裝車底盤全景','k2500-atc-swaybar-underbody.webp','適用 K2500 ATC 防傾桿與底盤強化件裝車全景']]),
next:nxt('/mods/chassis-suspension/')});

product({sel:true,path:'/mods/lighting-vision/',name:'燈組與視野升級',fullTitle:'適用 K2500 燈組與視野升級（GTR 大燈・魚眼霧燈・LED・後照鏡）',
desc:'K2500 燈組與視野升級：GTR 大燈、SHINDEN 魚眼霧燈、全車 LED、韓版與全視線後照鏡、LED 光環尾燈、極光照地燈、專用喇叭與雙手機架。',
lead:'清晨跑市場、山區夜路、雨霧天，視線與警示都不能將就。選卡旺專用規格，以無損對插線組安裝。',
problem:'清晨跑市場、山區夜路照明不足、雨霧天視線差、車側與車尾死角大，以及原廠喇叭與手機放置不便等日常痛點。',
items:[['GTR 大燈升級','具備三階切線設計，集中夜間照明光型、減少對向刺眼眩光。'],['SHINDEN 卡旺專用魚眼霧燈','SD 次世代魚眼結構，提供黃金眼（雨霧穿透佳）或 6000K 白光二選一。'],['全車 LED 燈組','涵蓋日行燈、大燈、遠燈、前後方向燈、後霧燈與倒車燈。'],['LED 霧燈','提供直插白光、雙旋黃金眼、雙旋螢光綠選項。'],['LED 室內燈與牌照燈','採用 CANBUS 解碼王規格（單廂 3P／雙廂 4P），避免亮故障燈。'],['極光側邊照地燈','12V 美國燈芯防水高亮燈搭配快速防水開關，提升夜間上下貨與窄巷會車側邊能見度。'],['LED 韓版後照鏡','整合 LED 方向燈與全視線鏡片，擴大後方視野並提升轉向警示。'],['全視線後照鏡組','整片全視線鏡片（黑色外觀），改善原廠後照鏡視野死角。'],['LED 光環尾燈組','卡旺專用原車直上免改線，整合後尾燈、煞車燈、後方向燈、雙倒車燈與反光片。'],['專用喇叭改裝','採用專用插座無損音質設計，高功率高低音混合，提升行車警示穿透力。'],['雙手機架組合','中控專用底座＋A 柱手把原車孔位底座，提供重力／磁吸二選一，穩固不遮視線。']],
craft:'嚴選卡旺專用規格與無損對插線組，避免隨意破線影響原車電路穩定性；照地燈配備獨立防水開關與整線保護。',
fit:'適用 KIA 卡旺 K2500（室內燈依單廂 3P、雙廂 4P 區分，其餘依實車接頭確認）。',
factors:['單項升級（如僅換魚眼霧燈或後照鏡）與全車燈組、視野整體規劃之差異。','燈具等級與光色規格選擇（例如一般直插 LED、SHINDEN 魚眼霧燈、GTR 大燈升級）。','車廂型式差異（例如單廂與雙廂室內燈顆數、側邊照地燈走線長度不同）。','大燈改裝若涉及驗車光型與監理變更需求，相關檢查與配合程序之差異。'],
photos:ph1('lighting-vision',[['GTR 大燈夜間三階切線實拍（對牆＋道路）','k2500-gtr-headlight-cutoff.webp','適用 K2500 GTR 大燈升級夜間三階切線實拍'],['SHINDEN 魚眼霧燈黃金眼與 6000K 白光實拍','k2500-shinden-fog-light.webp','卡旺 K2500 SHINDEN 魚眼霧燈黃金眼與白光夜間實拍'],['極光側邊照地燈夜間照明與防水開關特寫','k2500-side-worklight-night.webp','卡旺極光側邊照地燈夜間上下貨照明實拍'],['LED 韓版與全視線後照鏡視野對比','k2500-mirror-view-compare.webp','卡旺 K2500 LED 韓版後照鏡與全視線鏡片視野對比'],['LED 光環尾燈點亮實拍','k2500-halo-tail-light.webp','卡旺 K2500 LED 光環尾燈點亮實拍'],['雙手機架原車孔位特寫','k2500-dual-phone-mount.webp','卡旺 K2500 雙手機架組原車孔位安裝特寫']]),
next:nxt('/mods/lighting-vision/')});

product({sel:true,path:'/mods/bed-coating/',name:'貨斗防護漆料',fullTitle:'適用 K2500 貨斗防護漆料（roberlo 防刮漆料）',
desc:'K2500 貨斗與尾門 roberlo 防刮漆料：標準色消光黑，粗顆粒防滑防刮保護層，依尾門或貨斗範圍施作。',
lead:'貨斗是小貨車最重要的生財空間，拖拉機具、棧板、農作和建材，都在磨它的漆。',
problem:'貨斗與尾門頻繁拖拉機具、棧板、農作或建材，造成原漆刮花、生鏽與表面濕滑。',
items:[['roberlo 防刮漆料','專為貨斗與尾門耐刮防撞設計，標準色為消光黑，可依需求施作於 2–2.5 呎、3–3.5 呎、4–4.5 呎尾門或貨斗防護區域。']],
craft:'選用西班牙品牌 roberlo 防刮塗料，施工前落實表面清潔、研磨與遮蔽，均勻噴塗形成粗顆粒防滑防刮保護層。',
fit:'適用 KIA 卡旺 K2500 單廂、大單廂、雙廂各尺寸貨斗與尾門。',
factors:['施作範圍大小（僅施作 2–2.5 呎、3–3.5 呎、4–4.5 呎尾門，或延伸至整個貨斗內側與欄板）。','車型貨斗長度差異（單廂、大單廂、雙廂面積不同）。','原貨斗表面車況（新車直接施作，或舊車需先進行除鏽、補土與清潔前處理）。'],
photos:ph1('bed-coating',[['貨斗與尾門研磨遮蔽前處理施工照','k2500-roberlo-prep-masking.webp','卡旺 K2500 貨斗尾門研磨遮蔽前處理施工實拍'],['roberlo 防刮漆料噴塗作業照','k2500-roberlo-spraying.webp','卡旺 K2500 尾門 roberlo 防刮漆料噴塗作業實拍'],['消光黑粗顆粒防刮層微距特寫','k2500-roberlo-texture-closeup.webp','適用 K2500 尾門施作 roberlo 防刮漆料消光黑顆粒質感特寫'],['完工後整斗與尾門實景','k2500-roberlo-finished-bed.webp','卡旺 K2500 貨斗與尾門 roberlo 防刮漆完工實拍']]),
next:nxt('/mods/bed-coating/')});

product({sel:true,path:'/mods/omega-wheels/',name:'鋁圈升級',fullTitle:'適用 K2500 鋁圈升級（OMEGA 鋁圈）',
desc:'K2500 OMEGA 鋁圈升級：取代原廠鐵圈，含專業拆裝與動平衡。',
lead:'取代原廠鐵圈，讓商用貨車兼顧工作實用與硬派外型。',
problem:'原廠鐵圈易生鏽、外型單調。換上專為商用貨車外觀與行駛需求搭配的鋁圈，整車視覺更俐落。',
items:[['OMEGA 鋁圈','專為商用貨車外觀與行駛需求搭配之嚴選鋁圈款式，取代原廠鐵圈，提升整車視覺俐落度與耐用表現。']],
craft:'選用嚴選品牌鋁圈並搭配專業拆裝與動平衡施工，確保載重行駛時輪組運轉平順。',
fit:'適用 KIA 卡旺 K2500（依 2WD、4WD 輪胎規格與輪軸型式實車確認）。',
factors:['僅更換鋁圈（沿用原胎）或同步升級商用載重輪胎。','車型輪軸規格差異（單輪、雙輪配置與所需鋁圈數量不同）。','是否加選胎壓偵測器同步安裝或底盤定位調整。'],
photos:ph1('omega-wheels',[['原廠鐵圈與 OMEGA 鋁圈實車對比','k2500-omega-vs-steel-wheel.webp','卡旺 K2500 原廠鐵圈與 OMEGA 鋁圈實車對比'],['裝車拆裝與動平衡施工照','k2500-omega-balancing.webp','卡旺 K2500 OMEGA 鋁圈拆裝與動平衡施工實拍'],['輪圈側面特寫','k2500-omega-wheel-side.webp','適用 K2500 升級 OMEGA 鋁圈輪圈側面特寫'],['全車正側面比例成品照','k2500-omega-full-side.webp','適用 K2500 升級 OMEGA 鋁圈全車側面實拍']]),
next:nxt('/mods/omega-wheels/')});

product({sel:true,path:'/mods/audio-upgrade/',name:'音響升級',fullTitle:'適用 K2500 音響升級（韓國原裝卡旺專用喇叭組）',
desc:'K2500 音響升級：韓國原裝卡旺專用高音喇叭組，含 6.5 吋碳纖維中低音喇叭、音質處理器與專用線組，無損安裝。',
lead:'長途送貨、跑高速公路，聽音樂、廣播和導航語音都要清楚不刺耳。',
problem:'貨車原廠音響單薄模糊，長途送貨時，廣播與導航語音不夠清楚。',
items:[['卡旺專用高音喇叭組（韓國原裝進口）','整組共 4 顆喇叭，包含 6.5 吋碳纖維中低音喇叭、音質處理器＋專用線組、韓國原裝高音喇叭與高音電容。']],
craft:'韓國原裝專用套件搭配專用線組無損安裝，不隨意剪斷原車線路，並依駕駛艙空間調整人聲與高低音層次。',
fit:'適用 KIA 卡旺 K2500 單廂、大單廂、雙廂。',
factors:['原車主機形式（原廠主機或已升級安卓車機之線組對接需求）。','是否同步加選車門隔音制震工程以減少商用車共鳴。','是否與車內多媒體主機一起整合施工。'],
photos:ph1('audio-upgrade',[['韓國原裝 4 顆喇叭、音質處理器與專用線組實品照','k2500-audio-kit-parts.webp','卡旺 K2500 韓國原裝喇叭組、音質處理器與專用線組實品'],['拆門板無損對插施工照','k2500-audio-door-install.webp','卡旺 K2500 車門拆板喇叭無損對插施工實拍'],['6.5 吋碳纖維中低音與高音喇叭固定特寫','k2500-audio-carbon-speaker-install.webp','適用 K2500 韓國原裝 6.5 吋碳纖維中低音喇叭專用線組無損安裝實拍']]),
next:nxt('/mods/audio-upgrade/')});

product({sel:true,path:'/mods/tech-packages/',name:'配備升級套裝',fullTitle:'適用 K2500 配備升級套裝（安全科技版・特仕版・多功能方向盤）',
desc:'K2500 配備升級套裝：安全科技版（9 吋安卓螢幕、360 度環景、胎壓偵測）、特仕版與原裝多功能方向盤（定速巡航）。',
lead:'一次補齊貨車最常缺的死角監控、胎壓警示、長途定速巡航與貨斗基礎防護。',
problem:'一次補齊貨車最常缺乏的 360 度死角監控、六輪胎壓安全警示、長途定速巡航、隔熱與貨斗基礎緩衝防護。',
items:[['安全科技版套裝','台灣美邁車用電子 9 吋安卓觸控螢幕、高清四錄影監控＋360 度環景、無線 CarPlay、卡旺專用底座、六輪胎壓偵測器（含太陽能與 USB 供電）。'],['特仕版套裝','電子式前後行車紀錄器、GPS 天眼測速、PVC 格紋防水踏墊、深黑晴雨窗組、專用倒車蜂鳴器、貨斗橡膠墊（5mm 加厚）、SmithBella 奈米隔熱紙。'],['原裝多功能方向盤','整合定速巡航套件與多媒體音控鍵，大幅減輕長途高速駕駛疲勞。']],
extra:'<p class="note">對照參考：原廠標準版動力為 130ps／26kgm，以上套裝皆為針對實用安全與舒適度的升級配置。</p>',
craft:'使用卡旺專用底座與對應線組整潔藏線施工；四錄環景鏡頭依車身與貨斗長度精準校準視角，避免拼接變形。',
fit:'適用 KIA 卡旺 K2500 單廂、大單廂、雙廂（走線長度與貨斗橡膠墊依廂型對應）。',
factors:['選擇單項配備、單一套裝（安全科技版或特仕版），或整合加選原裝多功能方向盤。','車型廂體與貨斗配置（單廂、大單廂、雙廂走線長度，是否已有帆布架或後車斗設備影響環景鏡頭架設位置）。','隔熱紙透光度等級或行車紀錄器等細項客製調整。'],
photos:ph1('tech-packages',[['9 吋安卓機開啟 360 度環景畫面實拍','k2500-360-camera-screen.webp','適用 K2500 9 吋安卓螢幕與 360 度環景實車畫面'],['環景鏡頭走線與固定位置特寫','k2500-360-camera-wiring.webp','卡旺 K2500 環景鏡頭走線與固定位置特寫'],['六輪胎壓偵測器螢幕實拍','k2500-tpms-screen.webp','卡旺 K2500 六輪胎壓偵測器螢幕顯示實拍'],['原裝多功能方向盤定速與音控鍵特寫','k2500-cruise-steering-wheel.webp','卡旺原裝多功能方向盤定速巡航改裝實拍'],['5mm 貨斗橡膠墊與防水踏墊實裝照','k2500-rubber-mat-installed.webp','卡旺 K2500 5mm 貨斗橡膠墊與防水踏墊實裝照']]),
next:nxt('/mods/tech-packages/')});

fs.writeFileSync(OUT+'/404.html','<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>找不到頁面</title><link rel="stylesheet" href="/css/style.css"><body><div class="wrap" style="padding:90px 22px"><h1>找不到這一頁</h1><p style="margin:16px 0 24px">回首頁看看，或直接 LINE 問我。</p><a class="btn fill" href="/">回首頁</a></div></body></html>');
fs.writeFileSync(OUT+'/README.md',`# 貨車研改社網站

## 架構
首頁／關於我們／改裝品介紹（9 個品項頁，由 tools/pages.mjs 產生，要改內容請 Claude 改）／相簿／文章／最新消息／聯絡我們。
相簿、文章、最新消息由**後台**新增：網址 + /admin/（Decap CMS，內容存成 content/ 底下的 Markdown，圖片進 img/uploads/）。

## 部署（Netlify，要連 GitHub，不能用拖曳）
1. Netlify 連 GitHub repo，Base directory 填 craft-site（netlify.toml 已設好建置指令）。
2. Site settings → Access control → OAuth → Install provider → GitHub（填 GitHub OAuth App 的 Client ID／Secret）。
3. admin/config.yml 的 branch 要等於 Netlify 發佈的分支（目前寫 main）。
4. 之後開 網址/admin/ → Login with GitHub → 新增相簿／文章／消息 → Publish，約 1 分鐘上線。
- 草稿（勾「先不公開」）不會產生頁面；content/*/example-draft.md 是範例，可在後台刪除。
- 本機預覽：npm install && node tools/pages.mjs && node tools/content.mjs --drafts
- sitemap.xml 與 robots.txt 由建置時依 Netlify 的 URL（或環境變數 SITE_URL）自動產生。

## 規矩
- 全站不放價格；照片只用彰化店實拍；頁尾非原廠聲明不可拿掉。
- JSON-LD 待正式網域。照片：虛線框註解內有 <img> 範本。
`);
console.log('built');
