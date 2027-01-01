"""python3 md/test/test_serve.py：用假的 SSO 測 API 權限、Origin、版本衝突、限制。"""
import http.client, json, os, re, sqlite3, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class SSO(BaseHTTPRequestHandler):
    def do_GET(self):
        t = self.headers.get("Cookie", "").removeprefix("on4g_sso=")
        b = json.dumps({"authenticated": t in ("amy", "bob", "carol", "dan", "eve", "fay", "fay2", "gus", "hal", "ivy", "joe", "kim", "lee", "mia", "ned", "oli", "pam", "quin", "rae", "sue"), "username": t, "role": "user"}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a): pass


def up(h):
    s = ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start(); return s


sso = up(SSO)
tmp = tempfile.TemporaryDirectory()
os.environ |= {"SSO_ME_URL": f"http://127.0.0.1:{sso.server_port}/", "MD_DB": tmp.name + "/t.sqlite", "MD_ORIGIN": "https://md.test"}
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import serve
st = serve.store; st.init(); web = up(serve.H)


def call(m, p, user=None, data=None, origin="https://md.test", ctype="application/json"):
    c = http.client.HTTPConnection("127.0.0.1", web.server_port, timeout=10)
    h = {"Cookie": "on4g_sso=" + user} if user else {}
    if data is not None: h |= {"Origin": origin, "Content-Type": ctype}
    c.request(m, p, data if isinstance(data, bytes) else json.dumps(data) if data is not None else None, h); r = c.getresponse(); b = r.read(); c.close()
    return r.status, (json.loads(b) if "json" in r.headers["Content-Type"] else b), r.headers


