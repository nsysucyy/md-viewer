#!/usr/bin/env bash
# 部署到 NUC（需要 ssh nucroot）。只動 /opt/on4g-md 和 on4g-md.service，換版前先把文件資料庫備份到 /root/on4g-md-backup（留最近 10 份）。
set -euo pipefail
cd "$(dirname "$0")"
python3 test/test_serve.py
tar cz serve.py store.py backup.py notify.py public on4g-md.service on4g-md-backup.service on4g-md-backup.timer on4g-md-notify.service on4g-md-notify.timer | ssh nucroot '
set -e
if ss -ltnp | grep ":8007 " && ! systemctl is-active -q on4g-md; then echo "8007 已被別的程式使用，停止部署"; exit 1; fi
T=$(mktemp -d); tar xz -C $T --no-same-owner
mkdir -p /opt/on4g-md; rm -rf /opt/on4g-md.old; cp -a /opt/on4g-md /opt/on4g-md.old
rm -rf /opt/on4g-md/public; cp -r $T/serve.py $T/store.py $T/backup.py $T/notify.py $T/public /opt/on4g-md/; chmod -R a+rX /opt/on4g-md
install -m 644 $T/on4g-md*.service $T/on4g-md*.timer /etc/systemd/system/; rm -rf $T
B=/root/on4g-md-backup; D=/var/lib/private/on4g-md; mkdir -p -m 700 $B; systemctl stop on4g-md || true
if [ -f $D/md.sqlite ]; then (umask 077; tar czf $B/$(date +%Y%m%d-%H%M%S).tgz -C $D .); ls -1t $B/*.tgz | tail -n +11 | xargs -r rm --; fi
systemctl daemon-reload; systemctl enable -q on4g-md; systemctl restart on4g-md; sleep 2
curl -fsS http://192.168.8.200:8007/healthz; echo " on4g-md 正常"'
