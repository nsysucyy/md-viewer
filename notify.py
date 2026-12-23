#!/usr/bin/env python3
"""把網站放在 outbox/ 的「有人提出修改」合成一封信寄給管理員。由 on4g-md-notify.timer 執行。

網站程式碰不到寄信密碼，也決定不了寄給誰：outbox 裡只有文字，收件人固定讀 /etc/on4g-health.env 的 HEALTH_TO。
寄不出去就留著，下一次再寄。
"""
import html, json, os, re, smtplib, ssl, sys
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

E = os.environ.get
SITE = "https://md.onlte.com/"


def load(box):
    """→ [(檔名, 內容)]；格式不對的直接丟掉。"""
    out = []
    for n in sorted(x for x in os.listdir(box) if x.endswith(".json"))[:100]:
        try:
            with os.fdopen(os.open(n, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=box), "rb") as f:
                j = json.loads(f.read(20000))
            m = {k: re.sub(r"[\x00-\x1f\x7f]+", " ", str(j[k]))[:300] for k in ("author", "name", "note", "doc", "at")}
            if not re.fullmatch(r"[\w-]{16}", m["doc"]):
                raise ValueError("doc")
            out.append((n, m | {"again": bool(j.get("again"))}))
        except (OSError, ValueError, KeyError, TypeError) as e:
            print(f"{n}：讀不懂，丟掉（{type(e).__name__}）")
            os.unlink(n, dir_fd=box)
    return out


def compose(items):
    one = items[0]
    subject = f"{one['author']} 想修改「{one['name']}」" if len(items) == 1 else f"有 {len(items)} 個修改建議等你看"
    text, rows = [], []
    for m in items:
        url, what = SITE + "?doc=" + m["doc"], "又改了一次建議" if m["again"] else "提出修改"
        text.append(f"{m['author']} {what}：{m['name']}\n" + (f"說明：{m['note']}\n" if m["note"] else "") + f"看改了什麼：{url}\n")
        a, n, note = (html.escape(m[k]) for k in ("author", "name", "note"))
        rows.append(f'<div style="border-left:4px solid #1f7354;background:#eef6f2;padding:14px 18px;margin:0 0 14px">'
                    f'<div style="font-size:18px;font-weight:700">{n}</div><div style="margin:4px 0 0">{a} {what}</div>'
                    + (f'<div style="margin:6px 0 0;color:#52655c">「{note}」</div>' if note else "")
                    + f'<div style="margin:14px 0 2px"><a href="{url}" style="background:#c23325;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px;display:inline-block">看改了什麼</a></div></div>')
    tail = "你按「合併」之前，文件內容不會變。不想再收到，可以在分享視窗關掉「讓別人提出修改」。"
    body = ('<div style="max-width:560px;margin:0 auto;font:16px/1.6 \'Noto Sans TC\',\'PingFang TC\',\'Microsoft JhengHei\',sans-serif;color:#16211c">'
            f'<h1 style="font-size:20px;margin:0 0 14px">{html.escape(subject)}</h1>{"".join(rows)}<p style="font-size:14px;color:#52655c">{tail}</p></div>')
    return subject, "\n".join(text) + "\n" + tail + "\n", body


def send(subject, text, body):
    m = EmailMessage()
    m["Subject"], m["From"], m["To"] = subject, f"Markdown 瀏覽器 <{E('HEALTH_FROM', 'health@onlte.com')}>", E("HEALTH_TO", "admin@onlte.com")
    m["Date"], m["Message-ID"] = formatdate(localtime=True), make_msgid(domain="onlte.com")
    m.set_content(text)
    m.add_alternative(body, subtype="html")
    host, _, port = E("HEALTH_SMTP", "192.168.8.200:465").partition(":")
    ctx = ssl.create_default_context()
    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE  # 連自己這台的 Mailu，用 IP 連，憑證名稱對不上
    with smtplib.SMTP_SSL(host, int(port or 465), timeout=30, context=ctx) as s:
        if E("HEALTH_USER"):
            s.login(E("HEALTH_USER"), E("HEALTH_PASS", ""))
        s.send_message(m)


def run(path, send=send):
    try:
        box = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return 0
    try:
        items = load(box)
        if not items:
            return 0
        try:
            send(*compose([m for _, m in items]))
        except Exception as e:
            print("沒寄出去，下次再試：", type(e).__name__)
            return 1
        for n, _ in items:
            try:
                os.unlink(n, dir_fd=box)
            except FileNotFoundError:
                pass
        print(f"寄出 {len(items)} 個修改建議的通知")
        return 0
    finally:
        os.close(box)


if __name__ == "__main__":
    sys.exit(run("/var/lib/private/on4g-md/outbox"))
