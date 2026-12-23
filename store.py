"""文件儲存：sqlite 放目前內容與索引，每個帳號一個 git bare repo 放每一版內容。

草稿（自動儲存）只更新 docs.text；真正「儲存」或停筆 10 分鐘才 commit 成一版。
versions 表記著每一版的 blob，所以整個 repo 隨時能重建：永久刪除就是「少了那份文件，重建一次」。
"""
import hashlib, json, os, re, secrets, shutil, sqlite3, subprocess, tempfile, threading, time
from pathlib import Path

MAX_DOCS, IDLE, MAX_ASKS, MAX_FOLDERS = 500, 600, 50, 200
MAX_PIC, MAX_PICS = 5_000_000, 300_000_000  # 一張、每個帳號總共
PIC = re.compile(r"/img/([0-9a-f]{24})\.(png|jpg|webp|gif)")  # 內文裡的圖片網址；在備份 repo 裡剛好也是檔案路徑
ENV = {"PATH": "/usr/bin:/bin:/usr/local/bin", "HOME": "/nonexistent", "LC_ALL": "C.UTF-8", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null"}
WHO = "md.onlte.com <noreply@md.onlte.com>"


class Err(Exception):
    def __init__(self, code, msg, **extra):
        super().__init__(msg)
        self.code, self.msg, self.extra = code, msg, extra


def blob_id(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def pic_ids(text):
    return dict(PIC.findall(text))


def pic_type(b):
    """看內容決定，不信瀏覽器說的。"""
    return ("png" if b.startswith(b"\x89PNG\r\n\x1a\n") else "jpg" if b.startswith(b"\xff\xd8\xff") else "gif" if b[:6] in (b"GIF87a", b"GIF89a")
            else "webp" if b[:4] == b"RIFF" and b[8:12] == b"WEBP" else None)


def git(*args, data=None, ok=(0,)):
    r = subprocess.run(["git", *args], input=data, capture_output=True, env=ENV, timeout=120)
    if r.returncode not in ok:
        raise RuntimeError(f"git {args[0]} 失敗 {r.returncode}: {r.stderr.decode(errors='replace')[:300]}")
    return r


class Store:
    def __init__(self, path, notify=None):
        self.outbox, self.notify = Path(path).parent / "outbox", notify  # 只替這個帳號留通知，由 notify.py 寄出
        self.path, self.repos = str(path), Path(path).parent / "repos"
        self.locks, self.guard = {}, threading.Lock()

    def lock(self, user):
        with self.guard:
            return self.locks.setdefault(user, threading.RLock())

    def db(self):
        c = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA secure_delete=ON")
        return c

    def run(self, sql, *a):
        c = self.db()
        try:
            cur = c.execute(sql, a)
            return cur.fetchall() if cur.description else cur.rowcount
        finally:
            c.close()

    def one(self, sql, *a):
        r = self.run(sql, *a)
        return r[0] if r else None

    def init(self):
        self.repos.mkdir(parents=True, exist_ok=True)
        self.outbox.mkdir(exist_ok=True)
        c = self.db()
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("""CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
                     text TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL)""")
        have = {r["name"] for r in c.execute("PRAGMA table_info(docs)")}
        for col in ("path TEXT", "deleted INTEGER", "share TEXT", "share_until INTEGER", "head TEXT", "pos INTEGER", "share_edit INTEGER",
                    # 分支：up＝原文、up_token＝從哪個分享連結開的（自己的文件是 NULL）、up_text／up_seq＝上次和原文對齊時的內容與版本（三方合併的底）
                    "up TEXT", "up_token TEXT", "up_name TEXT", "up_seq INTEGER", "up_text TEXT", "folder TEXT NOT NULL DEFAULT ''"):  # head＝最後一版的 blob
            if col.split()[0] not in have:
                c.execute("ALTER TABLE docs ADD COLUMN " + col)
        # 我的文件的順序：pos 小的在上面。舊資料照最近更新排一次，之後只有使用者自己拖才會動
        c.execute("""UPDATE docs SET pos=(SELECT COUNT(*) FROM docs d WHERE d.owner=docs.owner AND (d.updated>docs.updated OR d.updated=docs.updated AND d.id<docs.id))
                     WHERE owner IN (SELECT owner FROM docs WHERE pos IS NULL)""")
        c.execute("CREATE INDEX IF NOT EXISTS docs_owner ON docs(owner, updated)")
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS docs_share ON docs(share) WHERE share IS NOT NULL")
        # blob 空字串＝這一筆是「刪除」
        c.execute("""CREATE TABLE IF NOT EXISTS versions(seq INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL, owner TEXT NOT NULL,
                     name TEXT NOT NULL, path TEXT NOT NULL, blob TEXT NOT NULL, at INTEGER NOT NULL, label TEXT NOT NULL DEFAULT '')""")
        if "moved" not in {r["name"] for r in c.execute("PRAGMA table_info(versions)")}:  # moved＝只是換資料夾：git 裡要有，版本紀錄不顯示
            c.execute("ALTER TABLE versions ADD COLUMN moved INTEGER NOT NULL DEFAULT 0")
        c.execute("CREATE INDEX IF NOT EXISTS versions_doc ON versions(doc, seq)")
        c.execute("CREATE TABLE IF NOT EXISTS folders(owner TEXT NOT NULL, name TEXT NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY(owner, name))")
        # 圖片：blobs 是內容（author＝誰傳的，算容量用），pics 是誰看得到。別人的文件合併、開分支時只多一筆 pics。saved＝已經在這個人的 repo 裡
        c.execute("CREATE TABLE IF NOT EXISTS blobs(id TEXT PRIMARY KEY, ext TEXT NOT NULL, size INTEGER NOT NULL, author TEXT NOT NULL, data BLOB NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS pics(owner TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, saved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner, id))")
        # 別人提的修改建議。每人每份文件同時只有一個 open，再送一次就是更新它。沒採用的內容留著，可以回頭看、改成合併；合併的看版本紀錄，撤回的不留內容
        c.execute("""CREATE TABLE IF NOT EXISTS asks(id INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL, author TEXT NOT NULL, seq INTEGER NOT NULL,
                     base TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL)""")
        have = {r["name"] for r in c.execute("PRAGMA table_info(asks)")}
        for col in ("told INTEGER", "merged INTEGER", "branch TEXT"):  # told＝上次留通知的時間；merged＝合併成哪一版；branch＝從哪個分支送來的
            if col.split()[0] not in have:
                c.execute("ALTER TABLE asks ADD COLUMN " + col)
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS asks_open ON asks(doc, author) WHERE state='open'")
        for d in self.repos.glob("*.old"):  # 重建到一半被中斷：新的還沒就位就換回舊的
            d.with_suffix(".git").exists() or d.rename(d.with_suffix(".git"))
        for d in [*self.repos.glob("*.old"), *self.repos.glob("rebuild-*")]:
            shutil.rmtree(d, ignore_errors=True)
        old = c.execute("SELECT id, owner FROM docs WHERE head IS NULL AND deleted IS NULL").fetchall()
        c.close()
        for r in old:
            self.version(r["owner"], r["id"])

    # ───── 圖片 ─────
    def add_pic(self, user, data):
        ext = pic_type(data)
        if not ext:
            raise Err(415, "只能放 PNG、JPG、WebP、GIF 圖片")
        with self.lock(user):
            if self.one("SELECT COALESCE(SUM(size),0) n FROM blobs WHERE author=?", user)["n"] + len(data) > MAX_PICS:
                raise Err(409, "圖片空間滿了（每人 300 MB）。永久刪掉一些有圖的文件就會空出來")
            pid = secrets.token_hex(12)
            c = self.db()
            try:
                c.execute("BEGIN IMMEDIATE")
                c.execute("INSERT INTO blobs(id,ext,size,author,data) VALUES(?,?,?,?,?)", (pid, ext, len(data), user, data))
                c.execute("INSERT INTO pics(owner,id,at) VALUES(?,?,?)", (user, pid, int(time.time())))
                c.execute("COMMIT")
            finally:
                c.close()
        return f"/img/{pid}.{ext}"

    def pic(self, user, pid, ext):
        return self.one("SELECT b.data FROM blobs b JOIN pics p ON p.id=b.id WHERE p.owner=? AND b.id=? AND b.ext=?", user, pid, ext)

    def shared_pic(self, token, pid, ext):
        """分享頁只看得到「最後儲存的版本」裡有的圖；連結收回就看不到。"""
        r, v = self.by_token(token)
        return self.pic(r["owner"], pid, ext) if pic_ids(self.read(r["owner"], v["blob"])).get(pid) == ext else None

    def lend(self, src, dst, text):
        """內容要從 src 交到 dst 手上（提修改、開分支、拉更新）：裡面的圖也讓 dst 看得到。只給 src 自己看得到的。"""
        for i in pic_ids(text) if src != dst else ():
            self.run("INSERT OR IGNORE INTO pics(owner,id,at) SELECT ?,id,? FROM pics WHERE owner=? AND id=?", dst, int(time.time()), src, i)

    def new_pics(self, user, text, every=False):
        """這份內容用到、但還沒放進 repo 的圖。"""
        out = []
        for i in pic_ids(text):
            r = self.one("SELECT b.id,b.ext,b.data FROM blobs b JOIN pics p ON p.id=b.id WHERE p.owner=? AND p.id=? AND p.saved<?", user, i, 2 if every else 1)
            if r:
                out.append((r["id"], f"img/{r['id']}.{r['ext']}", r["data"]))
        return out

    def drop_pics(self, user, ids):
        """拿掉沒有任何文件、版本、建議用到的圖。在 repo 裡的（saved）一定有某一版用到。"""
        with self.lock(user):
            for i in ids:
                if not self.one("SELECT 1 FROM docs WHERE owner=? AND (instr(text,?) OR instr(COALESCE(up_text,''),?))", user, i, i) and not self.one(
                        "SELECT 1 FROM asks a LEFT JOIN docs d ON d.id=a.doc WHERE (a.author=? OR d.owner=?) AND (instr(a.text,?) OR instr(a.base,?))", user, user, i, i):
                    self.run("DELETE FROM pics WHERE owner=? AND id=? AND saved=0", user, i)
        self.run("DELETE FROM blobs WHERE id NOT IN (SELECT id FROM pics)")

    # ───── git ─────
    def repo(self, user):
        return self.repos / (hashlib.sha256(user.encode()).hexdigest()[:32] + ".git")

    @staticmethod
    def commit_stream(ref, first, msg, at, changes):
        m = msg.encode()
        out = [b"commit %s\ncommitter %s %d +0800\ndata %d\n%s\n" % (ref, WHO.encode(), at, len(m), m)]
        if first:
            out.append(first)
        for path, data in changes:
            p = b'"' + path.encode().replace(b"\\", b"\\\\").replace(b'"', b'\\"') + b'"'
            out.append(b"D %s\n" % p if data is None else b"M 100644 inline %s\ndata %d\n%s\n" % (p, len(data), data))
        return b"".join(out)

    def git_commit(self, user, msg, at, changes):
        d = self.repo(user)
        if not d.exists():
            git("init", "-q", "--bare", "-b", "main", str(d))
        has = git("-C", str(d), "rev-parse", "-q", "--verify", "refs/heads/main", ok=(0, 1)).returncode == 0
        git("-C", str(d), "fast-import", "--quiet", data=self.commit_stream(b"refs/heads/main", b"from refs/heads/main^0\n" if has else b"", msg, at, changes))

    def read(self, user, blob):
        return git("-C", str(self.repo(user)), "cat-file", "blob", blob).stdout.decode()

    @staticmethod
    def safe(name):
        return re.sub(r'[\\:*?"<>|]', "_", name).strip(". ") or "未命名"

    def free_path(self, user, did, name, folder):
        """repo 裡的路徑：好讀、不重複；目錄就是使用者的資料夾。"""
        base = self.safe(name.replace("/", "／"))
        parts = [self.safe(p) for p in folder.split("/")] if folder else []
        root = "".join((p + "_" if p.lower().endswith((".md", ".git")) else p) + "/" for p in parts)  # 目錄不能和檔案同名
        base, ext = (base[:-3], ".md") if base.lower().endswith(".md") else (base, ".md")
        while len(base.encode()) > 180:
            base = base[:-1]
        used = {r["path"].casefold() for r in self.run("SELECT path FROM docs WHERE owner=? AND id<>? AND path IS NOT NULL AND deleted IS NULL", user, did)}
        base, i = root + base, 2
        p = base + ext
        while p.casefold() in used:
            p, i = f"{base} ({i}){ext}", i + 1
        return p

    def version(self, user, did, label=""):
        """把目前內容記成一版；內容和檔名都沒變就不記。"""
        with self.lock(user):
            r = self.one("SELECT * FROM docs WHERE id=? AND owner=? AND deleted IS NULL", did, user)
            if not r:
                return False
            data = r["text"].encode()
            blob, last = blob_id(data), self.one("SELECT name, blob FROM versions WHERE doc=? ORDER BY seq DESC LIMIT 1", did)
            if last and last["blob"] == blob and last["name"] == r["name"] and not label:
                self.run("UPDATE docs SET head=? WHERE id=?", blob, did)
                return False
            path, now = self.free_path(user, did, r["name"], r["folder"]), int(time.time())
            pics = self.new_pics(user, r["text"])
            ch = [(path, data)] + [(p, b) for _, p, b in pics]
            if r["path"] and r["path"] != path and last and last["blob"]:
                ch.insert(0, (r["path"], None))
            self.git_commit(user, (label or ("更新 " if last else "新增 ") + r["name"]), now, ch)
            c = self.db()
            try:
                c.execute("BEGIN IMMEDIATE")
                c.execute("INSERT INTO versions(doc,owner,name,path,blob,at,label) VALUES(?,?,?,?,?,?,?)", (did, user, r["name"], path, blob, now, label))
                c.execute("UPDATE docs SET path=?, head=? WHERE id=?", (path, blob, did))
                c.executemany("UPDATE pics SET saved=1 WHERE owner=? AND id=?", [(user, i) for i, _, _ in pics])
                c.execute("COMMIT")
            finally:
                c.close()
            return True

    def rebuild(self, user):
        """照 versions 表重新產生整個 repo（永久刪除之後用），舊物件整包丟掉。"""
        d = self.repo(user)
        rows = self.run("SELECT * FROM versions WHERE owner=? ORDER BY seq", user)
        used = set()  # 圖片也跟著重放一次，只放留下來的版本用到的
        tmp = Path(tempfile.mkdtemp(prefix="rebuild-", dir=self.repos))
        try:
            git("init", "-q", "--bare", "-b", "main", str(tmp))
            (tmp / "rebuilt").touch()  # 告訴備份：歷史是刻意改寫的，可以蓋掉遠端
            if rows:
                ids = list(dict.fromkeys(r["blob"] for r in rows if r["blob"]))
                raw, pos, data = git("-C", str(d), "cat-file", "--batch", data="\n".join(ids).encode() + b"\n").stdout, 0, {}
                for i in ids:
                    nl = raw.index(b"\n", pos)
                    size = int(raw[pos:nl].split()[2])
                    data[i] = raw[nl + 1:nl + 1 + size]
                    pos = nl + size + 2
                live, out = {}, []
                for r in rows:
                    ch, old = [], live.get(r["doc"])
                    if old and old != r["path"] or not r["blob"]:
                        ch.append((old or r["path"], None))
                    if r["blob"]:
                        ch.append((r["path"], data[r["blob"]]))
                        live[r["doc"]] = r["path"]
                        for i, p, b in self.new_pics(user, data[r["blob"]].decode(), True):
                            if i not in used:
                                used.add(i)
                                ch.append((p, b))
                    else:
                        live.pop(r["doc"], None)
                    out.append(self.commit_stream(b"refs/heads/main", b"", r["label"] or "更新 " + r["name"], r["at"], ch))
                git("-C", str(tmp), "fast-import", "--quiet", data=b"".join(out))
            old = d.with_suffix(".old")
            if d.exists():
                d.rename(old)
            tmp.rename(d)
            self.run("UPDATE pics SET saved=(id IN (SELECT value FROM json_each(?))) WHERE owner=?", json.dumps(list(used)), user)
            shutil.rmtree(old, ignore_errors=True)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    # ───── 文件 ─────
    def get(self, user, did, deleted=False):
        r = self.one("SELECT * FROM docs WHERE id=? AND owner=? AND (deleted IS NOT NULL)=?", did, user, deleted)
        if not r:
            raise Err(404, "這份文件不存在或已刪除")
        return r

    @staticmethod
    def info(r, text=False):
        o = {"id": r["id"], "name": r["name"], "folder": r["folder"], "rev": r["rev"], "updated": r["updated"], "saved": r["head"] == blob_id(r["text"].encode()),
             "shared": bool(r["share"]) and (not r["share_until"] or r["share_until"] > time.time())}
        if r["up"]:
            o["of"] = r["up_name"]
        if text:
            o["text"] = r["text"]
        return o

    def list(self, user, deleted=False):
        n = {r["doc"]: r["n"] for r in self.run("SELECT a.doc, COUNT(*) n FROM asks a JOIN docs d ON d.id=a.doc WHERE d.owner=? AND a.state='open' GROUP BY a.doc", user)}
        return [self.info(r) | {"asks": n.get(r["id"], 0)} for r in self.run("SELECT * FROM docs WHERE owner=? AND (deleted IS NOT NULL)=? ORDER BY CASE WHEN deleted IS NULL THEN pos ELSE -deleted END, id", user, deleted)]

    def search(self, user, q):
        """在自己所有的文件內容裡找；一份一份讀，免得一次把全部載進記憶體。"""
        q, out = q.lower(), {}
        for i in self.run("SELECT id FROM docs WHERE owner=? AND deleted IS NULL", user) if q else ():
            r = self.one("SELECT text FROM docs WHERE id=? AND owner=? AND deleted IS NULL", i["id"], user)
            low = r["text"].lower() if r else ""
            if n := low.count(q):
                at = low.index(q)
                a, z = max(r["text"].rfind("\n", 0, at) + 1, at - 14), at + len(q) + 60
                out[i["id"]] = {"n": n, "s": ("…" if a and r["text"][a - 1] != "\n" else "") + r["text"][a:z].split("\n")[0]}
        return out

    def order(self, user, ids):
        """照 ids 重排；ids 沒提到的（別台剛新增的）留在原位。"""
        with self.lock(user):
            now = [r["id"] for r in self.run("SELECT id FROM docs WHERE owner=? AND deleted IS NULL ORDER BY pos, id", user)]
            want = [i for i in dict.fromkeys(ids) if i in now]
            it, known = iter(want), set(want)
            new = [next(it) if i in known else i for i in now]
            c = self.db()
            try:
                c.execute("BEGIN IMMEDIATE")
                c.executemany("UPDATE docs SET pos=? WHERE id=? AND owner=?", [(n, i, user) for n, i in enumerate(new)])
                c.execute("COMMIT")
            finally:
                c.close()

    # ───── 資料夾 ─────
    def folders(self, user):
        return [r["name"] for r in self.run("SELECT name FROM folders WHERE owner=? ORDER BY pos, name", user)]

    def add_folder(self, user, name, exist_ok=True):
        with self.lock(user):
            have = self.folders(user)
            same = next((f for f in have if f.casefold() == name.casefold()), None)
            if same and not (exist_ok and same == name):
                raise Err(409, f"已經有「{same}」這個資料夾")
            if not same:
                if len(have) >= MAX_FOLDERS:
                    raise Err(409, f"最多 {MAX_FOLDERS} 個資料夾")
                self.run("INSERT INTO folders(owner,name,pos) VALUES(?,?,?)", user, name, 1 + max([r["pos"] for r in self.run("SELECT pos FROM folders WHERE owner=?", user)], default=0))

    def rename_folder(self, user, name, to):
        with self.lock(user):
            have = self.folders(user)
            if name not in have:
                raise Err(404, "這個資料夾已經不在了")
            if any(f != name and f.casefold() == to.casefold() for f in have):
                raise Err(409, f"已經有「{to}」這個資料夾")
            self.run("UPDATE folders SET name=? WHERE owner=? AND name=?", to, user, name)
            self.relocate(user, name, to)

    def drop_folder(self, user, name):
        """只拿掉資料夾，裡面的文件移出來。"""
        with self.lock(user):
            self.run("DELETE FROM folders WHERE owner=? AND name=?", user, name)
            self.relocate(user, name, "")

    def move(self, user, did, folder):
        with self.lock(user):
            r = self.get(user, did)
            if folder and folder not in self.folders(user):
                raise Err(404, "這個資料夾已經不在了")
            if r["folder"] != folder:
                self.relocate(user, r["folder"], folder, did)

    def relocate(self, user, old, new, did=None):
        """換資料夾：不動內容、不算新版本，但 repo 裡的檔案要跟著搬（一次搬完只記一筆 commit）。"""
        only, arg = ("AND id=?", [did]) if did else ("", [])
        rows = self.run(f"SELECT * FROM docs WHERE owner=? AND folder=? {only}", user, old, *arg)
        self.run(f"UPDATE docs SET folder=? WHERE owner=? AND folder=? {only}", new, user, old, *arg)
        gone, put, now, msg = [], [], int(time.time()), f"移到「{new}」" if new else "移出資料夾"
        moved = []
        try:
            for r in rows:
                if r["deleted"] or not r["path"] or not r["head"]:
                    continue
                path = self.free_path(user, r["id"], r["name"], new)
                v = path != r["path"] and self.one("SELECT name, blob FROM versions WHERE doc=? AND blob<>'' ORDER BY seq DESC LIMIT 1", r["id"])
                if not v:
                    continue
                gone.append((r["path"], None))
                put.append((path, self.read(user, v["blob"]).encode()))
                moved.append((r["id"], user, v["name"], path, v["blob"], now, msg))
                self.run("UPDATE docs SET path=? WHERE id=?", path, r["id"])  # 先佔住，同一批的檔名才不會撞
            if moved:
                self.git_commit(user, msg, now, gone + put)
                c = self.db()
                try:
                    c.execute("BEGIN IMMEDIATE")
                    c.executemany("INSERT INTO versions(doc,owner,name,path,blob,at,label,moved) VALUES(?,?,?,?,?,?,?,1)", moved)
                    c.execute("COMMIT")
                finally:
                    c.close()
        except Exception as e:  # 畫面上已經搬好；repo 這次沒跟上，把舊路徑放回去，下次存檔會再搬
            print("搬資料夾沒記到 git:", e, flush=True)
            for r in rows:
                self.run("UPDATE docs SET path=? WHERE id=?", r["path"], r["id"])

    def order_folders(self, user, names):
        with self.lock(user):
            have = self.folders(user)
            want = [n for n in dict.fromkeys(names) if n in have]
            for i, n in enumerate(want + [f for f in have if f not in want]):
                self.run("UPDATE folders SET pos=? WHERE owner=? AND name=?", i, user, n)

    def save(self, user, did, name, text, rev, commit, label="", folder=""):
        now = int(time.time())
        with self.lock(user):
            if not did:
                did = secrets.token_urlsafe(12)
                if not self.run("INSERT INTO docs(id,owner,name,text,rev,updated,pos) SELECT ?,?,?,?,1,?,(SELECT COALESCE(MIN(pos),0)-1 FROM docs WHERE owner=?) WHERE (SELECT COUNT(*) FROM docs WHERE owner=?)<?", did, user, name, text, now, user, user, MAX_DOCS):
                    raise Err(409, f"最多存 {MAX_DOCS} 份，請先到「最近刪除」永久刪掉一些")
                if folder:
                    self.add_folder(user, folder)
                    self.run("UPDATE docs SET folder=? WHERE id=?", folder, did)
            else:
                r = self.get(user, did)
                if type(rev) is not int or r["rev"] != rev:
                    raise Err(409, "這份文件在別的地方改過了", conflict=True, rev=r["rev"])
                self.run("UPDATE docs SET name=?,text=?,rev=rev+1,updated=? WHERE id=?", name, text, now, did)
            warn = ""
            if commit:
                try:  # 內容已經存好了，就算記版本失敗也不能讓人以為沒存到
                    self.version(user, did, label)
                except Exception as e:
                    print("記錄版本失敗:", e, flush=True)
                    warn = "內容已存好，但版本紀錄沒記到，稍後會自動再試"
            return self.info(self.get(user, did)) | ({"warn": warn} if warn else {})

    @staticmethod
    def three(mine, base, theirs, prefer=None):
        """三方合併。撞到同一段又沒說留誰的，就回傳撞到的地方。"""
        with tempfile.TemporaryDirectory() as t:
            for n, s in (("mine", mine), ("base", base), ("theirs", theirs)):
                Path(t, n).write_bytes(s.encode())
            x = git("merge-file", "-p", "-q", *([{"mine": "--ours", "theirs": "--theirs"}[prefer]] if prefer in ("mine", "theirs") else []),
                    "--marker-size=31", f"{t}/mine", f"{t}/base", f"{t}/theirs", ok=range(128))
        text, out = x.stdout.decode(), {"conflicts": x.returncode, "text": None}
        mark = re.compile(r"^<{31} [^\n]*\n(.*?)^={31}\r?\n(.*?)^>{31} [^\n]*(?:\n|\Z)", re.S | re.M)
        if not x.returncode:
            return out | {"text": text}
        if prefer == "both":
            line = re.compile(r"\s*([-*+|>]|\d+[.)])")  # 清單、表格、引用接著放就好；一般段落中間要空一行，不然會黏成一段
            return {"conflicts": 0, "text": mark.sub(lambda m: m[1] + ("" if not m[1].strip() or not m[2].strip() or line.match(m[1]) and line.match(m[2]) else "\n") + m[2], text)}
        return out | {"parts": [{"mine": a[:600], "theirs": b[:600]} for a, b in mark.findall(text)[:5]]}

    def merge(self, user, did, base, mine, prefer):
        with self.lock(user):
            r = self.get(user, did)
            self.version(user, did)  # 先把另一台的內容記成一版，怎麼合都找得回來
            return self.three(mine, base, r["text"], prefer) | {"rev": r["rev"], "name": r["name"], "theirs": r["text"]}

    def trash(self, user, did):
        with self.lock(user):
            r = self.get(user, did)
            self.version(user, did)
            r, now = self.get(user, did), int(time.time())
            self.git_commit(user, "刪除 " + r["name"], now, [(r["path"], None)])
            self.run("INSERT INTO versions(doc,owner,name,path,blob,at) VALUES(?,?,?,?,'',?)", did, user, r["name"], r["path"], now)
            self.run("UPDATE docs SET deleted=?, share=NULL, share_until=NULL WHERE id=?", now, did)

    def restore(self, user, did):
        with self.lock(user):
            self.get(user, did, True)
            if f := self.get(user, did, True)["folder"]:
                self.add_folder(user, f, True)
            self.run("UPDATE docs SET deleted=NULL, path=NULL, pos=(SELECT MIN(pos)-1 FROM docs WHERE owner=?) WHERE id=?", user, did)
            self.version(user, did, "從最近刪除救回")
            return self.info(self.get(user, did))

    def purge(self, user, did):
        with self.lock(user):
            self.get(user, did, True)
            self.run("DELETE FROM versions WHERE doc=? AND owner=?", did, user)
            self.run("DELETE FROM asks WHERE doc=?", did)
            self.run("UPDATE asks SET branch=NULL WHERE branch=?", did)
            self.run("UPDATE docs SET up=NULL, up_token=NULL, up_name=NULL, up_seq=NULL, up_text=NULL WHERE up=?", did)  # 分支留著，但不再記得原文的內容
            had = [r["id"] for r in self.run("SELECT id FROM pics WHERE owner=? AND saved=1", user)]
            self.rebuild(user)
            self.run("DELETE FROM docs WHERE id=? AND owner=?", did, user)
            self.drop_pics(user, had)
            self.run("PRAGMA wal_checkpoint(TRUNCATE)")

    # ───── 版本 ─────
    def versions(self, user, did):
        self.get(user, did)
        return [dict(r) for r in self.run("SELECT seq,name,at,label FROM versions WHERE doc=? AND blob<>'' AND moved=0 ORDER BY seq DESC LIMIT 1000", did)]

    def version_text(self, user, did, seq):
        self.get(user, did)
        r = self.run("SELECT blob,name FROM versions WHERE doc=? AND blob<>'' AND moved=0 AND seq<=? ORDER BY seq DESC LIMIT 2", did, seq)
        if not r or not self.one("SELECT 1 FROM versions WHERE doc=? AND seq=? AND moved=0", did, seq):
            raise Err(404, "找不到這一版")
        return {"name": r[0]["name"], "text": self.read(user, r[0]["blob"]), "before": self.read(user, r[1]["blob"]) if len(r) > 1 else ""}

    def rename_version(self, user, did, seq, label):
        self.get(user, did)
        if not self.run("UPDATE versions SET label=? WHERE doc=? AND seq=? AND blob<>''", label, did, seq):
            raise Err(404, "找不到這一版")

    # ───── 分享 ─────
    @staticmethod
    def live(r):
        return bool(r["share"]) and (not r["share_until"] or r["share_until"] > time.time())

    def share(self, user, did, on=None, days="keep", edit=None):
        """days：None 不限期、數字＝幾天、keep＝不改期限；edit：拿到連結的人能不能提修改建議。"""
        with self.lock(user):
            r = self.get(user, did)
            if on is False:
                self.run("UPDATE docs SET share=NULL, share_until=NULL, share_edit=NULL WHERE id=?", did)
            elif on:
                if not r["head"]:
                    self.version(user, did)
                live = self.live(r)  # 過期的連結不復活
                until = (r["share_until"] if live else None) if days == "keep" else int(time.time()) + days * 86400 if days else None
                ed = (r["share_edit"] if live else 0) if edit is None else int(edit)
                self.run("UPDATE docs SET share=?, share_until=?, share_edit=? WHERE id=?", r["share"] if live else secrets.token_urlsafe(18), until, ed, did)
            r = self.get(user, did)
            return {"token": r["share"], "until": r["share_until"], "edit": bool(r["share_edit"])} if self.live(r) else {"token": None, "until": None, "edit": False}

    def by_token(self, token):
        r = self.one("SELECT * FROM docs WHERE share=? AND deleted IS NULL", token)
        v = r and self.live(r) and self.one("SELECT seq,name,blob,at FROM versions WHERE doc=? AND blob<>'' AND moved=0 ORDER BY seq DESC LIMIT 1", r["id"])
        if not v:
            raise Err(404, "這個分享連結已經收回或過期")
        return r, v

    def shared(self, token):
        r, v = self.by_token(token)
        return {"name": v["name"], "text": self.read(r["owner"], v["blob"]), "updated": v["at"], "edit": bool(r["share_edit"]), "seq": v["seq"]}

    # ───── 修改建議（像 git 的 merge request）─────
    def my_asks(self, user, token):
        r, _ = self.by_token(token)
        l = self.run("SELECT * FROM asks WHERE doc=? AND author=? ORDER BY id DESC LIMIT 5", r["id"], user)
        return {"own": r["owner"] == user, "asks": [{k: a[k] for k in ("state", "note", "reply", "at", *(("text", "seq") if a["state"] == "open" or a["state"] == "closed" and a["text"] != a["base"] and not a["branch"] else ()))} for a in l if r["owner"] != user]}

    def ask(self, user, token, seq, text, note, base=None, branch=None):
        """branch：從自己的分支送來的，底是分支上次和原文對齊時的內容，不一定剛好是某一版。"""
        r, _ = self.by_token(token)
        with self.lock(r["owner"]):
            r, _ = self.by_token(token)
            if not r["share_edit"]:
                raise Err(403, "這份文件沒有開放提出修改")
            if r["owner"] == user:
                raise Err(400, "這是你自己的文件，直接編輯就可以")
            v = type(seq) is int and self.one("SELECT blob FROM versions WHERE doc=? AND seq=? AND blob<>''", r["id"], seq)
            if not v:
                raise Err(400, "原本的版本已經不在了，請重新整理再改一次")
            old = self.one("SELECT branch,seq,base FROM asks WHERE doc=? AND author=? AND state='open'", r["id"], user)
            if branch and old and old["branch"] != branch:
                raise Err(409, "你另外有一份修改正在等作者看。先到分享連結撤回那一份，或等作者處理完再送")
            if base is None:  # 接著改已經送出的那份，底要跟原來一樣（從分支送來的，底不一定是某一版）
                base = old["base"] if old and old["seq"] == seq else self.read(r["owner"], v["blob"])
            if base == text:
                raise Err(400, "內容沒有任何修改")
            now = int(time.time())
            if not self.run("UPDATE asks SET branch=?, seq=?, base=?, text=?, note=?, at=? WHERE doc=? AND author=? AND state='open'", branch, seq, base, text, note, now, r["id"], user):
                if not self.run("INSERT INTO asks(branch,doc,author,seq,base,text,note,state,at) SELECT ?,?,?,?,?,?,?,'open',? WHERE (SELECT COUNT(*) FROM asks WHERE doc=? AND state='open')<?", branch, r["id"], user, seq, base, text, note, now, r["id"], MAX_ASKS):
                    raise Err(409, "這份文件的建議太多了，等作者處理完再送")
            self.lend(user, r["owner"], text)
            if r["owner"] == self.notify:
                try:
                    self.tell(r, user, note, now)
                except Exception as e:
                    print("通知沒留下:", e, flush=True)

    def tell(self, r, author, note, now):
        a = self.one("SELECT id, told FROM asks WHERE doc=? AND author=? AND state='open'", r["id"], author)
        f = self.outbox / f"{a['id']}.json"
        if a["told"] and not f.exists() and now - a["told"] < 3600:  # 已經寄過的，同一個人一小時內再改不重寄
            return
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps({"author": author, "name": r["name"], "note": note, "doc": r["id"], "at": now, "again": bool(a["told"]) and not f.exists()}, ensure_ascii=False))
        tmp.rename(f)
        self.run("UPDATE asks SET told=? WHERE id=?", now, a["id"])

    def end_ask(self, aid, state, reply=""):
        (self.outbox / f"{aid}.json").unlink(missing_ok=True)  # 還沒寄就處理完了，不用寄
        keep = "" if state == "closed" else ", base='', text=''"
        self.run(f"UPDATE asks SET state=?, reply=?, at=?{keep} WHERE id=? AND state IN ('open','closed')", state, reply, int(time.time()), aid)

    def unask(self, user, token):
        r, _ = self.by_token(token)
        a = self.one("SELECT id FROM asks WHERE doc=? AND author=? AND state='open'", r["id"], user)
        if not a:
            raise Err(404, "這個建議已經處理完了")
        self.end_ask(a["id"], "withdrawn")

    def count_asks(self, did):
        return self.one("SELECT COUNT(*) n FROM asks WHERE doc=? AND state='open'", did)["n"]

    def asks(self, user, did):
        self.get(user, did)
        return [dict(a) | {"mine": a["author"] == user} for a in self.run("SELECT id,author,note,state,reply,at,seq,merged FROM asks WHERE doc=? AND state<>'withdrawn' ORDER BY state<>'open', id DESC LIMIT 200", did)]

    def open_ask(self, user, did, aid, closed=False):
        """closed：沒採用的也可以拿出來看、改成合併。"""
        r = self.get(user, did)
        a = self.one("SELECT * FROM asks WHERE id=? AND doc=?", aid, did)
        if not a or a["state"] != "open" and not (closed and a["state"] == "closed"):
            raise Err(404, "這個建議已經處理完或被撤回了")
        if a["text"] == a["base"]:
            raise Err(410, "這是之前沒採用的建議，當時沒有留下內容")
        return r, a

    def view_ask(self, user, did, aid):
        """合併後會變怎樣：before 是現在的內容。撞到同一段時，改給看對方原本改了什麼。"""
        r, a = self.open_ask(user, did, aid, True)
        m = self.three(r["text"], a["base"], a["text"])
        return {"conflicts": m["conflicts"], "before": a["base"] if m["conflicts"] else r["text"], "text": a["text"] if m["conflicts"] else m["text"], "at": a["at"]}

    def close_ask(self, user, did, aid, reply):
        with self.lock(user):
            self.open_ask(user, did, aid)
            self.end_ask(aid, "closed", reply)

    def merge_ask(self, user, did, aid, at, prefer, reply):
        with self.lock(user):
            r, a = self.open_ask(user, did, aid, True)
            if a["at"] != at:
                raise Err(409, "對方剛剛又改了這個建議，請再看一次", stale=True)
            m = self.three(r["text"], a["base"], a["text"], prefer)
            if m["conflicts"]:
                return m
            if len(m["text"].encode()) > 2_000_000:
                raise Err(413, "合併後超過 2 MB，存不下")
            self.version(user, did)  # 先記住合併前的樣子
            self.run("UPDATE docs SET text=?, rev=rev+1, updated=? WHERE id=?", m["text"], int(time.time()), did)
            self.version(user, did, f"合併 {a['author'][:40]} 的建議")
            self.end_ask(aid, "merged", reply)
            top = self.top(did)
            self.run("UPDATE asks SET merged=? WHERE id=?", top, aid)
            if a["branch"]:  # 對方的分支：送來的內容已經在原文裡，下次就從這裡比
                self.run("UPDATE docs SET up_text=?, up_seq=? WHERE id=? AND up=?", a["text"], top, a["branch"], did)
            return {"conflicts": 0}

    # ───── 分支 ─────
    def top(self, did):
        return self.one("SELECT MAX(seq) n FROM versions WHERE doc=? AND blob<>'' AND moved=0", did)["n"]

    def branch(self, user, name, did=None, token=None):
        """從自己的文件或分享連結開一份分支，放進我的文件（自己的就放同一個資料夾）。"""
        folder = ""
        if token:
            p, v = self.by_token(token)
            if p["owner"] == user:
                did, token = p["id"], None
            else:  # 只能拿最後儲存的版本，草稿和草稿的檔名都不能給
                src, text, seq = v["name"], self.read(p["owner"], v["blob"]), v["seq"]
                self.lend(p["owner"], user, text)
        if did:
            with self.lock(user):
                self.version(user, did)
                p = self.get(user, did)
                src, text, seq, folder = p["name"], p["text"], self.top(did), p["folder"]
        n = self.save(user, None, name, text, None, True, f"從「{src[:40]}」開分支", folder)
        self.run("UPDATE docs SET up=?, up_token=?, up_name=?, up_seq=?, up_text=? WHERE id=?", p["id"], token, src, seq, text, n["id"])
        return n | {"of": src}

    def source(self, r):
        """分支的原文現在長怎樣；刪掉、連結收回或過期就是 None。"""
        p = r["up"] and self.one("SELECT * FROM docs WHERE id=? AND deleted IS NULL", r["up"])
        if not p:
            return None
        if not r["up_token"]:
            return {"doc": p, "name": p["name"], "blob": blob_id(p["text"].encode())} if p["owner"] == r["owner"] else None
        if p["share"] != r["up_token"] or not self.live(p):
            return None
        v = self.one("SELECT seq,name,blob FROM versions WHERE doc=? AND blob<>'' AND moved=0 ORDER BY seq DESC LIMIT 1", p["id"])
        return v and {"doc": p, "name": v["name"], "blob": v["blob"], "seq": v["seq"]}

    def up(self, user, did):
        """給畫面用：原文有沒有更新、分支有沒有還沒送回去的修改。"""
        r = self.get(user, did)
        if not r["up"]:
            return None
        s, base, own = self.source(r), blob_id(r["up_text"].encode()), not r["up_token"]
        a = None if own else self.one("SELECT state,reply,note,text FROM asks WHERE branch=? AND author=? AND state<>'withdrawn' ORDER BY id DESC LIMIT 1", did, user)
        return {"name": s["name"] if s else r["up_name"], "own": own, "live": bool(s), "id": r["up"] if own and s else None, "edit": own or bool(s and s["doc"]["share_edit"]),
                "behind": bool(s) and s["blob"] != base, "ahead": r["text"] != r["up_text"],
                "ask": a and {"state": a["state"], "reply": a["reply"], "note": a["note"], "same": a["text"] == r["text"]}}

    def need_source(self, r):
        s = self.source(r)
        if not s:
            raise Err(404, "原文已經刪除或停止分享了")
        return s

    def fits(self, text):
        if len(text.encode()) > 2_000_000:
            raise Err(413, "合併後超過 2 MB，存不下")

    def pull(self, user, did, rev=None, prefer=None, look=False):
        """把原文的新內容合進分支。look＝只看會變怎樣。"""
        with self.lock(user):
            r = self.get(user, did)
            s = self.need_source(r)
            p = s["doc"]
            if r["up_token"]:
                text, seq = self.read(p["owner"], s["blob"]), s["seq"]
                self.lend(p["owner"], user, text)
            else:
                if not look:
                    self.version(user, p["id"])
                text, seq = p["text"], self.top(p["id"])
            m = self.three(r["text"], r["up_text"], text, prefer)
            if look:
                return {"conflicts": m["conflicts"], "before": r["up_text"] if m["conflicts"] else r["text"], "text": text if m["conflicts"] else m["text"]}
            if r["rev"] != rev:
                raise Err(409, "這個分支在別的地方改過了，請再看一次", conflict=True)
            if m["conflicts"]:
                return m
            self.fits(m["text"])
            if m["text"] != r["text"]:
                self.version(user, did)
                self.run("UPDATE docs SET text=?, rev=rev+1, updated=? WHERE id=?", m["text"], int(time.time()), did)
                self.version(user, did, f"拉進「{s['name'][:40]}」的更新")
            self.run("UPDATE docs SET up_text=?, up_seq=?, up_name=? WHERE id=?", text, seq, s["name"], did)
            return {"conflicts": 0}

    def push(self, user, did, rev=None, prefer=None, note="", look=False):
        """把分支送回原文：自己的直接合併，別人的變成修改建議。"""
        r = self.get(user, did)
        s = self.need_source(r)
        if r["text"] == r["up_text"]:
            raise Err(400, "分支沒有新的修改")
        if not look and r["rev"] != rev:
            raise Err(409, "這個分支在別的地方改過了，請再看一次", conflict=True)
        if r["up_token"]:  # 不能拿著自己的鎖去等作者的鎖，兩個人互送會卡死
            if look:
                return {"conflicts": 0, "before": r["up_text"], "text": r["text"]}
            self.version(user, did)
            self.ask(user, r["up_token"], r["up_seq"], r["text"], note, r["up_text"], did)
            return {"conflicts": 0}
        with self.lock(user):
            r = self.get(user, did)
            p = self.need_source(r)["doc"]
            m = self.three(p["text"], r["up_text"], r["text"], prefer)
            if look:
                return {"conflicts": m["conflicts"], "before": r["up_text"] if m["conflicts"] else p["text"], "text": r["text"] if m["conflicts"] else m["text"]}
            if r["rev"] != rev:
                raise Err(409, "這個分支在別的地方改過了，請再看一次", conflict=True)
            if m["conflicts"]:
                return m
            self.fits(m["text"])
            now = int(time.time())
            self.version(user, did)
            self.version(user, p["id"])  # 先記住合併前的樣子
            self.run("UPDATE docs SET text=?, rev=rev+1, updated=? WHERE id=?", m["text"], now, p["id"])
            self.version(user, p["id"], f"合併分支「{r['name'][:40]}」")
            top = self.top(p["id"])
            self.run("INSERT INTO asks(doc,author,seq,base,text,note,state,at,merged,branch) VALUES(?,?,?,'','',?,'merged',?,?,?)", p["id"], user, r["up_seq"], r["name"], now, top, did)
            self.run("UPDATE docs SET up_text=?, up_seq=?, up_name=? WHERE id=?", r["text"], top, p["name"], did)
            return {"conflicts": 0, "id": p["id"]}

    def unpush(self, user, did):
        self.get(user, did)
        a = self.one("SELECT id FROM asks WHERE branch=? AND author=? AND state='open'", did, user)
        if not a:
            raise Err(404, "這個建議已經處理完了")
        self.end_ask(a["id"], "withdrawn")

    def branches(self, user, did):
        """分支圖用：自己開著、還有東西沒合併（或還沒合併過）的分支。"""
        self.get(user, did)
        return [{"id": r["id"], "name": r["name"], "seq": r["up_seq"], "at": r["updated"], "ahead": bool(r["ahead"])} for r in self.run(
            """SELECT id,name,up_seq,updated,text<>up_text ahead FROM docs WHERE up=? AND owner=? AND up_token IS NULL AND deleted IS NULL
               AND (text<>up_text OR NOT EXISTS(SELECT 1 FROM asks WHERE branch=docs.id)) ORDER BY updated DESC LIMIT 50""", did, user)]

    # ───── 背景：停筆 10 分鐘的草稿記成一版 ─────
    def sweep(self, now=None):
        for r in self.run("SELECT id,owner,text,head FROM docs WHERE deleted IS NULL AND updated<?", (now or time.time()) - IDLE):
            if r["head"] != blob_id(r["text"].encode()):
                try:
                    self.version(r["owner"], r["id"])
                except Exception as e:
                    print("自動記錄版本失敗:", e, flush=True)

    def tidy(self, now=None):
        old = {}  # 傳上來卻沒用到的圖，過一天就清掉
        for r in self.run("SELECT owner,id FROM pics WHERE saved=0 AND at<?", (now or time.time()) - 86400):
            old.setdefault(r["owner"], []).append(r["id"])
        for user, ids in old.items():
            self.drop_pics(user, ids)
        for d in self.repos.glob("*.git"):
            try:
                git("-C", str(d), "gc", "--auto", "-q")
            except Exception as e:
                print("git gc 失敗:", e, flush=True)
