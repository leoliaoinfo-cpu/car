# 貨車研改社網站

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
