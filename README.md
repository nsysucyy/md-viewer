# md.onlte.com：Markdown 瀏覽器

一進去就能貼 Markdown 原始碼看排版，也能開檔案、資料夾或拖放，都不用登入。按「編輯」走 onlte SSO，直接在排版上改，存在自己的「我的文件」。

- `serve.py`：只用 Python 標準函式庫。靜態頁＋`/api/me`、`/api/docs`，資料在 sqlite，每次查詢都限定 owner。
- `public/app.js`：開檔、清單、登入存檔。`editor.js`：排版編輯器（contenteditable，不靠大型框架）。`math.js`：LaTeX 語法與 KaTeX。
- 函式庫放本機 `vendor/`：marked 18.4.0、DOMPurify 3.5.1、highlight.js 11.12.0、KaTeX 0.19.1（只留 woff2 字型）、turndown 7.2.5。
- `store.py`：文件儲存。sqlite 放目前內容、順序和索引；每個帳號一個 git bare repo（`repos/<帳號雜湊>.git`）放每一版內容。
  - 停筆 3 秒只存草稿（`docs.text`）；按「儲存」、按「完成」或停筆 10 分鐘才 commit 成一版。
  - 兩邊都改過用 `git merge-file` 三方合併，同一段都改才問人。
  - `versions` 表記著每一版的 blob，repo 隨時能重建；「永久刪除」就是拿掉那份文件的紀錄後整個重建，舊內容不會留在 git 裡。但 `deploy.sh` 換版前的備份（NUC `/root/on4g-md-backup`）裡還會有，直到輪替掉。
  - 修改建議（像 merge request，`asks` 表）：連結要另外開放才有，提的人要登入；每人每份同時一個，再送就是更新。作者按合併才會動到文件，用三方合併，合併前後各記一版。沒採用的內容會留著，可以回頭看、之後改成合併（`closed` → `merged`）；合併的看版本紀錄；撤回的只留一筆狀態、清掉內容；永久刪除文件時全部清掉。文件作者的帳號名稱不會告訴對方。
  - 版本紀錄左邊是分支圖（`app.js` 的 `hlist`／`graph`）：綠色主線是每一版，別人的修改從當時那一版（`asks.seq`）岔出去，合併後接回 `asks.merged` 那一版。
  - 分支（`docs.up*` 欄位）：分支就是「我的文件」裡的一份，記著原文是誰、上次對齊時的內容（`up_text`，三方合併的底）。拉最新＝原文合進分支；合併回去＝自己的直接合、別人的走 `asks`。合併後底改成「送出去的那份」，所以可以反覆拉、反覆合。
    - 從分享連結開的分支只認當初那個連結（`up_token`）：收回或過期就拉不到、也送不回去，重開新連結不會自動接上。分支本身留著。
    - 送給別人時不能拿著自己的鎖去等對方的鎖（兩人互送會卡死，`test_branch` 有測）。
  - 圖片：內文寫 `/img/<24 碼>.<副檔名>`，剛好也是備份 repo 裡的路徑。`blobs` 是內容，`pics` 是誰看得到（`saved`＝已在這個人的 repo）。自己的走 `/img/…`（要登入），分享頁走 `/s/<token>/img/…`（只給最後儲存的版本裡有的圖，收回就 404）。提修改、開分支、拉更新時用 `lend()` 讓對方也看得到。瀏覽器先縮小再傳（canvas 重畫，拍攝地點會不見），伺服器看內容判斷格式、不收 SVG。沒用到的圖過一天清掉，永久刪除文件時一起刪。
  - 資料夾（`docs.folder`＋`folders` 表）：名稱裡的斜線只是名字的一部分。換資料夾不改 `rev`、不算新版本，但 git 裡的檔案會跟著搬（`versions.moved=1`，版本紀錄和分享都跳過這種），所以備份 repo 也照資料夾分。刪資料夾只會把文件移出來。
  - `notify.py`＋`on4g-md-notify.timer`：有人對 `MD_NOTIFY_OWNER` 的文件提修改時，5 分鐘內寄一封信（合併多個；同一個建議一小時內再改不重寄）。網站只把文字寫進 `outbox/`，密碼和收件人在 root 那邊讀 `/etc/on4g-health.env`。
  - `backup.py`＋`on4g-md-backup.timer`：每天 04:43 把一個帳號的 repo 推到私人 GitHub repo（帳號和 repo 名寫在 NUC `/etc/on4g-md-backup.env`，金鑰 `/etc/on4g-md-backup.key` 是只能寫那個 repo 的 deploy key）。repo 變公開就不推；歷史對不上時，只有永久刪除後（`rebuilt` 標記）才會蓋掉遠端。還原：clone 下來就是一份份 .md。
  - 分享連結 `/s/<token>` 預設沒有；只給最後一版，不給草稿、歷史、帳號名稱；刪除文件就失效，救回來也不會自動恢復。
- **編輯器原則**：每個最上層區塊記著自己的原始碼，畫面沒變就原樣寫回，只有改過的區塊才用 turndown 重轉。含 HTML 標籤的區塊鎖住，只能在原始碼模式改。
- 靜態檔的 `?v=` 由伺服器依內容雜湊產生，改版不用手動加號碼。

## 不能放掉的規則

- 頁面與 SSO 同站，貼進來的 HTML 一律過 DOMPurify，CSP 不准 inline script。不要加 `unsafe-inline`。
- 寫入 API 必須比對 `Origin`，因為其他 `*.onlte.com` 的請求也會帶 SSO cookie。
- KaTeX 一定要用 `katex.render`（DOM 寫入），不要用 `renderToString`，否則 inline style 會被 CSP 擋掉。
- 沒登入的內容只放 `sessionStorage`，不要改成 `localStorage`（使用者會用公用電腦）。

## 測試

```bash
python3 test/test_serve.py
node test/ui.js
node test/editor.js 任何真實的.md
node test/cloud.js
node test/asks.js
node test/branch.js
node test/folders.js
node test/search.js
node test/export.js
node test/pics.js
```

## 上線步驟

1. `./deploy.sh`（NUC :8007，`on4g-md.service`）。
2. Cloudflare 加 CNAME `md` → `onlte.com`，橘雲。
3. 路由器：`md.onlte.com.config` 放到 `/tmp`，跑 `/root/zoraxy_safe_restart.sh /tmp/md.onlte.com.config`。
4. 確認 `https://md.onlte.com`、SSO 來回、存檔，再加進官網 `/index` 目錄與更新日誌、status 監測、`docs/services.md`。

要備份的資料：NUC `/var/lib/on4g-md/`。
