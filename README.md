# md.on4g.org：Markdown 瀏覽器

一進去就能貼 Markdown 原始碼看排版，也能開檔案、資料夾或拖放，都不用登入。按「編輯」走 on4g SSO，存在自己的「我的文件」。

- `serve.py`：只用 Python 標準函式庫。靜態頁＋`/api/me`、`/api/docs`，資料在 sqlite，每次查詢都限定 owner。
- `public/`：前端。函式庫放本機 `vendor/`：marked 18.4.0、DOMPurify 3.5.1、highlight.js 11.12.0。
- 靜態檔的 `?v=` 由伺服器依內容雜湊產生，改版不用手動加號碼。

## 不能放掉的規則

- 頁面與 SSO 同站，貼進來的 HTML 一律過 DOMPurify，CSP 不准 inline script。不要加 `unsafe-inline`。
- 寫入 API 必須比對 `Origin`，因為其他 `*.on4g.org` 的請求也會帶 SSO cookie。
- 沒登入的內容只放 `sessionStorage`，不要改成 `localStorage`（使用者會用公用電腦）。

## 測試

```bash
python3 test/test_serve.py
node test/ui.js
```

## 上線步驟

1. `./deploy.sh`（NUC :8007，`on4g-md.service`）。
2. Cloudflare 加 CNAME `md` → `on4g.org`，橘雲。
3. 路由器：`md.on4g.org.config` 放到 `/tmp`，跑 `/root/zoraxy_safe_restart.sh /tmp/md.on4g.org.config`。
4. 確認 `https://md.on4g.org`、SSO 來回、存檔，再加進官網 `/index` 目錄與更新日誌、status 監測、`docs/services.md`。

要備份的資料：NUC `/var/lib/on4g-md/`。
