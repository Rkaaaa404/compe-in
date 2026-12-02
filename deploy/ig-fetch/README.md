# ig-fetch worker (Oracle VM)

Small service that reads a public Instagram post (full caption and every carousel
image URL) for the Telegram import. Next.js (`/api/internal/telegram-extract`)
calls it with `Authorization: Bearer $IG_FETCH_SECRET`.

- Python stdlib HTTP server + [instaloader](https://instaloader.github.io/), loopback `127.0.0.1:8790`
- systemd unit with `MemoryMax=256M`, `CPUQuota=50%` so the VM's other apps stay unaffected
- Caddy site `compe-worker.rkaaaa.my.id` (TLS, 4 KB body limit, only `/fetch` and `/health`)
- One Instagram request at a time, 3 s apart, 1 h cache per post

## Deploy

```bash
scp server.py compe-ig-fetch.service Caddyfile.snippet ubuntu@<vm>:/tmp/
ssh ubuntu@<vm>
sudo useradd --system --home /opt/compe-ig-fetch --shell /usr/sbin/nologin igfetch
sudo mkdir -p /opt/compe-ig-fetch/state && sudo cp /tmp/server.py /opt/compe-ig-fetch/
sudo apt-get install -y python3-venv
sudo python3 -m venv /opt/compe-ig-fetch/venv
sudo /opt/compe-ig-fetch/venv/bin/pip install instaloader
sudo chown -R igfetch:igfetch /opt/compe-ig-fetch
echo "IG_FETCH_SECRET=$(openssl rand -hex 32)" | sudo tee /etc/compe-ig-fetch.env >/dev/null
sudo chmod 600 /etc/compe-ig-fetch.env
sudo cp /tmp/compe-ig-fetch.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now compe-ig-fetch
# Caddy: append the snippet, validate, then reload
sudo sh -c 'cat /tmp/Caddyfile.snippet >> /etc/caddy/Caddyfile'
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

DNS: `A compe-worker.rkaaaa.my.id -> <vm ip>` (must exist before Caddy can get a certificate).

Vercel env: `IG_FETCH_URL=https://compe-worker.rkaaaa.my.id/fetch`, `IG_FETCH_SECRET=<same secret>`.

## Optional: Instagram session

Instagram often blocks anonymous requests from datacenter IPs. With a spare
account, create a session file and point the service at it:

```bash
sudo -u igfetch /opt/compe-ig-fetch/venv/bin/instaloader --login <spare-user> \
  --sessionfile /opt/compe-ig-fetch/state/session
# then add to /etc/compe-ig-fetch.env:
#   IG_SESSION_USER=<spare-user>
#   IG_SESSION_FILE=/opt/compe-ig-fetch/state/session
sudo systemctl restart compe-ig-fetch
```

Without a session the worker still tries; when Instagram refuses, the bot asks
for screenshots instead.

## Check

```bash
curl -s https://compe-worker.rkaaaa.my.id/health
curl -s -X POST https://compe-worker.rkaaaa.my.id/fetch \
  -H "Authorization: Bearer $IG_FETCH_SECRET" -H 'Content-Type: application/json' \
  -d '{"url":"https://www.instagram.com/p/<shortcode>/"}'
journalctl -u compe-ig-fetch -n 50
```
