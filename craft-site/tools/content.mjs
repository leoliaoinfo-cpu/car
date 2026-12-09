// 讀 content/ 底下後台新增的 Markdown，產生 相簿／文章／最新消息 頁面與 sitemap。
// 用法：node tools/content.mjs            （正式：略過 draft）
//       node tools/content.mjs --drafts   （本機預覽：連草稿一起產生）
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import {marked} from 'marked';
import {OUT,SITE,LINE,TEL,TELH,page} from './layout.mjs';

const SHOW_DRAFTS=process.argv.includes('--drafts');
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const plain=s=>String(s??'').replace(/[#*_>`\[\]!]/g,'').replace(/\s+/g,' ').trim();
const fmt=d=>{const t=new Date(d);return isNaN(t)?'':`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`};

function load(dir){
  const p=path.join(OUT,'content',dir);
  if(!fs.existsSync(p))return [];
  return fs.readdirSync(p).filter(f=>f.endsWith('.md')).map(f=>{
    const g=matter(fs.readFileSync(path.join(p,f),'utf8'));
    return {slug:f.replace(/\.md$/,''),...g.data,body:g.content};
  }).filter(e=>e.title&&(SHOW_DRAFTS||!e.draft))
    .sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
}
// 刪掉上次產生的子資料夾（含已被後台刪除的項目），保留 index.html 之外的東西不碰
function clean(dir){
  const p=path.join(OUT,dir);
  if(fs.existsSync(p))for(const f of fs.readdirSync(p))fs.rmSync(path.join(p,f),{recursive:true,force:true});
}
const cta=`<section class="s white"><div class="wrap"><div class="cta-box">
  <h2>每台車用途不同，歡迎傳車況照片到 LINE</h2>
  <p>每台車用途不同，歡迎傳車況照片到 LINE，我幫你評估適合的做法與費用。</p>
  <div class="cta-row"><a class="btn line" href="${LINE}" target="_blank" rel="noopener">LINE 諮詢（ID：samleo14）</a><a class="btn dark" href="${TELH}">電話預約 ${TEL}</a></div>
</div></div></section>`;
const head=(crumb,h1,lead='')=>`<div class="phead"><div class="wrap"><div class="crumb"><a href="/">首頁</a>　/　${crumb}</div>
<h1>${esc(h1)}</h1>${lead?`<p class="lead">${esc(lead)}</p>`:''}</div></div>`;
const empty=t=>`<p class="empty">${t}</p>`;
const img=(src,alt,cls='')=>`<img${cls?` class="${cls}"`:''} src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;
const md=s=>marked.parse(s||'',{mangle:false,headerIds:false});
const urls=['/','/about/','/k2500-parts/','/contact/','/album/','/articles/','/news/'];
const lastmod={};

/* ---------- 最新消息 ---------- */
clean('news');
const news=load('news');
const newsCard=e=>`<a class="card nw" href="/news/${e.slug}/">${e.image?img(e.image,e.title):''}<div class="body"><span class="meta">${fmt(e.date)}</span><h3>${esc(e.title)}</h3><p>${esc(e.summary||plain(e.body).slice(0,60))}</p><span class="more">閱讀全文 →</span></div></a>`;
page({path:'/news/',cur:'/news/',title:`最新消息｜${SITE}`,desc:'貨車研改社的最新消息：施工動態、公告與營業資訊。',
 body:`${head('最新消息','最新消息','施工動態、公告與營業資訊。')}
<section class="s"><div class="wrap">${news.length?`<div class="cards">${news.map(newsCard).join('')}</div>`:empty('目前還沒有消息，有新動態會放在這裡。')}</div></section>${cta}`});
for(const e of news){
  urls.push(`/news/${e.slug}/`);lastmod[`/news/${e.slug}/`]=fmt(e.date);
  page({path:`/news/${e.slug}/`,cur:'/news/',title:`${e.title}｜最新消息｜${SITE}`,desc:esc(e.summary||plain(e.body).slice(0,110)),
   body:`${head(`<a href="/news/">最新消息</a>　/　${esc(e.title)}`,e.title)}
<article class="s"><div class="wrap narrow"><p class="meta">${fmt(e.date)}</p>${e.image?img(e.image,e.title,'hero-img'):''}<div class="prose">${md(e.body)}</div>
<p><a class="btn dark" href="/news/">← 回最新消息</a></p></div></article>${cta}`});
}

/* ---------- 文章 ---------- */
clean('articles');
const arts=load('articles');
const artCard=e=>`<a class="card" href="/articles/${e.slug}/">${e.cover?img(e.cover,e.title):''}<div class="body"><span class="meta">${fmt(e.date)}</span><h3>${esc(e.title)}</h3><p>${esc(e.summary||plain(e.body).slice(0,80))}</p><span class="more">閱讀文章 →</span></div></a>`;
page({path:'/articles/',cur:'/articles/',title:`改裝文章｜適用 KIA 卡旺 K2500 的實務心得｜${SITE}`,desc:'卡旺 K2500 改裝的實務文章：安裝心得、選配重點與使用經驗。',
 body:`${head('文章','改裝文章','適用卡旺 K2500 的安裝心得、選配重點與使用經驗。')}
<section class="s"><div class="wrap">${arts.length?`<div class="cards">${arts.map(artCard).join('')}</div>`:empty('文章準備中，完成後會放在這裡。')}</div></section>${cta}`});
for(const e of arts){
  urls.push(`/articles/${e.slug}/`);lastmod[`/articles/${e.slug}/`]=fmt(e.date);
  page({path:`/articles/${e.slug}/`,cur:'/articles/',title:`${e.title}｜${SITE}`,desc:esc(e.summary||plain(e.body).slice(0,110)),
   body:`${head(`<a href="/articles/">文章</a>　/　${esc(e.title)}`,e.title)}
<article class="s"><div class="wrap narrow"><p class="meta">${fmt(e.date)}</p>${e.cover?img(e.cover,e.title,'hero-img'):''}<div class="prose">${md(e.body)}</div>
<p><a class="btn dark" href="/articles/">← 回文章列表</a></p></div></article>${cta}`});
}

/* ---------- 相簿 ---------- */
clean('album');
const albums=load('album');
const cover=e=>e.cover||e.photos?.[0]?.image;
const albCard=e=>`<a class="card" href="/album/${e.slug}/">${cover(e)?img(cover(e),e.title):''}<div class="body">${e.category?`<span class="tag sel">${esc(e.category)}</span>`:''}<h3>${esc(e.title)}</h3><span class="meta">${fmt(e.date)}・${(e.photos||[]).length} 張</span></div></a>`;
const cats=[...new Set(albums.map(a=>a.category).filter(Boolean))];
page({path:'/album/',cur:'/album/',title:`施工相簿｜卡旺 K2500 改裝實拍｜${SITE}`,desc:'卡旺 K2500 改裝施工與完工實拍相簿，全部為彰化店內實車拍攝。',
 body:`${head('相簿','施工相簿','彰化店內實車拍攝的施工過程與完工照。')}
<section class="s"><div class="wrap">${cats.length>1?`<p class="cats">${cats.map(c=>`<span class="tag sel">${esc(c)}</span>`).join(' ')}</p>`:''}${albums.length?`<div class="cards">${albums.map(albCard).join('')}</div>`:empty('相簿準備中，施工實拍會陸續放在這裡。')}</div></section>${cta}`});
for(const e of albums){
  urls.push(`/album/${e.slug}/`);lastmod[`/album/${e.slug}/`]=fmt(e.date);
  const ph=(e.photos||[]).filter(p=>p.image);
  page({path:`/album/${e.slug}/`,cur:'/album/',title:`${e.title}｜施工相簿｜${SITE}`,desc:esc(e.description||`${e.title}：卡旺 K2500 改裝實拍。`),
   body:`${head(`<a href="/album/">相簿</a>　/　${esc(e.title)}`,e.title)}
<section class="s"><div class="wrap"><p class="meta">${fmt(e.date)}${e.category?`・${esc(e.category)}`:''}</p>${e.description?`<div class="prose">${md(e.description)}</div>`:''}
<div class="gallery">${ph.map(p=>`<figure>${img(p.image,p.caption||e.title)}${p.caption?`<figcaption>${esc(p.caption)}</figcaption>`:''}</figure>`).join('')}</div>
<p><a class="btn dark" href="/album/">← 回相簿</a></p></div></section>${cta}`});
}

/* ---------- sitemap（網站網址由 Netlify 的 URL 環境變數或 SITE_URL 提供） ---------- */
const base=(process.env.SITE_URL||process.env.URL||'').replace(/\/$/,'');
const all=[...new Set([...urls,...fs.readdirSync(path.join(OUT,'mods')).map(d=>`/mods/${d}/`)])];
if(base){
  fs.writeFileSync(path.join(OUT,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map(u=>`<url><loc>${base}${u}</loc>${lastmod[u]?`<lastmod>${lastmod[u]}</lastmod>`:''}</url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(OUT,'robots.txt'),`User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${base}/sitemap.xml\n`);
}
console.log(`相簿 ${albums.length}、文章 ${arts.length}、最新消息 ${news.length}${base?'、sitemap 已產生':'（沒有網址，略過 sitemap）'}`);
