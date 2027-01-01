#!/usr/bin/env python3
"""md.onlte.com：Markdown 瀏覽器。看不用登入；存檔／編輯要 SSO，每個人只碰得到自己的文件。

環境變數：MD_BIND、MD_PORT、MD_DB、MD_ORIGIN（寫入時比對 Origin）、MD_NOTIFY_OWNER（有人提修改時要寄信通知的帳號）、SSO_ME_URL
"""
import hashlib, json, os, re, threading, time, urllib.error, urllib.request
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from store import MAX_PIC, PIC, Err, Store

E = os.environ.get
ORIGIN = E("MD_ORIGIN", "https://md.onlte.com")
SSO_ME = E("SSO_ME_URL", "http://192.168.8.1:8088/api/internal/sso-me")
DB = E("MD_DB", "/var/lib/on4g-md/md.sqlite")
PUBLIC = Path(__file__).resolve().parent / "public"
MAX_TEXT, MAX_BODY = 2_000_000, 26_000_000  # JSON 跳脫後最多約 6 倍；合併時一次送兩份
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".txt": "text/plain", ".woff2": "font/woff2"}
IMG = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; "
       "font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data: blob:; connect-src 'self'; "
       "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


def load_static():
    raw = {"/" + p.relative_to(PUBLIC).as_posix(): p.read_bytes() for p in PUBLIC.rglob("*") if p.is_file()}
    ver = hashlib.sha256(b"".join(raw[k] for k in sorted(raw))).hexdigest()[:10]
    raw["/index.html"] = raw["/index.html"].replace(b"{v}", ver.encode())  # 每次改版自動破快取
    raw["/"] = raw["/index.html"]
    return raw


STATIC = load_static()


store = Store(DB, E("MD_NOTIFY_OWNER"))


_cache, _lock = {}, threading.Lock()