import store as store_mod
store_blob = lambda t: store_mod.blob_id(t.encode())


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
        for kw in ({"origin": "https://fate.onlte.com"}, {"ctype": "text/plain"}):
            self.assertEqual(call("POST", "/api/docs", "amy", self.D, **kw)[0], 403)
        self.assertEqual(call("DELETE", "/api/docs/" + "a" * 16, "amy")[0], 403)

    def test_limits(self):
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": "x", "text": "a" * 2_000_001})[0], 413)
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": "x", "text": "\ud800"})[0], 400)
        self.assertEqual(call("POST", "/api/docs", "amy", {"name": 1, "text": "a"})[0], 400)
        import store; old, store.MAX_DOCS = store.MAX_DOCS, 1
        try:
            self.assertEqual(call("POST", "/api/docs", "carol", self.D)[0], 201); self.assertEqual(call("POST", "/api/docs", "carol", self.D)[0], 409)
        finally: store.MAX_DOCS = old

    def new(self, user="amy", commit=True, **k):
        d = call("POST", "/api/docs", user, self.D | k | {"commit": commit})[1]; return d, "/api/docs/" + d["id"]

    def log(self, user):
        return subprocess.run(["git", "-C", str(st.repo(user)), "log", "--all", "-p", "--format=%s"], capture_output=True, text=True, check=True).stdout

    def test_versions(self):
        d, p = self.new(commit=False); self.assertFalse(d["saved"]); self.assertEqual(call("GET", p + "/versions", "amy")[1], [])
        d = call("PUT", p, "amy", {"name": "a.md", "text": "一\n\n二\n", "rev": 1, "commit": True})[1]; self.assertTrue(d["saved"])
        d = call("PUT", p, "amy", {"name": "b/\"c\".md", "text": "一\n\n三\n", "rev": 2, "commit": True, "label": "交出去"})[1]
        v = call("GET", p + "/versions", "amy")[1]; self.assertEqual([x["label"] for x in v], ["交出去", ""])
        x = call("GET", f"{p}/versions/{v[0]['seq']}", "amy")[1]; self.assertEqual((x["before"], x["text"]), ("一\n\n二\n", "一\n\n三\n"))
        self.assertEqual([call("GET", f"{p}/versions/{v[0]['seq']}", "bob")[0], call("GET", p + "/versions", "bob")[0], call("PUT", f"{p}/versions/{v[0]['seq']}", "bob", {"label": "x"})[0]], [404] * 3)
        self.assertEqual(call("PUT", f"{p}/versions/{v[1]['seq']}", "amy", {"label": "初稿"})[0], 200)
        o, q = self.new(); self.assertEqual(call("GET", f"{q}/versions/{v[0]['seq']}", "amy")[0], 404)  # 不能拿別份文件的版本號

    def test_idle_draft_becomes_version(self):
        d, p = self.new(); call("PUT", p, "amy", self.D | {"text": "草稿", "rev": 1})
        st.sweep(); self.assertEqual(len(call("GET", p + "/versions", "amy")[1]), 1)
        st.sweep(time.time() + 700); self.assertEqual(len(call("GET", p + "/versions", "amy")[1]), 2); self.assertTrue(call("GET", p, "amy")[1]["saved"])

    def test_merge(self):
        base = "一\n\n二\n\n三\n"; d, p = self.new(text=base)
        call("PUT", p, "amy", self.D | {"text": "一A\n\n二\n\n三\n", "rev": 1})
        m = call("POST", p + "/merge", "amy", {"base": base, "text": "一\n\n二\n\n三B\n"})[1]; self.assertEqual((m["conflicts"], m["text"], m["rev"]), (0, "一A\n\n二\n\n三B\n", 2))
        clash = {"base": base, "text": "一X\n\n二\n\n三B\n"}; m = call("POST", p + "/merge", "amy", clash)[1]; self.assertEqual((m["conflicts"], m["text"], m["parts"], m["theirs"]), (1, None, [{"mine": "一X\n", "theirs": "一A\n"}], "一A\n\n二\n\n三\n"))
        self.assertEqual([call("POST", p + "/merge", "amy", clash | {"prefer": k})[1]["text"].split("\n\n二")[0] for k in ("mine", "theirs", "both")], ["一X", "一A", "一X\n\n一A"])
        self.assertEqual(call("POST", p + "/merge", "bob", clash)[0], 404)

    def test_trash_and_purge(self):
        keep, _ = self.new("dan", name="留.md", text="留下來"); call("PUT", _, "dan", {"name": "留2.md", "text": "留下來二", "rev": 1, "commit": True})
        d, p = self.new("dan", text="機密內容"); t = p.replace("docs", "trash")
        self.assertEqual(call("DELETE", t, "dan", {})[0], 404)  # 要先丟到最近刪除
        self.assertEqual(call("DELETE", p, "dan", {})[0], 200); self.assertEqual(call("GET", p, "dan")[0], 404); self.assertEqual([x["id"] for x in call("GET", "/api/trash", "dan")[1]], [d["id"]])
        self.assertEqual([call("POST", t, "bob", {})[0], call("DELETE", t, "bob", {})[0]], [404, 404])
        self.assertEqual(call("POST", t, "dan", {})[0], 200); self.assertEqual(call("GET", p, "dan")[1]["text"], "機密內容")
        call("DELETE", p, "dan", {}); self.assertIn("機密內容", self.log("dan")); blob = store_blob("機密內容")
        self.assertEqual(call("DELETE", t, "dan", {})[0], 200); g = self.log("dan"); self.assertNotIn("機密", g); self.assertIn("留下來二", g)
        self.assertNotEqual(subprocess.run(["git", "-C", str(st.repo("dan")), "cat-file", "-e", blob], capture_output=True).returncode, 0)
        self.assertFalse(any("機密內容".encode() in f.read_bytes() for f in Path(tmp.name).glob("t.sqlite*")))
        v = call("GET", _ + "/versions", "dan")[1]; self.assertEqual(call("GET", f"{_}/versions/{v[1]['seq']}", "dan")[1]["text"], "留下來")
        self.assertEqual(call("PUT", _, "dan", {"name": "留2.md", "text": "再改", "rev": 2, "commit": True})[0], 200); subprocess.run(["git", "-C", str(st.repo("dan")), "fsck", "--strict"], check=True, capture_output=True)

    def test_merge_both_keeps_lists_tight(self):
        d, p = self.new(text="- 一\n"); call("PUT", p, "amy", self.D | {"text": "- 乙\n", "rev": 1})
        self.assertEqual(call("POST", p + "/merge", "amy", {"base": "- 一\n", "text": "- 甲", "prefer": "both"})[1]["text"].replace("\n\n", "\n").strip(), "- 甲\n- 乙")

    def test_order(self):
        ids = [self.new("eve", name=n)[0]["id"] for n in "abc"]; now = lambda: "".join(x["name"] for x in call("GET", "/api/docs", "eve")[1])
        self.assertEqual(now(), "cba"); self.assertEqual(call("PUT", "/api/order", "eve", {"ids": [ids[0], ids[2], ids[1]]})[0], 200); self.assertEqual(now(), "acb")
        call("PUT", "/api/docs/" + ids[1], "eve", {"name": "b", "text": "改", "rev": 1, "commit": True}); self.assertEqual(now(), "acb")  # 編輯不會跳到最上面
        self.new("eve", name="d"); self.assertEqual(now(), "dacb"); call("PUT", "/api/order", "eve", {"ids": [ids[1], ids[0], ids[2], "x"]}); self.assertEqual(now(), "dbac")
        self.assertEqual(call("PUT", "/api/order", "bob", {"ids": ids})[0], 200); self.assertEqual(now(), "dbac"); self.assertEqual(call("PUT", "/api/order", "eve", {"ids": "x"})[0], 400)
        call("DELETE", "/api/docs/" + ids[2], "eve", {}); call("POST", "/api/trash/" + ids[2], "eve", {}); self.assertEqual(now(), "cdba")

    def test_backup(self):
        import backup
        far, repo = tmp.name + "/far.git", st.repo("fay"); subprocess.run(["git", "init", "-q", "--bare", "-b", "main", far], check=True)
        log = lambda: subprocess.run(["git", "-C", far, "log", "-p", "main"], capture_output=True, text=True).stdout
        self.assertEqual(backup.backup(repo, far), "還沒有任何文件")
        d, p = self.new("fay", name="甲", text="備份我"); e, q = self.new("fay", name="乙", text="刪掉我")
        self.assertEqual(backup.backup(repo, far), "已推上最新版本"); self.assertEqual(backup.backup(repo, far), "已是最新"); self.assertIn("刪掉我", log())
        call("DELETE", q, "fay", {}); call("DELETE", q.replace("docs", "trash"), "fay", {}); backup.backup(repo, far); self.assertNotIn("刪掉我", log()); self.assertIn("備份我", log())
        self.assertFalse((repo / "rebuilt").exists()); self.new("fay", name="丙", text="再來"); self.assertEqual(backup.backup(repo, far), "已推上最新版本")
        good = log(); st.rebuild("fay"); (repo / "rebuilt").unlink(); st.git_commit("fay", "x", 5, [("x", b"x")])  # 不明原因歷史不同
        subprocess.run(["git", "-C", str(repo), "update-ref", "refs/heads/main", subprocess.run(["git", "-C", str(repo), "rev-parse", "main~2"], capture_output=True, text=True).stdout.strip()], check=True); st.git_commit("fay", "y", 6, [("y", b"y")])
        with self.assertRaisesRegex(RuntimeError, "對不上"): backup.backup(repo, far)
        self.assertEqual(log(), good)
        st.rebuild("fay"); 
        for r in call("GET", "/api/docs", "fay")[1]: call("DELETE", "/api/docs/" + r["id"], "fay", {}); call("DELETE", "/api/trash/" + r["id"], "fay", {})
        backup.backup(repo, far); self.assertNotIn("備份我", log()); self.assertIn("目前沒有文件", log())
        self.new("fay", text="重新開始"); (repo / "rebuilt").touch(); backup.backup(repo, far); self.assertIn("重新開始", log())

    def test_asks(self):
        d, p = self.new(text="一\n\n二\n\n三\n"); k = call("PUT", p + "/share", "amy", {"on": True, "days": 7})[1]; self.assertFalse(k["edit"]); s = "/api/share/" + k["token"]; u = s + "/ask"; seq = call("GET", s)[1]["seq"]
        send = lambda who, t, n="": call("PUT", u, who, {"seq": seq, "text": t, "note": n}); asks = lambda: call("GET", p + "/asks", "amy")[1]
        self.assertEqual(send("bob", "x")[0], 403); e = call("PUT", p + "/share", "amy", {"on": True, "edit": True})[1]; self.assertEqual((e["token"], e["until"], e["edit"]), (k["token"], k["until"], True))
        self.assertEqual([send(None, "x")[0], send("amy", "x")[0], send("bob", "一\n\n二\n\n三\n")[0], call("PUT", u, "bob", {"seq": 999999, "text": "x"})[0], call("PUT", u, "bob", {"seq": "1", "text": "x"})[0]], [401, 400, 400, 400, 400])
        o, _ = self.new("fay2", text="別人的"); other = call("GET", _ + "/versions", "fay2")[1][0]["seq"]; self.assertEqual(call("PUT", u, "bob", {"seq": other, "text": "x"})[0], 400)  # 不能拿別份文件當底
        self.assertTrue(call("GET", u, "amy")[1]["own"]); self.assertEqual(send("bob", "一\n\n二\n\n三B\n", "錯字")[0], 200); self.assertEqual(send("bob", "一\n\n二\n\n三BB\n", "錯字2")[0], 200); self.assertEqual(send("dan", "一D\n\n二\n\n三\n")[0], 200)
        self.assertEqual([(a["author"], a["note"]) for a in asks()], [("dan", ""), ("bob", "錯字2")]); self.assertEqual({x["id"]: x["asks"] for x in call("GET", "/api/docs", "amy")[1]}[d["id"]], 2); self.assertEqual(call("GET", s)[1]["text"], "一\n\n二\n\n三\n")
        a, b = asks(); q = lambda x: f"{p}/asks/{x['id']}"
        self.assertEqual([call(m, q(b), "bob", None if m == "GET" else {"at": b["at"]})[0] for m in ("GET", "POST", "DELETE")] + [call("GET", p + "/asks", "bob")[0]], [404] * 4)  # 提的人不能自己合併
        call("PUT", p, "amy", self.D | {"text": "一A\n\n二\n\n三\n", "rev": 1})
        v = call("GET", q(b), "amy")[1]; self.assertEqual((v["conflicts"], v["before"], v["text"]), (0, "一A\n\n二\n\n三\n", "一A\n\n二\n\n三BB\n"))
        self.assertEqual(call("POST", q(b), "amy", {"at": b["at"] - 9})[0], 409); self.assertEqual(call("POST", q(b), "amy", {"at": b["at"], "reply": "謝謝"})[1]["conflicts"], 0)
        self.assertEqual(call("GET", p, "amy")[1]["text"], "一A\n\n二\n\n三BB\n"); self.assertEqual([x["label"] for x in call("GET", p + "/versions", "amy")[1]][:2], ["合併 bob 的建議", ""])
        top = call("GET", p + "/versions", "amy")[1][0]["seq"]; self.assertEqual([(x["seq"], x["merged"]) for x in asks() if x["state"] == "merged"], [(seq, top)]); m = call("GET", u, "bob")[1]["asks"]; self.assertEqual((m[0]["state"], m[0]["reply"], "text" in m[0]), ("merged", "謝謝", False)); self.assertEqual(call("POST", q(b), "amy", {"at": b["at"]})[0], 404)
        self.assertEqual(call("GET", q(a), "amy")[1]["conflicts"], 1); r = call("POST", q(a), "amy", {"at": a["at"]})[1]; self.assertEqual(r["parts"], [{"mine": "一A\n", "theirs": "一D\n"}])
        self.assertEqual(call("POST", q(a), "amy", {"at": a["at"], "prefer": "theirs"})[1]["conflicts"], 0); self.assertEqual(call("GET", p, "amy")[1]["text"], "一D\n\n二\n\n三BB\n")
        send("gus", "全部亂改"); g = asks()[0]; self.assertEqual(call("DELETE", q(g), "amy", {"reply": "不用"})[0], 200); z = call("GET", u, "gus")[1]["asks"][0]; self.assertEqual((z["state"], z["text"]), ("closed", "全部亂改"))
        # 沒採用的留得住：看得到內容、不能再按一次不採用、之後可以改成合併
        g = [x for x in asks() if x["id"] == g["id"]][0]; self.assertEqual((g["state"], g["reply"]), ("closed", "不用")); self.assertEqual(call("GET", q(g), "amy")[1]["text"], "全部亂改"); self.assertEqual([call("GET", q(g), "gus")[0], call("DELETE", q(g), "amy", {"reply": ""})[0]], [404, 404])
        send("fay", "一D\n\n二F\n\n三BB\n"); h = asks()[0]; call("DELETE", q(h), "amy", {"reply": "先不要"}); h = [x for x in asks() if x["id"] == h["id"]][0]; self.assertEqual(call("POST", q(h), "amy", {"at": h["at"] - 5})[0], 409)
        self.assertEqual(call("POST", q(h), "amy", {"at": h["at"], "prefer": "theirs"})[1]["conflicts"], 0); self.assertIn("二F", call("GET", p, "amy")[1]["text"]); self.assertEqual(call("GET", u, "fay")[1]["asks"][0]["state"], "merged"); self.assertEqual(st.run("SELECT text FROM asks WHERE id=?", h["id"])[0]["text"], ""); self.assertEqual(call("GET", q(h), "amy")[0], 404)
        send("gus", "再來"); self.assertEqual(call("DELETE", u, "gus", {})[0], 200); self.assertEqual(call("DELETE", u, "gus", {})[0], 404); self.assertEqual(len(asks()), 4); self.assertEqual(st.run("SELECT text FROM asks WHERE state='withdrawn' AND doc=?", d["id"])[0]["text"], "")
        send("gus", "留著"); call("PUT", p + "/share", "amy", {"on": False}); self.assertEqual(send("bob", "x")[0], 404); self.assertEqual(asks()[0]["author"], "gus"); self.assertFalse(call("PUT", p + "/share", "amy", {"on": True})[1]["edit"])
        call("DELETE", p, "amy", {}); call("DELETE", p.replace("docs", "trash"), "amy", {}); self.assertEqual(st.run("SELECT * FROM asks WHERE doc=?", d["id"]), [])

    def test_folders(self):
        G = lambda q: call("GET", q, "oli")[1]; F = "/api/folders"; tree = lambda: sorted(subprocess.run(["git", "-C", str(st.repo("oli")), "-c", "core.quotepath=off", "ls-tree", "-r", "--name-only", "main"], capture_output=True, text=True, check=True).stdout.split("\n")[:-1])
        c, l, *_ = call("POST", F, "oli", {"name": " 大二 / 微積分 "}); self.assertEqual((c, l), (200, ["大二/微積分"])); self.assertEqual([call("POST", F, "oli", {"name": n})[0] for n in ("大二/微積分", "  ", "//", 3)], [409, 400, 400, 400]); self.assertEqual(call("GET", F)[0], 401)
        self.assertEqual(call("POST", F, "oli", {"name": "雜.md"})[1], ["大二/微積分", "雜.md"]); a, p = self.new("oli", name="筆記.md", text="甲\n"); b, q = self.new("oli", name="筆記.md", text="乙\n"); self.assertEqual(tree(), ["筆記 (2).md", "筆記.md"])
        mv = lambda p, f, who="oli": call("PUT", p + "/folder", who, {"folder": f})[0]; self.assertEqual([mv(p, "大二/微積分"), mv(q, "大二/微積分"), mv(p, "沒有這個"), mv(p, "", "amy")], [200, 200, 404, 404]); self.assertEqual(tree(), ["大二/微積分/筆記 (2).md", "大二/微積分/筆記.md"])
        self.assertEqual({x["folder"] for x in G("/api/docs")}, {"大二/微積分"}); self.assertEqual(len(G(p + "/versions")), 1); self.assertEqual(G(p)["rev"], 1)  # 換位置不是新版本，也不會害別台存檔衝突
        k = call("PUT", p + "/share", "oli", {"on": True})[1]["token"]; s = call("GET", f"/api/share/{k}")[1]; self.assertNotIn("微積分", json.dumps(s, ensure_ascii=False)); self.assertEqual(s["seq"], G(p + "/versions")[0]["seq"])
        n = call("POST", p + "/branches", "oli", {"name": "分支.md"})[1]; self.assertEqual(n["folder"], "大二/微積分"); self.assertEqual(G(p + "/branches")[0]["seq"], s["seq"])
        self.assertEqual(call("PUT", F, "oli", {"name": "大二/微積分", "to": "雜.MD"})[0], 409); self.assertEqual(call("PUT", F, "oli", {"name": "大二/微積分", "to": "微積分"})[1], ["微積分", "雜.md"]); self.assertEqual(tree(), ["微積分/分支.md", "微積分/筆記 (2).md", "微積分/筆記.md"]); self.assertEqual(call("PUT", F, "oli", {"order": ["雜.md", "x"]})[1], ["雜.md", "微積分"])
        mv(q, "雜.md"); self.assertIn("雜.md_/筆記.md", tree()); call("PUT", q, "oli", {"name": "改名.md", "text": "乙2\n", "rev": 1, "commit": True}); self.assertIn("雜.md_/改名.md", tree()); v = G(q + "/versions"); self.assertEqual(len(v), 2); self.assertEqual(G(f"{q}/versions/{v[0]['seq']}")["before"], "乙\n")
        d, w = self.new("oli", name="直接.md", folder="新的/一層"); self.assertEqual(d["folder"], "新的/一層"); self.assertIn("新的/一層", G(F)); self.assertIn("新的/一層/直接.md", tree())
        # 刪資料夾不刪文件；刪掉的文件救回來會放回原本的資料夾
        call("DELETE", w, "oli", {}); self.assertEqual(call("DELETE", F, "oli", {"name": "微積分"})[1], ["雜.md", "新的/一層"]); self.assertEqual({x["name"]: x["folder"] for x in G("/api/docs")}, {"筆記.md": "", "改名.md": "雜.md", "分支.md": ""}); self.assertEqual(tree(), ["分支.md", "筆記.md", "雜.md_/改名.md"])
        call("DELETE", w.replace("docs", "trash"), "oli", {}); before = tree(); self.assertEqual(before, ["分支.md", "筆記.md", "雜.md_/改名.md"]); self.assertEqual(st.version_text("oli", a["id"], G(p + "/versions")[0]["seq"])["text"], "甲\n")  # 重建過的 repo 也對
        call("DELETE", q, "oli", {}); call("DELETE", F, "oli", {"name": "雜.md"}); call("POST", q.replace("docs", "trash"), "oli", {}); self.assertEqual(G(q)["folder"], ""); mv(p, "新的/一層"); call("DELETE", p, "oli", {}); call("POST", p.replace("docs", "trash"), "oli", {}); self.assertIn("新的/一層/筆記.md", tree())
        self.assertEqual(st.free_path("oli", "x", "a.md", "../.git/x"), "未命名/git/x/a.md")

    PNG = b"\x89PNG\r\n\x1a\n"
    def up(self, user, tail=b"x"):
        s, j, _ = call("POST", "/api/img", user, self.PNG + tail, ctype="image/png"); self.assertEqual(s, 201, j); return j["url"]

    def test_images(self):
        G = lambda p, who=None: call("GET", p, who)[0]
        a = self.up("quin", b"A"); s, b, h = call("GET", a, "quin")
        self.assertEqual((s, b, h["Content-Type"], h["Cache-Control"], h["X-Content-Type-Options"]), (200, self.PNG + b"A", "image/png", "private, max-age=86400", "nosniff")); self.assertIn("sandbox", h["Content-Security-Policy"])
        self.assertEqual([G(a), G(a, "rae"), G(a.replace(".png", ".jpg"), "quin"), G("/img/" + "0" * 24 + ".png", "quin")], [404] * 4)
        P = lambda who, d, **k: call("POST", "/api/img", who, d, **{"ctype": "image/png"} | k)[0]
        self.assertEqual([P(None, self.PNG), P("quin", self.PNG, origin="https://fate.onlte.com"), P("quin", b"<svg onload=alert(1)>", ctype="image/svg+xml"), P("quin", b"<html>"), P("quin", self.PNG, ctype="text/plain")], [401, 403, 415, 415, 403])
        k = http.client.HTTPConnection("127.0.0.1", web.server_port, timeout=10); k.putrequest("POST", "/api/img")
        for x in (("Cookie", "on4g_sso=quin"), ("Origin", "https://md.test"), ("Content-Type", "image/png"), ("Content-Length", "5000001")): k.putheader(*x)
        k.endheaders(); self.assertEqual(k.getresponse().status, 413); k.close()
        # 分享：只有最後儲存的版本裡的圖看得到，草稿的不行，收回就不行
        d, p = self.new("quin", name="圖.md", text=f"![圖]({a})\n"); c = self.up("quin", b"C"); call("PUT", p, "quin", {"name": "圖.md", "text": f"![圖]({a})\n\n![新]({c})\n", "rev": 1})
        t = call("PUT", p + "/share", "quin", {"on": True, "days": None, "edit": True})[1]["token"]; self.assertEqual([G(f"/s/{t}{a}"), G(f"/s/{t}{c}"), G(f"/s/{t}{c}", "quin"), G(a)], [200, 404, 200, 404])
        # 備份 repo 裡有圖，只放一次
        files = lambda u: store_mod.git("-C", str(st.repo(u)), "ls-tree", "-r", "--name-only", "-z", "main").stdout.decode().split("\0")[:-1]
        self.assertEqual(files("quin"), [a[1:], "圖.md"])
        # 別人提修改帶圖來：作者看得到；開分支：對方留著自己的一份
        r = self.up("rae", b"R"); seq = call("GET", f"/api/share/{t}")[1]["seq"]; self.assertEqual(G(r, "quin"), 404)
        self.assertEqual(call("PUT", f"/api/share/{t}/ask", "rae", {"seq": seq, "text": f"![圖]({a})\n\n![我的]({r}) ![偷]({c})\n"})[0], 200); self.assertEqual([G(r, "quin"), G(c, "rae"), G(a, "rae")], [200, 404, 404])
        n = call("POST", f"/api/share/{t}/branch", "rae", {"name": "分支.md"})[1]; self.assertEqual([G(a, "rae"), G(c, "rae")], [200, 404]); self.assertEqual(files("rae"), [a[1:], "分支.md"])
        call("PUT", p + "/share", "quin", {"on": False}); self.assertEqual([G(f"/s/{t}{a}"), G(f"/s/{t}{a}", "rae"), G(f"/s/{t}{r}", "sue")], [404, 200, 404])
        # 一天沒用到的清掉，用到的（草稿、建議）留著
        x = self.up("quin", b"X"); st.tidy(); self.assertEqual(G(x, "quin"), 200); st.tidy(time.time() + 90000); self.assertEqual([G(x, "quin"), G(c, "quin"), G(r, "quin"), G(r, "rae")], [404, 200, 200, 200])
        # 永久刪除：圖跟著從資料庫和 repo 消失，別人分支裡的不受影響；另一份還在用的留著
        e, _ = self.new("quin", name="留.md", text=f"![]({c})"); call("DELETE", p, "quin", {}); self.assertEqual(G(a, "quin"), 200); self.assertEqual(call("DELETE", "/api/trash/" + d["id"], "quin", {})[0], 200)
        self.assertEqual([G(a, "quin"), G(c, "quin"), G(a, "rae")], [404, 200, 200]); self.assertEqual(files("quin"), [c[1:], "留.md"])
        q = "/api/docs/" + n["id"]; call("DELETE", q, "rae", {}); call("DELETE", "/api/trash/" + n["id"], "rae", {}); self.assertEqual(G(a, "rae"), 404); self.assertIsNone(st.one("SELECT 1 FROM blobs WHERE id=?", a[5:29]))
        old, store_mod.MAX_PICS = store_mod.MAX_PICS, 12
        try: self.up("sue", b"1"); self.assertEqual(P("sue", self.PNG), 409)
        finally: store_mod.MAX_PICS = old

    def test_search(self):
        S = lambda q, who="pam": call("POST", "/api/search", who, {"q": q}); a, p = self.new("pam", text="# 標題\n\n- 這一行很前面有很多很多很多很多很多很多的字然後才是 Fourier 轉換，後面還有\n\nfourier\n"); b, _ = self.new("pam", text="別的\n"); self.new("ned", text="fourier 是別人的\n")
        r = S("FOURIER")[1]; self.assertEqual(list(r), [a["id"]]); self.assertEqual(r[a["id"]]["n"], 2); self.assertTrue(r[a["id"]]["s"].startswith("…") and r[a["id"]]["s"].endswith("Fourier 轉換，後面還有"), r)
        self.assertEqual(S("標題")[1][a["id"]]["s"], "# 標題"); self.assertEqual([S("沒有這個")[1], S("  ")[1], S("%")[1]], [{}, {}, {}]); self.assertEqual([S("x", None)[0], S(3)[0], call("GET", "/api/search?q=x", "pam")[0]], [401, 400, 404])
        call("PUT", p, "pam", {"name": "a", "text": "草稿也找得到", "rev": 1}); self.assertEqual(list(S("草稿")[1]), [a["id"]]); call("DELETE", p, "pam", {}); self.assertEqual(S("草稿")[1], {})

    def test_branch(self):
        d, p = self.new("lee", name="公告.md", text="一\n\n二\n\n三\n"); G = lambda q, who="lee": call("GET", q, who)[1]; J = lambda q, who="lee", **k: call("POST", q, who, k)[:2]; txt = lambda q, who="lee": G(q, who)["text"]
        def put(q, t, who="lee"): g = G(q, who); c, r = call("PUT", q, who, {"name": g["name"], "text": t, "rev": g["rev"], "commit": True})[:2]; self.assertEqual(c, 200); return r
        c, b = J(p + "/branches", name="公告（分支）.md"); self.assertEqual((c, b["of"]), (201, "公告.md")); q = "/api/docs/" + b["id"]; self.assertEqual(txt(q), txt(p)); self.assertEqual((G(q)["up"]["ahead"], G(q)["up"]["behind"], G(p)["up"]), (False, False, None))
        self.assertEqual(J(q + "/push", rev=1)[0], 400); r = put(q, "一\n\n二\n\n三B\n"); self.assertTrue(r["up"]["ahead"]); put(p, "一A\n\n二\n\n三\n"); self.assertTrue(G(q)["up"]["behind"])
        self.assertEqual([(x["name"], x["ahead"]) for x in G(p + "/branches")], [("公告（分支）.md", True)]); v = G(q + "/push"); self.assertEqual((v["before"], v["text"]), ("一A\n\n二\n\n三\n", "一A\n\n二\n\n三B\n")); self.assertEqual(txt(p), "一A\n\n二\n\n三\n")
        self.assertEqual(J(q + "/push", rev=99)[0], 409); c, r = J(q + "/push", rev=G(q)["rev"]); self.assertEqual((c, r["id"]), (200, d["id"])); self.assertEqual(txt(p), "一A\n\n二\n\n三B\n"); V = G(p + "/versions"); self.assertEqual(V[0]["label"], "合併分支「公告（分支）.md」")
        a = G(p + "/asks")[0]; self.assertEqual((a["mine"], a["state"], a["seq"], a["merged"]), (True, "merged", V[-1]["seq"], V[0]["seq"])); self.assertEqual((G(p)["asks"], G(p + "/branches")), (0, []))
        # 合併過之後再改、再拉、再合：不會重複也不會漏
        self.assertEqual((G(q)["up"]["ahead"], G(q)["up"]["behind"]), (False, True)); self.assertEqual(J(q + "/pull", rev=G(q)["rev"])[0], 200); self.assertEqual(txt(q), txt(p)); self.assertFalse(G(q)["up"]["behind"]); self.assertIn("拉進", G(q + "/versions")[0]["label"])
        put(q, "一Q\n\n二\n\n三B\n"); put(p, "一P\n\n二\n\n三B\n"); self.assertEqual(G(q + "/pull")["conflicts"], 1); r = J(q + "/push", rev=G(q)["rev"])[1]; self.assertEqual(r["parts"], [{"mine": "一P\n", "theirs": "一Q\n"}]); self.assertEqual(txt(p)[:2], "一P")
        J(q + "/pull", rev=G(q)["rev"], prefer="mine"); self.assertEqual(txt(q)[:2], "一Q"); self.assertEqual(J(q + "/push", rev=G(q)["rev"])[1]["conflicts"], 0); self.assertEqual(txt(p), "一Q\n\n二\n\n三B\n")
        self.assertEqual([call(m, q + s, "mia", None if m == "GET" else {"rev": 1, "name": "x"})[0] for m, s in (("GET", "/pull"), ("GET", "/push"), ("POST", "/push"), ("POST", "/branches"), ("GET", "/branches"))], [404] * 5)
        # 別人從分享連結開分支：只拿得到儲存過的版本，送回來要作者合併
        k = call("PUT", p + "/share", "lee", {"on": True})[1]["token"]; g = G(p); call("PUT", p, "lee", {"name": "草稿名.md", "text": "草稿", "rev": g["rev"]}); s = f"/api/share/{k}"
        self.assertEqual(J(s + "/branch", None, name="x")[0], 401); c, m = J(s + "/branch", "mia", name="我的.md"); self.assertEqual((c, m["of"]), (201, "公告.md")); w = "/api/docs/" + m["id"]; self.assertEqual(txt(w, "mia"), "一Q\n\n二\n\n三B\n"); u = G(w, "mia")["up"]; self.assertEqual((u["own"], u["id"], u["edit"], u["behind"]), (False, None, False, False)); self.assertNotIn("lee", json.dumps(u))
        put(p, "一Q\n\n二\n\n三B\n"); put(w, "一Q\n\n二M\n\n三B\n", "mia"); self.assertEqual(J(w + "/push", "mia", rev=G(w, "mia")["rev"])[0], 403); call("PUT", p + "/share", "lee", {"on": True, "edit": True})
        self.assertEqual(J(w + "/push", "mia", rev=G(w, "mia")["rev"], note="改二")[0], 200); u = G(w, "mia")["up"]["ask"]; self.assertEqual((u["state"], u["same"]), ("open", True)); self.assertEqual(txt(p), "一Q\n\n二\n\n三B\n")
        m2 = J(s + "/branch", "mia", name="另一份.md")[1]["id"]; put(f"/api/docs/{m2}", "別的", "mia"); self.assertEqual(J(f"/api/docs/{m2}/push", "mia", rev=2)[0], 409)  # 不會蓋掉前一份
        put(p, "一Z\n\n二\n\n三B\n"); a = [x for x in G(p + "/asks") if x["state"] == "open"][0]; self.assertEqual((a["author"], a["note"], a["mine"]), ("mia", "改二", False)); self.assertNotIn(m["id"], json.dumps(G(p + "/asks")))
        put(w, "一Q\n\n二M\n\n三M\n", "mia"); self.assertEqual(J(f"{p}/asks/{a['id']}", at=a["at"], reply="好")[1]["conflicts"], 0); self.assertEqual(txt(p), "一Z\n\n二M\n\n三B\n"); u = G(w, "mia")["up"]; self.assertEqual((u["ask"]["state"], u["ahead"], u["behind"]), ("merged", True, True))
        self.assertEqual(J(w + "/pull", "mia", rev=G(w, "mia")["rev"])[1]["conflicts"], 0); self.assertEqual(txt(w, "mia"), "一Z\n\n二M\n\n三M\n"); self.assertEqual(J(w + "/push", "mia", rev=G(w, "mia")["rev"])[0], 200); self.assertEqual(G(p)["asks"], 1); self.assertEqual(call("DELETE", w + "/push", "mia", {})[0], 200); self.assertEqual(G(p)["asks"], 0)
        # 從分支送出後，改在分享頁接著改：底不能換掉，不然會把別人的修改蓋回去
        put(w, G(w, "mia")["text"], "mia"); J(w + "/push", "mia", rev=G(w, "mia")["rev"]); o = G(s + "/ask", "mia")["asks"][0]; self.assertEqual(call("PUT", s + "/ask", "mia", {"seq": o["seq"], "text": o["text"] + "尾\n", "note": ""})[0], 200); a = [x for x in G(p + "/asks") if x["state"] == "open"][0]; self.assertEqual(G(f"{p}/asks/{a['id']}")["text"], "一Z\n\n二M\n\n三M\n尾\n"); call("DELETE", s + "/ask", "mia", {})
        # 兩個人同時互相送，不會卡住
        n, x = self.new("mia", text="甲\n"); k2 = call("PUT", x + "/share", "mia", {"on": True, "edit": True})[1]["token"]; y = "/api/docs/" + J(f"/api/share/{k2}/branch", "lee", name="y")[1]["id"]; put(y, "乙\n"); T = [threading.Thread(target=J, args=(a, b), kwargs={"rev": 2 if b == "lee" else G(w, "mia")["rev"]}) for a, b in ((y + "/push", "lee"), (w + "/push", "mia")) * 4]; [t.start() for t in T]; [t.join(8) for t in T]; self.assertFalse(any(t.is_alive() for t in T))
        # 收回連結：分支留著、拉不到；重開的新連結也不會自動接上
        call("PUT", p + "/share", "lee", {"on": False}); self.assertEqual((G(w, "mia")["up"]["live"], call("GET", w + "/pull", "mia")[0], J(w + "/push", "mia", rev=1)[0]), (False, 404, 404)); call("PUT", p + "/share", "lee", {"on": True, "edit": True}); self.assertFalse(G(w, "mia")["up"]["live"])
        call("DELETE", p, "lee", {}); self.assertFalse(G(q)["up"]["live"]); call("POST", p.replace("docs", "trash"), "lee", {}); self.assertTrue(G(q)["up"]["live"]); call("DELETE", p, "lee", {}); call("DELETE", p.replace("docs", "trash"), "lee", {}); self.assertIsNone(G(q)["up"]); self.assertEqual(st.run("SELECT 1 FROM docs WHERE up=? OR (up IS NULL AND up_text IS NOT NULL)", d["id"]), []); self.assertTrue(txt(w, "mia"))

    def test_notify(self):
        import notify
        d, p = self.new("hal", name="公告 <b>.md", text="一\n"); k = call("PUT", p + "/share", "hal", {"on": True, "edit": True})[1]["token"]; u = f"/api/share/{k}/ask"; seq = call("GET", f"/api/share/{k}")[1]["seq"]; mails = []; box = st.outbox
        send = lambda who, t, n="": self.assertEqual(call("PUT", u, who, {"seq": seq, "text": t, "note": n})[0], 200); run = lambda: notify.run(str(box), lambda *a: mails.append(a))
        send("bob", "二"); self.assertEqual(list(box.iterdir()), [])  # 不是要通知的帳號
        st.notify = "hal"
        try:
            self.assertEqual(run(), 0); self.assertEqual(mails, []); send("ivy", "二", "錯字<img src=x>"); send("ivy", "三", "錯字<img src=x>"); send("joe", "四")
            self.assertEqual(notify.run(str(box), lambda *a: 1 / 0), 1); self.assertEqual(len(list(box.iterdir())), 2); run(); self.assertEqual(len(mails), 1)
            s, t, h = mails[0]; self.assertEqual(s, "有 2 個修改建議等你看"); self.assertIn("ivy 提出修改：公告 <b>.md", t); self.assertIn("https://md.onlte.com/?doc=" + d["id"], t); self.assertNotIn("<img", h); self.assertNotIn("<b>", h); self.assertEqual(list(box.iterdir()), [])
            send("ivy", "五"); run(); self.assertEqual(len(mails), 1); st.run("UPDATE asks SET told=told-4000"); send("ivy", "六"); run(); self.assertIn("又改了一次", mails[1][1]); self.assertEqual(mails[1][0], "ivy 想修改「公告 <b>.md」")
            send("kim", "七"); call("DELETE", u, "kim", {}); self.assertEqual(run(), 0); self.assertEqual(len(mails), 2)  # 還沒寄就撤回
            (box / "x.json").write_text("{"); (box / "y.json").symlink_to("/etc/passwd"); run(); self.assertEqual((len(mails), list(box.iterdir())), (2, []))
        finally: st.notify = None

    def test_interrupted_rebuild(self):
        d, p = self.new("dan", text="中斷"); r = st.repo("dan"); r.rename(r.with_suffix(".old")); (st.repos / "rebuild-x").mkdir()
        st.init(); v = call("GET", p + "/versions", "dan")[1]; self.assertEqual(call("GET", f"{p}/versions/{v[0]['seq']}", "dan")[1]["text"], "中斷"); self.assertEqual([x.name for x in st.repos.iterdir() if x.suffix != ".git"], [])

    def test_share(self):
        d, p = self.new(text="公開版"); self.assertEqual(call("GET", p + "/share", "amy")[1]["token"], None)
        self.assertEqual(call("PUT", p + "/share", "bob", {"on": True})[0], 404); self.assertEqual(call("PUT", p + "/share", "amy", {"on": True, "days": 999})[0], 400)
        k = call("PUT", p + "/share", "amy", {"on": True, "days": 7})[1]; u = "/api/share/" + k["token"]
        call("PUT", p, "amy", self.D | {"text": "還沒存的草稿", "rev": 1}); s, x, h = call("GET", u); self.assertEqual((s, x["text"], sorted(x)), (200, "公開版", ["edit", "name", "seq", "text", "updated"]))
        self.assertIn("noindex", call("GET", "/s/" + k["token"])[2]["X-Robots-Tag"])
        self.assertEqual(call("PUT", p + "/share", "amy", {"on": True})[1]["token"], k["token"])
        st.run("UPDATE docs SET share_until=1 WHERE id=?", d["id"]); self.assertEqual(call("GET", u)[0], 404)
        n = call("PUT", p + "/share", "amy", {"on": True})[1]["token"]; self.assertNotEqual(n, k["token"]); self.assertEqual(call("GET", "/api/share/" + n)[0], 200)
        call("PUT", p + "/share", "amy", {"on": False}); self.assertEqual(call("GET", "/api/share/" + n)[0], 404)
        n = call("PUT", p + "/share", "amy", {"on": True})[1]["token"]; call("DELETE", p, "amy", {}); self.assertEqual(call("GET", "/api/share/" + n)[0], 404)
        call("POST", p.replace("docs", "trash"), "amy", {}); self.assertEqual(call("GET", "/api/share/" + n)[0], 404)  # 救回來不會自動恢復分享

    def test_migrate_old_db(self):
        f = tmp.name + "/old/md.sqlite"; os.mkdir(tmp.name + "/old"); c = sqlite3.connect(f)
        c.execute("CREATE TABLE docs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL)")
        c.executemany("INSERT INTO docs VALUES(?,?,?,?,?,?)", [("a" * 16, "u", "同名.md", "甲", 3, 1), ("b" * 16, "u", "同名.md", "乙", 1, 1)]); c.commit(); c.close()
        s = store_mod.Store(f); s.init(); s.init(); self.assertEqual([len(s.versions("u", x * 16)) for x in "ab"], [1, 1]); self.assertEqual(s.get("u", "a" * 16)["rev"], 3); self.assertEqual([x["id"][0] for x in s.list("u")], ["a", "b"]); s.order("u", ["b" * 16, "a" * 16]); s.init(); self.assertEqual([x["id"][0] for x in s.list("u")], ["b", "a"])
        self.assertEqual({r["path"] for r in s.run("SELECT path FROM docs")}, {"同名.md", "同名 (2).md"})

    def test_static(self):
        self.assertEqual(call("GET", "/../serve.py")[0], 404)
        _, b, h = call("GET", "/"); self.assertNotIn(b"{v}", b); self.assertIn("script-src 'self';", h["Content-Security-Policy"])
        self.assertEqual(call("POST", "/", None, {})[0], 405)
        for rel, typ in (("icon", "image/svg+xml"), ("apple-touch-icon", "image/png")):
            href = re.search(rf'<link rel="{rel}"[^>]*href="([^"]+)"', b.decode()).group(1); s, _, h = call("GET", href); self.assertEqual((s, h["Content-Type"].split(";")[0]), (200, typ))

        img = re.search(r'property="og:image" content="https://md\.onlte\.com(/og\.jpg\?v=[^"{]+)"', b.decode()).group(1); s, j, h = call("GET", img)
        self.assertEqual((s, h["Content-Type"].split(";")[0], j[:2]), (200, "image/jpeg", b"\xff\xd8"))  # 貼到 LINE 的預覽圖


unittest.main()
