import fs from 'fs';
import {fileURLToPath} from 'url';
export const OUT=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
export const SITE='貨車研改社';
export const LINE='https://line.me/ti/p/Mrn4VCwGTv', TEL='0979-670-565', TELH='tel:0979670565';
export const GBIZ='https://share.google/H90J907j0AczC51SN', MAIL='leoliao.info@gmail.com';
export const ADDR='彰化縣彰化市磚磘里線東路一段478號';
export const nav=[['/','首頁'],['/about/','關於我們'],['/k2500-parts/','改裝品介紹'],['/album/','相簿'],['/articles/','文章'],['/news/','最新消息'],['/contact/','聯絡我們']];
export function ph(label,file,alt,ratio=''){return `<figure class="ph ${ratio}">
  <!-- 照片位置：放入後把 .ph-box 換成 <img src="${file}" alt="${alt}" loading="lazy" width="1600" height="900"> -->
  <div class="ph-box" role="img" aria-label="照片預留位置：${label}"><span class="t">待放實拍照</span><b>${label}</b><code>${file}</code></div>
  <figcaption><span>alt 建議：</span>${alt}</figcaption></figure>`;}
export function page({path,title,desc,body,cur}){
  const links=nav.map(([h,t])=>`<li><a href="${h}"${cur===h?' aria-current="page"':''}>${t}</a></li>`).join('');
  const html=`<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#181a1b">
<link rel="stylesheet" href="/css/style.css">
<!-- JSON-LD：規格書範本需要正式網域與站名，網域確定後再補（見 README） -->
</head>
<body>
<a class="skip" href="#main">跳到主要內容</a>
<header class="site"><div class="wrap bar">
  <a class="brand" href="/">${SITE}<small>適用 <b>卡旺 K2500</b> 改裝・彰化</small></a>
  <button class="burger" aria-expanded="false" aria-controls="mainnav">選單</button>
  <nav class="main" id="mainnav" aria-label="主選單"><ul>${links}</ul></nav>
</div></header>
<main id="main">
${body}
</main>
<footer class="site"><div class="wrap"><div class="cols">
  <div><b>${SITE}</b><p>站長：廖冠銘（Leo）</p><p>${ADDR}</p></div>
  <div><b>聯絡</b><p>電話：<a href="${TELH}">${TEL}</a></p><p>LINE ID：samleo14（<a href="${LINE}" target="_blank" rel="noopener">加好友</a>）</p><p>Email：<a href="mailto:${MAIL}">${MAIL}</a></p></div>
  <div><b>快速連結</b><p><a href="/about/">關於我們</a></p><p><a href="/k2500-parts/">改裝品介紹</a></p><p><a href="/album/">相簿</a></p><p><a href="/articles/">文章</a></p><p><a href="/news/">最新消息</a></p><p><a href="/contact/">聯絡我們</a></p></div>
</div>
<p class="disc">本網站為獨立經營之 KIA 卡旺 K2500 改裝職人資訊與工藝分享站，非 KIA 原廠或台灣總代理官方網站。文中提及之 KIA、卡旺、K2500 等車款名稱僅作為相容車型與改裝技術說明用途，相關商標權均歸原權利人所有。全站改裝案例與法規說明係依實務經驗與公開法令整理，實際施工方式、車體相容性及監理檢驗規定，仍須以實車檢查與主管機關最新公告為準；選購配備皆享保固，保固詳情請洽專員確認。</p>
</div></footer>
<div class="float"><a class="l" href="${LINE}" target="_blank" rel="noopener">LINE 傳車況</a><a href="${TELH}">撥打電話</a></div>
<script src="/js/nav.js"></script>
</body>
</html>
`;
  fs.mkdirSync(OUT+path,{recursive:true});fs.writeFileSync(OUT+path+'index.html',html);
}