def whoami(token):
    """問 SSO 這個 cookie 是誰，快取 30 秒。SSO 連不上丟 OSError（不要當成沒登入）。"""
    if not token or not re.fullmatch(r"[\x21-\x3a\x3c-\x7e]{1,4096}", token):
        return None
    key = hashlib.sha256(token.encode()).digest()
    with _lock:
        hit = _cache.get(key)
        if hit and time.monotonic() - hit[1] < 30:
            return hit[0]
    req = urllib.request.Request(SSO_ME, headers={"Cookie": "on4g_sso=" + token})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            j = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code not in (401, 403):
            raise
        j = {}
    except ValueError as e:
        raise OSError("SSO 回應格式不對") from e
    user = j.get("username") if j.get("authenticated") else None
    with _lock:
        if len(_cache) > 500:
            _cache.clear()
        _cache[key] = (user, time.monotonic())
    return user


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version, sys_version = "on4g-md", ""
    timeout = 30

    def log_message(self, *a):
        pass  # 不記錄誰看了什麼

    def reply(self, code, body, ctype, cache="no-store", hide=False):
        pic = ctype in IMG.values()
        self.send_response(code)
        for k, v in (("Content-Type", ctype if pic or ctype.startswith("font/") else ctype + "; charset=utf-8"), ("Content-Length", str(len(body))), ("Cache-Control", cache),
                     ("Content-Security-Policy", "default-src 'none'; sandbox" if pic else CSP), ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")):
            self.send_header(k, v)
        if pic:
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if hide:
            self.send_header("X-Robots-Tag", "noindex, nofollow")
        if code >= 400:
            self.close_connection = True  # 可能還有沒讀完的 body
            self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def js(self, obj, code=200):
        self.reply(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json")

    def raw(self, kind, limit, big):
        # 其他 *.onlte.com 也算同站，cookie 會跟著送，所以一定要比對 Origin
        if self.headers.get("Origin") != ORIGIN or not self.headers.get_content_type().startswith(kind):
            raise Err(403, "來源不允許")
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Err(411, "缺少長度")
        if not 0 <= n <= limit:
            raise Err(413, big)
        b = self.rfile.read(n)
        if len(b) != n:
            raise Err(400, "沒有傳完，請再試一次")
        return b

    def body(self):
        try:
            j = json.loads(self.raw("application/json", MAX_BODY, "檔案太大，上限 2 MB") or b"{}")
            assert isinstance(j, dict)
        except (ValueError, AssertionError):
            raise Err(400, "格式不對")
        return j

    def doc(self, j):
        name, text = j.get("name"), j.get("text")
        if not isinstance(name, str) or not isinstance(text, str):
            raise Err(400, "格式不對")
        name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip()[:200] or "未命名.md"
        try:
            size = len(text.encode()); name.encode()
        except UnicodeEncodeError:
            raise Err(400, "內容有無法儲存的字元")
        if size > MAX_TEXT:
            raise Err(413, "檔案太大，上限 2 MB")
        return name, text

    def handle_all(self):
        path = self.path.split("?")[0]
        try:
            if not path.startswith("/api/"):
                if self.command not in ("GET", "HEAD"):
                    raise Err(405, "不支援")
                if path == "/healthz":
                    return self.reply(200, b"ok", "text/plain")
                if re.fullmatch(r"/s/[\w-]{24}", path):  # 分享頁：同一個前端，內容由 /api/share 拿
                    return self.reply(200, STATIC["/index.html"], "text/html", "no-cache", hide=True)
                m = re.fullmatch(r"(?:/s/([\w-]{24}))?" + PIC.pattern, path)
                if m:
                    return self.image(*m.groups())
                b = STATIC.get(path)
                if b is None:
                    return self.reply(404, "找不到這一頁".encode(), "text/plain")
                versioned = "?v=" in self.path or path.endswith(".woff2")
                return self.reply(200, b, TYPES.get(Path(path).suffix, "text/html" if path == "/" else "application/octet-stream"),
                                  "public, max-age=31536000, immutable" if versioned else "no-cache")
            self.api(path)
        except Err as e:
            self.js({"error": e.msg} | e.extra, e.code)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as e:
            print("錯誤:", type(e).__name__, e, flush=True)
            self.js({"error": "伺服器出了點問題，內容還在這個分頁，請再試一次"}, 500)

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = handle_all

    def image(self, token, pid, ext):
        """自己的圖要登入；分享頁的圖要連結還有效。看不到和不存在回一樣的答案。"""
        r = None
        if token:
            try:
                r = store.shared_pic(token, pid, ext)
            except Err:
                pass
        if not r:  # 在分享頁上改、剛貼上去的圖還是自己的
            user = self.user()
            r = user and store.pic(user, pid, ext)
        if not r:
            return self.reply(404, "找不到這張圖片".encode(), "text/plain")
        self.reply(200, r["data"], IMG[ext], "private, max-age=86400", hide=True)

    def user(self):
        try:
            c = SimpleCookie(self.headers.get("Cookie", "")).get("on4g_sso")
        except CookieError:
            c = None
        try:
            return whoami(c.value if c else "")
        except OSError as e:
            print("SSO 連線失敗:", e, flush=True)
            raise Err(503, "登入服務暫時連不上")

    def api(self, path):
        m = re.fullmatch(r"/api/share/([\w-]{24})", path)
        if m and self.command == "GET":
            return self.js(store.shared(m[1]))
        user = self.user()
        if path == "/api/me" and self.command == "GET":
            return self.js({"user": user})
        if not user:
            raise Err(401, "請先登入")
        cmd = self.command
        if path == "/api/img" and cmd == "POST":
            return self.js({"url": store.add_pic(user, self.raw("image/", MAX_PIC, "圖片太大，上限 5 MB"))}, 201)
        j = self.body() if cmd in ("POST", "PUT", "DELETE") else None
        if path == "/api/order" and cmd == "PUT":
            ids = j.get("ids")
            if not isinstance(ids, list) or len(ids) > 2000 or not all(isinstance(i, str) for i in ids):
                raise Err(400, "格式不對")
            store.order(user, ids)
            return self.js({"ok": True})
        if path == "/api/search" and cmd == "POST":  # 用 POST：搜尋字不要留在網址和連線紀錄裡
            return self.js(store.search(user, self.label(j, "q", 100)))
        if path == "/api/folders":
            match cmd:
                case "GET": pass
                case "POST": store.add_folder(user, self.folder(j, "name", True), False)
                case "PUT" if isinstance(j.get("order"), list) and len(j["order"]) <= 500 and all(isinstance(i, str) for i in j["order"]): store.order_folders(user, j["order"])
                case "PUT": store.rename_folder(user, self.folder(j, "name", True), self.folder(j, "to", True))
                case "DELETE": store.drop_folder(user, self.folder(j, "name", True))
                case _: raise Err(405, "不支援")
            return self.js(store.folders(user))
        m = re.fullmatch(r"/api/share/([\w-]{24})/ask", path)
        if m:
            if cmd == "PUT":
                store.ask(user, m[1], j.get("seq"), self.doc({"name": "x", "text": j.get("text")})[1], self.label(j, "note", 300))
            elif cmd == "DELETE":
                store.unask(user, m[1])
            elif cmd != "GET":
                raise Err(405, "不支援")
            return self.js(store.my_asks(user, m[1]))
        m = re.fullmatch(r"/api/share/([\w-]{24})/branch", path)
        if m and cmd == "POST":
            return self.js(store.branch(user, self.doc({"name": j.get("name"), "text": ""})[0], token=m[1]), 201)
        m = re.fullmatch(r"/api/(docs|trash)(?:/([\w-]{16})(?:/(versions|merge|share|asks|branches|pull|push|folder)(?:/(\d{1,12}))?)?)?", path)
        if not m:
            raise Err(404, "找不到")
        did, sub, seq = m[2], m[3], int(m[4] or 0)
        match (m[1], bool(did), sub, bool(seq), cmd):
            case ("docs", False, None, False, "GET"): self.js(store.list(user))
            case ("docs", False, None, False, "POST"): self.js(store.save(user, None, *self.doc(j), None, j.get("commit") is True, folder=self.folder(j)), 201)
            case ("docs", True, None, False, "GET"): self.js(store.info(store.get(user, did), True) | {"asks": store.count_asks(did), "up": store.up(user, did)})
            case ("docs", True, None, False, "PUT"): self.js(store.save(user, did, *self.doc(j), j.get("rev"), j.get("commit") is True, self.label(j)) | {"up": store.up(user, did)})
            case ("docs", True, None, False, "DELETE"): store.trash(user, did); self.js({"ok": True})
            case ("docs", True, "versions", False, "GET"): self.js(store.versions(user, did))
            case ("docs", True, "versions", True, "GET"): self.js(store.version_text(user, did, seq))
            case ("docs", True, "versions", True, "PUT"): store.rename_version(user, did, seq, self.label(j)); self.js({"ok": True})
            case ("docs", True, "merge", False, "POST"):
                base, mine = self.doc({"name": "x", "text": j.get("base")})[1], self.doc({"name": "x", "text": j.get("text")})[1]
                if j.get("prefer") not in (None, "mine", "theirs", "both"):
                    raise Err(400, "格式不對")
                self.js(store.merge(user, did, base, mine, j.get("prefer")))
            case ("docs", True, "share", False, "GET"): self.js(store.share(user, did))
            case ("docs", True, "share", False, "PUT"):
                if type(j.get("on")) is not bool or j.get("days", "keep") not in ("keep", None, 7, 30) or type(j.get("edit")) not in (bool, type(None)):
                    raise Err(400, "格式不對")
                self.js(store.share(user, did, j["on"], j.get("days", "keep"), j.get("edit")))
            case ("docs", True, "asks", False, "GET"): self.js(store.asks(user, did))
            case ("docs", True, "asks", True, "GET"): self.js(store.view_ask(user, did, seq))
            case ("docs", True, "asks", True, "DELETE"): store.close_ask(user, did, seq, self.label(j, "reply", 300)); self.js({"ok": True})
            case ("docs", True, "asks", True, "POST"):
                if j.get("prefer") not in (None, "mine", "theirs", "both"):
                    raise Err(400, "格式不對")
                self.js(store.merge_ask(user, did, seq, j.get("at"), j.get("prefer"), self.label(j, "reply", 300)))
            case ("docs", True, "folder", False, "PUT"): store.move(user, did, self.folder(j)); self.js({"ok": True})
            case ("docs", True, "branches", False, "GET"): self.js(store.branches(user, did))
            case ("docs", True, "branches", False, "POST"): self.js(store.branch(user, self.doc({"name": j.get("name"), "text": ""})[0], did), 201)
            case ("docs", True, "pull", False, "GET"): self.js(store.pull(user, did, look=True))
            case ("docs", True, "push", False, "GET"): self.js(store.push(user, did, look=True))
            case ("docs", True, "push", False, "DELETE"): store.unpush(user, did); self.js({"ok": True})
            case ("docs", True, "pull" | "push", False, "POST"):
                if j.get("prefer") not in (None, "mine", "theirs", "both"):
                    raise Err(400, "格式不對")
                self.js(store.pull(user, did, j.get("rev"), j.get("prefer")) if sub == "pull" else store.push(user, did, j.get("rev"), j.get("prefer"), self.label(j, "note", 300)))
            case ("trash", False, None, False, "GET"): self.js(store.list(user, True))
            case ("trash", True, None, False, "POST"): self.js(store.restore(user, did))
            case ("trash", True, None, False, "DELETE"): store.purge(user, did); self.js({"ok": True})
            case _: raise Err(405, "不支援")

    def folder(self, j, key="folder", need=False):
        """資料夾名稱；斜線＝裡面再一層，只是名字的一部分。"""
        s = "/".join(p for p in (x.strip() for x in self.label(j, key, 100).split("/")) if p)
        if need and not s:
            raise Err(400, "先取個資料夾名稱")
        return s

    @staticmethod
    def label(j, key="label", limit=60):
        s = j.get(key, "")
        if not isinstance(s, str):
            raise Err(400, "格式不對")
        try:
            s.encode()
        except UnicodeEncodeError:
            raise Err(400, "名稱有無法儲存的字元")
        return re.sub(r"[\x00-\x1f\x7f]", " ", s).strip()[:limit]


def background():
    n = 0
    while True:
        time.sleep(60)
        try:
            store.sweep()
            n += 1
            if n % 1440 == 0:
                store.tidy()
        except Exception as e:
            print("背景工作失敗:", e, flush=True)


if __name__ == "__main__":
    store.init()
    threading.Thread(target=background, daemon=True).start()
    a = (E("MD_BIND", "192.168.8.200"), int(E("MD_PORT", "8007")))
    print("listening on %s:%d" % a, flush=True)
    ThreadingHTTPServer(a, H).serve_forever()
