"""python3 md/test/test_serve.py：用假的 SSO 測 API 權限、Origin、版本衝突、限制。"""
import http.client, json, os, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class SSO(BaseHTTPRequestHandler):
    def do_GET(self):
        t = self.headers.get("Cookie", "").removeprefix("on4g_sso=")
        b = json.dumps({"authenticated": t in ("amy", "bob"), "username": t, "role": "user"}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a): pass


def up(h):
    s = ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start(); return s


sso = up(SSO)
tmp = tempfile.TemporaryDirectory()
os.environ |= {"SSO_ME_URL": f"http://127.0.0.1:{sso.server_port}/", "MD_DB": tmp.name + "/t.sqlite", "MD_ORIGIN": "https://md.test"}
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import serve
serve.init(); web = up(serve.H)


def call(m, p, user=None, data=None, origin="https://md.test", ctype="application/json"):
    c = http.client.HTTPConnection("127.0.0.1", web.server_port, timeout=10)
    h = {"Cookie": "on4g_sso=" + user} if user else {}
    if data is not None: h |= {"Origin": origin, "Content-Type": ctype}
    c.request(m, p, json.dumps(data) if data is not None else None, h); r = c.getresponse(); b = r.read(); c.close()
    return r.status, (json.loads(b) if "json" in r.headers["Content-Type"] else b), r.headers


class T(unittest.TestCase):
    D = {"name": "a.md", "text": "# 你好"}

    def test_anonymous(self):
        self.assertEqual(call("GET", "/")[0], 200)
        self.assertEqual(call("GET", "/api/me")[1], {"user": None})
        self.assertEqual(call("GET", "/api/docs")[0], 401)
        self.assertEqual(call("POST", "/api/docs", None, self.D)[0], 401)
        self.assertEqual(call("POST", "/api/docs", "evil", self.D)[0], 401)

    def test_owner_and_conflict(self):
        s, d, _ = call("POST", "/api/docs", "amy", self.D); self.assertEqual(s, 201); p = "/api/docs/" + d["id"]
        self.assertEqual(call("GET", p, "amy")[1]["text"], "# 你好")
        self.assertEqual([call("GET", p, "bob")[0], call("PUT", p, "bob", self.D | {"rev": 1})[0], call("DELETE", p, "bob", {})[0]], [404] * 3)
        self.assertNotIn(d["id"], [x["id"] for x in call("GET", "/api/docs", "bob")[1]])
        self.assertEqual(call("PUT", p, "amy", self.D | {"rev": 1})[1]["rev"], 2)
        s, j, _ = call("PUT", p, "amy", self.D | {"rev": 1}); self.assertEqual((s, j["conflict"], j["rev"]), (409, True, 2))
        self.assertEqual(call("DELETE", p, "amy", {})[0], 200); self.assertEqual(call("GET", p, "amy")[0], 404)

    def test_cross_origin(self):
        for kw in ({"origin": "https://fate.on4g.org"}, {"ctype": "text/plain"}):
            self.assertEqual(call("POST", "/api/docs", "amy", self.D, **kw)[0], 403)
        self.assertEqual(call("DELETE", "/api/docs/" + "a" * 16, "amy")[0], 403)

    def test_limits(self):
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": "x", "text": "a" * 2_000_001})[0], 413)
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": "x", "text": "\ud800"})[0], 400)
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": 1, "text": "a"})[0], 400)
        old, serve.MAX_DOCS = serve.MAX_DOCS, 1
        try:
            self.assertEqual(call("POST", "/api/docs", "bob", self.D)[0], 201); self.assertEqual(call("POST", "/api/docs", "bob", self.D)[0], 409)
        finally: serve.MAX_DOCS = old

    def test_static(self):
        self.assertEqual(call("GET", "/../serve.py")[0], 404)
        _, b, h = call("GET", "/"); self.assertNotIn(b"{v}", b); self.assertIn("script-src 'self';", h["Content-Security-Policy"])
        self.assertEqual(call("POST", "/", None, {})[0], 405)


unittest.main()
