#!/usr/bin/env python3
"""每天把一個帳號的文件（git 版本紀錄）推到私人 GitHub repo。由 on4g-md-backup.timer 執行。

環境變數（/etc/on4g-md-backup.env）：MD_BACKUP_OWNER 帳號、MD_BACKUP_REPO GitHub 的 owner/name
金鑰：systemd LoadCredential 的 key，只能寫這一個 repo。
"""
import os, subprocess, sys
from pathlib import Path

from store import ENV, Store

# https://api.github.com/meta 公布的主機金鑰
HOSTKEY = "github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl"
EMPTY = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"


def run(*args, env=None):
    return subprocess.run(["git", *args], capture_output=True, text=True, timeout=300, env=ENV | {"GIT_TERMINAL_PROMPT": "0"} | (env or {}))


def backup(repo, remote, env=None):
    """回傳做了什麼；不該推的時候丟 RuntimeError。"""
    g = ("-C", str(repo))
    if not repo.exists():
        return "還沒有任何文件"
    flag, ref = repo / "rebuilt", "refs/heads/main"  # rebuilt：永久刪除後重建過，歷史本來就會不一樣
    stamp = flag.stat().st_mtime_ns if flag.exists() else None
    if run(*g, "rev-parse", "-q", "--verify", ref).returncode:
        if not stamp:
            raise RuntimeError("版本紀錄是空的，不覆蓋備份")
        run(*g, "hash-object", "-t", "tree", "-w", "/dev/null")
        ref = run(*g, "-c", "user.name=md.onlte.com", "-c", "user.email=noreply@md.onlte.com", "commit-tree", EMPTY, "-m", "目前沒有文件").stdout.strip()
    r = run(*g, "push", "--porcelain", *(["--force"] if stamp else []), remote, ref + ":refs/heads/main", env=env)
    if r.returncode:
        why = "GitHub 上的歷史和這裡對不上，沒有覆蓋" if "non-fast-forward" in r.stdout or "fetch first" in r.stdout else (r.stderr or r.stdout)[-400:]
        raise RuntimeError("備份失敗：" + why)
    if stamp and flag.exists() and flag.stat().st_mtime_ns == stamp:
        flag.unlink()
    return "已是最新" if "[up to date]" in r.stdout else "已推上最新版本"


def main():
    owner, name = os.environ["MD_BACKUP_OWNER"], os.environ["MD_BACKUP_REPO"]
    if run("ls-remote", f"https://github.com/{name}.git").returncode == 0:
        raise RuntimeError(f"{name} 是公開的，不推。請先在 GitHub 改回私人")
    cred, tmp = Path(os.environ["CREDENTIALS_DIRECTORY"]), Path(os.environ.get("TMPDIR", "/tmp"))
    (tmp / "known_hosts").write_text(HOSTKEY + "\n")
    ssh = f"ssh -F /dev/null -i {cred}/key -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile={tmp}/known_hosts"
    print(backup(Store(os.environ["MD_DB"]).repo(owner), f"git@github.com:{name}.git", {"GIT_SSH_COMMAND": ssh}))


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as e:
        sys.exit(str(e))
