# Markdown 瀏覽器

把 Markdown 貼上去，馬上排好版。登入後可以直接在排版上改，不用看原始碼。

**[md.onlte.com](https://md.onlte.com)**：看排版不用登入，手機和電腦都能用。

<p>
  <img src="docs/img/paste.webp" width="49%" alt="首頁：一張綠色稿紙，貼上 Markdown 原始碼">
  <img src="docs/img/read.webp" width="49%" alt="排好版的文件">
</p>

## 特色

**不用登入**
- 貼上、開檔案、開整個資料夾，或直接拖進來。文件之間的連結和圖片都能用。
- 表格、程式碼上色、LaTeX 公式。
- 下載 `.md`、存成 PDF。
- 內容只留在這個分頁，不會上傳，關掉就清掉。

**登入後**
- 直接在排版上編輯。沒動過的段落，原始碼會原封不動。
- 每次儲存都是一個版本，可以看差別、隨時還原。
- 兩台裝置同時改，不同段會自動合併，同一段才問你。
- 分享連結，也可以開放別人提出修改，你同意才會合併。
- 開分支改，再合併回去；資料夾、搜尋、貼上圖片。

## 自己跑一份

需要 Python 3 和 `git`，不用安裝套件：

```bash
mkdir -p data
MD_BIND=127.0.0.1 MD_PORT=8007 MD_DB=data/md.sqlite MD_ORIGIN=http://127.0.0.1:8007 python3 serve.py
```

打開 <http://127.0.0.1:8007>，不用登入的功能都能用。

| 變數 | 說明 |
|---|---|
| `MD_BIND`、`MD_PORT` | 要聽的位址和 port |
| `MD_DB` | sqlite 檔案放哪。版本紀錄的 git 資料夾會放在它旁邊，**兩個要一起備份** |
| `MD_ORIGIN` | 對外網址；寫入時會比對 |
| `MD_NOTIFY_OWNER` | 有人對這個帳號的文件提修改時，寫一封通知（選填） |
| `SSO_ME_URL` | 問「這個人是誰」的網址 |

登入不是內建的。伺服器會拿訪客的 `on4g_sso` cookie 去問 `SSO_ME_URL`，對方要回這種 JSON：

```json
{ "authenticated": true, "username": "amy", "name": "Amy" }
```

要接自己的登入服務，做一個這樣的網址就行；前端的登入連結寫死在程式裡，搜尋 `sso.onlte.com` 換掉。`username` 是認人的依據，**刪掉的帳號名稱不要再給別人用**，不然會接到前一個人的資料。

`deploy.sh`、`*.service`、`*.timer` 和 `*.config` 是 md.onlte.com 自己用的，裡面的主機和位址要換成你的。

## 測試

```bash
python3 test/test_serve.py        # 伺服器、版本、合併、權限
node test/ui.js                   # 以下都用瀏覽器跑，需要 Playwright
node test/editor.js 任何一份.md     # 編輯後原始碼不能走樣
node test/cloud.js                # 儲存、草稿、版本
node test/asks.js                 # 提出修改
node test/branch.js               # 分支
node test/folders.js
node test/search.js
node test/export.js
node test/pics.js
```

## 想改東西

檔案分工、儲存方式和不能放掉的安全規則：[`docs/development.md`](docs/development.md)

## 授權

第三方函式庫都放在 `public/vendor/`，授權全文在 [`licenses/`](licenses/)：marked、KaTeX、turndown（MIT）、highlight.js（BSD-3-Clause）、DOMPurify（Apache-2.0 或 MPL-2.0）。

本專案自己的程式碼是 [MIT](LICENSE)。
