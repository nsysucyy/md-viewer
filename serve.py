#!/usr/bin/env python3
"""md.on4g.org：Markdown 瀏覽器。看不用登入；存檔／編輯要 SSO，每個人只碰得到自己的文件。

環境變數：MD_BIND、MD_PORT、MD_DB、MD_ORIGIN（寫入時比對 Origin）、SSO_ME_URL
"""
import hashlib, json, os, re, secrets, sqlite3, threading, time, urllib.request
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

E = os.environ.get
ORIGIN = E("MD_ORIGIN", "https://md.on4g.org")
SSO_ME = E("SSO_ME_URL", "http://192.168.8.1:8088/api/internal/sso-me")
DB = E("MD_DB", "/var/lib/on4g-md/md.sqlite")
PUBLIC = Path(__file__).resolve().parent / "public"
MAX_TEXT, MAX_BODY, MAX_DOCS = 2_000_000, 13_000_000, 500  # JSON 跳脫後最多約 6 倍
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".txt": "text/plain", ".woff2": "font/woff2"}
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


def db():
    c = sqlite3.connect(DB, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def init():
    with db() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("""CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
                     text TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL)""")
        c.execute("CREATE INDEX IF NOT EXISTS docs_owner ON docs(owner, updated)")
    c.close()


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


class Err(Exception):
    def __init__(self, code, msg):
        self.code, self.msg = code, msg


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version, sys_version = "on4g-md", ""
    timeout = 30

    def log_message(self, *a):
        pass  # 不記錄誰看了什麼

    def reply(self, code, body, ctype, cache="no-store"):
        self.send_response(code)
        for k, v in (("Content-Type", ctype if ctype.startswith("font/") else ctype + "; charset=utf-8"), ("Content-Length", str(len(body))), ("Cache-Control", cache),
                     ("Content-Security-Policy", CSP), ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")):
            self.send_header(k, v)
        if code >= 400:
            self.close_connection = True  # 可能還有沒讀完的 body
            self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def js(self, obj, code=200):
        self.reply(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json")

    def body(self):
        # 其他 *.on4g.org 也算同站，cookie 會跟著送，所以一定要比對 Origin
        if self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
            raise Err(403, "來源不允許")
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Err(411, "缺少長度")
        if not 0 <= n <= MAX_BODY:
            raise Err(413, "檔案太大，上限 2 MB")
        try:
            j = json.loads(self.rfile.read(n) or b"{}")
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
                b = STATIC.get(path)
                if b is None:
                    return self.reply(404, "找不到這一頁".encode(), "text/plain")
                versioned = "?v=" in self.path or path.endswith(".woff2")
                return self.reply(200, b, TYPES.get(Path(path).suffix, "text/html" if path == "/" else "application/octet-stream"),
                                  "public, max-age=31536000, immutable" if versioned else "no-cache")
            self.api(path)
        except Err as e:
            self.js({"error": e.msg}, e.code)
        except OSError as e:
            if isinstance(e, (ConnectionError, TimeoutError)) and not isinstance(e, ConnectionRefusedError):
                self.close_connection = True
                return
            print("SSO 連線失敗:", e, flush=True)
            self.js({"error": "登入服務暫時連不上"}, 503)

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = handle_all

    def api(self, path):
        try:
            c = SimpleCookie(self.headers.get("Cookie", "")).get("on4g_sso")
        except CookieError:
            c = None
        try:
            user = whoami(c.value if c else "")
        except OSError as e:
            print("SSO 連線失敗:", e, flush=True)
            raise Err(503, "登入服務暫時連不上")
        if path == "/api/me" and self.command == "GET":
            return self.js({"user": user})
        if not user:
            raise Err(401, "請先登入")
        m = re.fullmatch(r"/api/docs(?:/([\w-]{16}))?", path)
        if not m:
            raise Err(404, "找不到")
        did, cmd = m[1], self.command
        j = self.body() if cmd in ("POST", "PUT", "DELETE") else None
        c = db()
        try:
            with c:
                self.docs(c, user, did, cmd, j)
        finally:
            c.close()

    def docs(self, c, user, did, cmd, j):
        now = int(time.time())
        if not did:
            if cmd == "GET":
                return self.js([dict(r) for r in c.execute("SELECT id,name,rev,updated FROM docs WHERE owner=? ORDER BY updated DESC", (user,))])
            if cmd != "POST":
                raise Err(405, "不支援")
            name, text = self.doc(j)
            did = secrets.token_urlsafe(12)
            n = c.execute("INSERT INTO docs SELECT ?,?,?,?,1,? WHERE (SELECT COUNT(*) FROM docs WHERE owner=?)<?",
                          (did, user, name, text, now, user, MAX_DOCS)).rowcount
            if not n:
                raise Err(409, f"最多存 {MAX_DOCS} 份，請先刪掉一些")
            c.commit()
            return self.js({"id": did, "name": name, "rev": 1, "updated": now}, 201)
        row = c.execute("SELECT id,name,text,rev,updated FROM docs WHERE id=? AND owner=?", (did, user)).fetchone()
        if not row:
            raise Err(404, "這份文件不存在或已刪除")
        if cmd == "GET":
            return self.js(dict(row))
        if cmd == "DELETE":
            c.execute("DELETE FROM docs WHERE id=? AND owner=?", (did, user))
            c.commit()
            return self.js({"ok": True})
        if cmd != "PUT":
            raise Err(405, "不支援")
        name, text = self.doc(j)
        rev = j.get("rev")
        if type(rev) is not int or not c.execute("UPDATE docs SET name=?,text=?,rev=rev+1,updated=? WHERE id=? AND owner=? AND rev=?",
                                                  (name, text, now, did, user, rev)).rowcount:
            return self.js({"error": "這份文件在別的地方改過了", "conflict": True, "rev": row["rev"]}, 409)
        c.commit()
        self.js({"id": did, "name": name, "rev": rev + 1, "updated": now})


if __name__ == "__main__":
    init()
    a = (E("MD_BIND", "192.168.8.200"), int(E("MD_PORT", "8007")))
    print("listening on %s:%d" % a, flush=True)
    ThreadingHTTPServer(a, H).serve_forever()
