# MoneyMaker Aviator

A real-time crash/multiplier betting game (Aviator-style) built around a **server-authoritative game engine**, a Django + Channels backend, and a React/Vite frontend. Payments use M-Pesa (Daraja STK Push) and all money is handled as `Decimal` in KES.

> The server is the single source of truth for balances, bets, cash-outs, multipliers and crash points. The frontend only renders outcomes, it never decides them.

**Author:** Steve Ongera, software developer specializing in Python, Java, React, asynchronous processing and software optimization.
**License:** Proprietary, all rights reserved. See [`COPYRIGHT.md`](./COPYRIGHT.md).

---

## Table of contents

1. [Features](#1-features)
2. [Architecture](#2-architecture)
3. [Tech stack](#3-tech-stack)
4. [Repository layout](#4-repository-layout)
5. [Game round lifecycle](#5-game-round-lifecycle)
6. [Provably-fair design](#6-provably-fair-design)
7. [API surface](#7-api-surface)
8. [WebSocket protocol](#8-websocket-protocol)
9. [Environment variables](#9-environment-variables)
10. [Running locally](#10-running-locally)
11. [Celery](#11-celery)
12. [Deploying with cPanel](#12-deploying-with-cpanel)
13. [Security notes](#13-security-notes)
14. [Legal and compliance](#14-legal-and-compliance)
15. [Troubleshooting](#15-troubleshooting)
16. [Status and roadmap](#16-status-and-roadmap)

---

## 1. Features

- Server-authoritative round engine: crash point committed before betting opens, multiplier computed from server time.
- Provably-fair crash points (HMAC-SHA256, seed hash published before the round, seed revealed after).
- Manual and automatic cash-out, with idempotent bet and cash-out requests (`request_id`).
- Wallet with a full transaction ledger (deposit, withdrawal, bet, win, refund).
- M-Pesa STK Push deposits and withdrawal requests.
- Live updates over WebSockets (rounds, multiplier, bets, cash-outs, wallet changes).
- JWT authentication with refresh tokens; WebSocket authentication via access token.
- Admin area: platform stats, users, transactions, round history, live round, engine pause/resume, two-step admin login with email OTP.
- Audit log of sensitive actions.

## 2. Architecture

| Concern | Owner |
|---|---|
| Round lifecycle, crash point, multiplier math | Game engine (`run_game_engine` process) |
| Deposits, withdrawals, balances, ledger | Wallet service (`wallet.py`) |
| Live round, multiplier, bet and cash-out events | Django Channels + Redis |
| Background jobs (reconciliation, cleanup) | Celery |
| Plane animation, particles, UI feedback | React animation layer |

Processes that run in production:

```text
1. Daphne           ASGI server: REST API + WebSockets
2. run_game_engine  Single game loop process (exactly ONE instance)
3. Celery worker    Background tasks
4. Celery beat      Scheduler (exactly ONE instance)
5. Redis            Channel layer + Celery broker
6. PostgreSQL       Durable financial state
```

> **Run exactly one `run_game_engine` instance.** Two engines would create duplicate rounds.

## 3. Tech stack

**Backend:** Python 3.11, Django, Django REST Framework, Django Channels, Daphne, Redis, PostgreSQL, SimpleJWT, Celery, `channels-redis`.

**Frontend:** React, Vite, JavaScript, React Router, Axios, native WebSocket API, Bootstrap Icons, custom CSS.

## 4. Repository layout

```text
moneymaker/
├── README.md
├── COPYRIGHT.md
├── .env.example
├── backend/
│   ├── manage.py
│   ├── requirements.txt
│   ├── config/
│   │   ├── __init__.py          # loads the Celery app
│   │   ├── celery.py
│   │   ├── settings.py
│   │   ├── urls.py
│   │   ├── asgi.py
│   │   └── wsgi.py
│   └── api/
│       ├── models.py
│       ├── serializers.py
│       ├── views.py
│       ├── urls.py
│       ├── consumers.py
│       ├── routing.py
│       ├── game_engine.py
│       ├── wallet.py
│       ├── fairness.py
│       ├── mpesa.py
│       ├── admin_permissions.py
│       ├── validators.py
│       ├── tasks.py
│       ├── management/commands/run_game_engine.py
│       └── migrations/
└── frontend/
    ├── index.html
    ├── package.json
    ├── services/api.js
    ├── context/        # AuthContext, WalletContext, GameContext
    ├── hooks/          # useWebSocket, useServerTime
    ├── components/
    ├── pages/
    └── style/main.css
```

## 5. Game round lifecycle

```text
WAITING → BETTING_OPEN → RUNNING → CRASHED → SETTLED → (next round)
```

- **BETTING_OPEN:** fixed countdown; crash point already committed (hashed) but not revealed.
- **RUNNING:** multiplier grows as `exp(growth_rate × elapsed)`; players may cash out; the server validates every cash-out against the live multiplier.
- **CRASHED:** no more cash-outs; server seed revealed; active bets become `LOST`.
- **SETTLED:** ledger finalized, round archived.

Admins can pause the engine. A paused round freezes at its current multiplier and resumes where it left off.

## 6. Provably-fair design

```text
server_seed (secret) + client_seed + nonce → HMAC-SHA256 → crash_multiplier
```

- `server_seed_hash`, `client_seed` and `nonce` are public before the round starts.
- `server_seed` is revealed only after the crash.
- Anyone can verify a round via `POST /api/v1/aviator/fairness/verify/`.

## 7. API surface

```text
POST   /api/v1/auth/register/
POST   /api/v1/auth/login/
POST   /api/v1/auth/token/refresh/
GET    /api/v1/me/

GET    /api/v1/wallet/
GET    /api/v1/wallet/transactions/
POST   /api/v1/deposit/initiate/
GET    /api/v1/deposit/status/<checkout_request_id>/
POST   /api/v1/withdrawal/initiate/

GET    /api/v1/aviator/current-round/
GET    /api/v1/aviator/history/
POST   /api/v1/aviator/bet/
POST   /api/v1/aviator/cashout/
GET    /api/v1/aviator/my-bets/
POST   /api/v1/aviator/fairness/verify/

WS     /ws/aviator/?token=<access_token>
```

Cash-out conflicts return HTTP 409 with `{"error": {"message": "...", "code": "..."}}`, where `code` is one of `bet_lost`, `bet_not_active`, `round_crashed`, `round_not_running`, `invalid_state`, `duplicate_request`.

## 8. WebSocket protocol

Server → client message types: `state.sync`, `round.started`, `round.running`, `multiplier.update`, `multiplier.frozen`, `round.crashed`, `round.settled`, `bet.confirmed`, `bet.rejected`, `cashout.success`, `cashout.failed`, `wallet.updated`, `engine.paused`, `engine.resumed`.

Client → server: `ping`, `state.request`.

The client reconnects with exponential backoff and refreshes an expiring access token before every connect, because an expired token makes the server reject the handshake.

## 9. Environment variables

Backend `.env`:

```env
SECRET_KEY=change-me
DEBUG=False
ALLOWED_HOSTS=yourdomain.com,api.yourdomain.com
CORS_ALLOWED_ORIGINS=https://yourdomain.com

DATABASE_URL=postgres://user:password@localhost:5432/moneymaker
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/1
CELERY_RESULT_BACKEND=redis://localhost:6379/2

AVIATOR_GROWTH_RATE=0.08
AVIATOR_BETTING_DURATION_SECONDS=10
AVIATOR_WAITING_DURATION_SECONDS=3

# M-Pesa (Daraja)
MPESA_ENV=production
MPESA_CONSUMER_KEY=
MPESA_CONSUMER_SECRET=
MPESA_SHORTCODE=
MPESA_PASSKEY=
MPESA_CALLBACK_URL=https://api.yourdomain.com/api/v1/deposit/callback/

# Email (admin OTP)
EMAIL_HOST=
EMAIL_PORT=587
EMAIL_HOST_USER=
EMAIL_HOST_PASSWORD=
DEFAULT_FROM_EMAIL=no-reply@yourdomain.com
```

Frontend `.env.production`:

```env
VITE_API_BASE_URL=https://api.yourdomain.com/api/v1
VITE_WS_URL=wss://api.yourdomain.com/ws/aviator/
```

Never commit real `.env` files.

## 10. Running locally

```bash
# Backend
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser

# Terminal 1: API + WebSockets
daphne -b 127.0.0.1 -p 8000 config.asgi:application

# Terminal 2: game engine
python manage.py run_game_engine

# Terminal 3 (optional): Celery
celery -A config worker -l info
celery -A config beat -l info

# Frontend
cd ../frontend
npm install
npm run dev
```

Redis and PostgreSQL must be running locally.

## 11. Celery

### 11.1 Wiring

`backend/config/celery.py`:

```python
import os
from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("moneymaker")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
```

`backend/config/__init__.py`:

```python
from .celery import app as celery_app

__all__ = ("celery_app",)
```

`settings.py`:

```python
CELERY_BROKER_URL = env("CELERY_BROKER_URL", default="redis://localhost:6379/1")
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", default="redis://localhost:6379/2")
CELERY_TASK_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TIMEZONE = "Africa/Nairobi"
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
CELERY_WORKER_MAX_TASKS_PER_CHILD = 200   # recycles workers, limits memory growth

CELERY_BEAT_SCHEDULE = {
    "reconcile-pending-deposits": {
        "task": "api.tasks.reconcile_pending_deposits",
        "schedule": 60.0,
    },
}
```

### 11.2 Good first tasks

- `reconcile_pending_deposits`: query M-Pesa for deposits stuck in `PENDING` and credit or fail them.
- Archiving or pruning old audit logs and OTP rows.
- Sending admin OTP and notification emails off the request thread.

Keep tasks idempotent. A deposit must never be credited twice, so credit through `WalletService` with a unique reference.

## 12. Deploying with cPanel

### 12.1 Read this first: what cPanel can and cannot run

MoneyMaker Aviator is not a plain WSGI app. It needs long-running processes and WebSockets.

| Component | Shared cPanel | VPS / dedicated with cPanel (root access) |
|---|---|---|
| Django REST API (WSGI) via *Setup Python App* | Works | Works |
| WebSockets (Daphne/ASGI) | Not supported by Passenger | Works |
| `run_game_engine` (always-on) | Unreliable (processes get killed) | Works (systemd) |
| Celery worker + beat (always-on) | Only via cron workaround | Works (systemd) |
| Redis | Usually not available | Works |

Because the live game depends on WebSockets, the game engine and Redis, **a VPS (with or without cPanel/WHM) is the proper target.** Choose one of these layouts:

- **Layout A, recommended:** VPS with root access. cPanel serves the static React build and, optionally, the domain/SSL/email. Daphne, the engine, Celery and Redis run as systemd services.
- **Layout B, split:** the React build on shared cPanel, and the whole backend on a small VPS. Point `VITE_API_BASE_URL` and `VITE_WS_URL` at the VPS.
- **Layout C, shared cPanel only:** you can host the REST API and the React frontend, and run Celery through cron. Real-time play will not work, because the engine and WebSockets cannot run reliably. Use this only for admin pages, a landing site or staging.

### 12.2 Step 1: Prepare the database

1. In cPanel open **PostgreSQL Databases** (or **MySQL Databases** if PostgreSQL is not offered; PostgreSQL is strongly preferred for `select_for_update()` row locking).
2. Create the database and user, then grant the user all privileges.
3. Put the credentials in `DATABASE_URL`.

> MySQL/MariaDB supports `select_for_update()` on InnoDB, but the project is designed and tested for PostgreSQL.

### 12.3 Step 2: Build and upload the frontend

On your computer:

```bash
cd frontend
npm install
npm run build
```

Upload the contents of `dist/` to `public_html/` using **File Manager** or FTP. Add an `.htaccess` for React Router in `public_html/`:

```apache
RewriteEngine On
RewriteBase /
RewriteRule ^index\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]
```

### 12.4 Step 3: Deploy the Django API through cPanel (Layouts A and C)

1. Upload the project to `/home/CPANELUSER/moneymaker/` (Git Version Control or File Manager).
2. Open **Setup Python App** and click **Create Application**:
   - Python version: 3.11 or newer
   - Application root: `moneymaker/backend`
   - Application URL: `api.yourdomain.com` (create the subdomain first)
   - Startup file: `passenger_wsgi.py`
   - Entry point: `application`
3. Create `backend/passenger_wsgi.py`:

```python
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from config.wsgi import application  # noqa: E402
```

4. In the app page, add your environment variables, then enter the virtualenv shown at the top of the page (copy its `source .../activate` command) in **Terminal** and run:

```bash
cd ~/moneymaker/backend
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
python manage.py createsuperuser
```

5. Set `STATIC_ROOT` to a folder served by the web server, for example `/home/CPANELUSER/public_html/api-static/`, and `STATIC_URL = "/api-static/"`.
6. Click **Restart** in Setup Python App after every deployment.
7. Issue SSL with **SSL/TLS Status** (AutoSSL) for `yourdomain.com` and `api.yourdomain.com`.

### 12.5 Step 4: Run the realtime stack as services (Layout A and B, needs root)

Install Redis:

```bash
# AlmaLinux / CloudLinux
sudo dnf install -y redis && sudo systemctl enable --now redis
# Ubuntu / Debian
sudo apt install -y redis-server && sudo systemctl enable --now redis-server
```

Create one systemd unit per process. Replace `CPANELUSER` and the paths.

`/etc/systemd/system/aviator-daphne.service`

```ini
[Unit]
Description=MoneyMaker Aviator ASGI (Daphne)
After=network.target redis.service

[Service]
User=CPANELUSER
WorkingDirectory=/home/CPANELUSER/moneymaker/backend
EnvironmentFile=/home/CPANELUSER/moneymaker/backend/.env
ExecStart=/home/CPANELUSER/virtualenv/moneymaker/backend/3.11/bin/daphne -b 127.0.0.1 -p 8001 config.asgi:application
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/aviator-engine.service`

```ini
[Unit]
Description=MoneyMaker Aviator game engine (single instance)
After=network.target redis.service aviator-daphne.service

[Service]
User=CPANELUSER
WorkingDirectory=/home/CPANELUSER/moneymaker/backend
EnvironmentFile=/home/CPANELUSER/moneymaker/backend/.env
ExecStart=/home/CPANELUSER/virtualenv/moneymaker/backend/3.11/bin/python manage.py run_game_engine
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/aviator-celery.service`

```ini
[Unit]
Description=MoneyMaker Aviator Celery worker
After=network.target redis.service

[Service]
User=CPANELUSER
WorkingDirectory=/home/CPANELUSER/moneymaker/backend
EnvironmentFile=/home/CPANELUSER/moneymaker/backend/.env
ExecStart=/home/CPANELUSER/virtualenv/moneymaker/backend/3.11/bin/celery -A config worker -l info --concurrency=2
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/aviator-beat.service`

```ini
[Unit]
Description=MoneyMaker Aviator Celery beat (single instance)
After=network.target redis.service

[Service]
User=CPANELUSER
WorkingDirectory=/home/CPANELUSER/moneymaker/backend
EnvironmentFile=/home/CPANELUSER/moneymaker/backend/.env
ExecStart=/home/CPANELUSER/virtualenv/moneymaker/backend/3.11/bin/celery -A config beat -l info
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Enable and start everything:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now aviator-daphne aviator-engine aviator-celery aviator-beat
sudo systemctl status aviator-engine
journalctl -u aviator-engine -f
```

### 12.6 Step 5: Proxy HTTP and WebSockets to Daphne

With Apache on cPanel/WHM, WebSocket proxying needs `mod_proxy` and `mod_proxy_wstunnel` (EasyApache 4 profile). Then add custom directives for the API subdomain (WHM → *Apache Configuration → Include Editor*, or a userdata include):

```apache
ProxyPreserveHost On
ProxyPass        /ws/ ws://127.0.0.1:8001/ws/
ProxyPassReverse /ws/ ws://127.0.0.1:8001/ws/
ProxyPass        /    http://127.0.0.1:8001/
ProxyPassReverse /    http://127.0.0.1:8001/
```

In this layout Daphne serves both REST and WebSockets, so you do not need the Passenger app from step 3 on the same hostname. Use one approach per hostname.

Rebuild Apache config and restart:

```bash
sudo /scripts/rebuildhttpdconf && sudo /scripts/restartsrv_httpd
```

Set `VITE_WS_URL=wss://api.yourdomain.com/ws/aviator/` and rebuild the frontend.

### 12.7 Celery on shared cPanel without root (Layout C workaround)

Shared hosting cannot keep a worker alive, and Redis is usually missing. A workable fallback is a database or filesystem broker plus cron:

1. Use a broker you can reach, such as a Redis service from a provider (Upstash, Redis Cloud) via `CELERY_BROKER_URL=rediss://...`, or `sqla+postgresql://...` through Kombu's SQLAlchemy transport.
2. In **Cron Jobs**, run a short-lived worker every minute, guarded by `flock` so runs never overlap:

```cron
* * * * * flock -n /tmp/aviator-celery.lock /home/CPANELUSER/virtualenv/moneymaker/backend/3.11/bin/celery -A config worker --beat --loglevel=warning --concurrency=1 --max-tasks-per-child=50 --time-limit=55 >> /home/CPANELUSER/logs/celery.log 2>&1
```

3. Create `/home/CPANELUSER/logs/` first.

Limits: tasks are delayed by up to a minute, and the host may kill the process. Do not rely on this path for anything money-critical. The game engine itself cannot run this way.

### 12.8 Deployment checklist

- [ ] `DEBUG=False`, strong `SECRET_KEY`, correct `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS`
- [ ] HTTPS everywhere, and `wss://` for WebSockets
- [ ] `python manage.py migrate` and `collectstatic` done
- [ ] Exactly one `run_game_engine` and one Celery beat
- [ ] Redis bound to localhost, with a password if it is network-reachable
- [ ] M-Pesa callback URL is public HTTPS and reachable by Safaricom
- [ ] Mock M-Pesa behaviour is disabled (it only runs when `DEBUG=True`; confirm `DEBUG=False`)
- [ ] Database backups scheduled (cPanel **Backup** or a `pg_dump` cron)
- [ ] Log rotation for `journalctl` and Celery logs
- [ ] Admin accounts use strong passwords and working email for OTP

### 12.9 Updating a live deployment

```bash
cd ~/moneymaker && git pull
source ~/virtualenv/moneymaker/backend/3.11/bin/activate
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
sudo systemctl restart aviator-daphne aviator-celery aviator-beat
# restart the engine between rounds, or after pausing it from the admin panel
sudo systemctl restart aviator-engine
```

Restarting the engine mid-round interrupts that round. Pause the engine in the admin panel and let the round settle first.

## 13. Security notes

- Crash points are never computed in React; client balance, multiplier and payout are never trusted.
- All money uses `Decimal`, never floats or JS `Number`.
- Cash-out and settlement run inside `transaction.atomic()` with `select_for_update()`.
- Every bet and cash-out carries a `request_id` for idempotency.
- Throttles on bet, cash-out and admin login/OTP endpoints.
- Keep the WebSocket token out of access logs where possible (it is passed in the query string); consider short-lived tickets for hardening.
- Validate the M-Pesa callback source and amount before crediting a wallet.

## 14. Legal and compliance

This software processes real-money wagers. Operating it commercially in Kenya generally requires a licence from the **Betting Control and Licensing Board (BCLB)** and compliance with applicable tax, anti-money-laundering, data-protection (Data Protection Act, 2019) and consumer-protection rules. Other jurisdictions have their own requirements. Get qualified legal advice before taking real money from players. Responsible-gambling controls (age verification, limits, self-exclusion) are the operator's responsibility.

## 15. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Rounds crash while the UI "keeps playing" | WebSocket dropped (expired token) | Use the updated `useWebSocket` that refreshes the token before reconnecting |
| `WebSocket REJECT` in logs | Expired or missing access token | Refresh the token; check the `?token=` parameter |
| Cash-out returns 409 | Round already crashed, or bet not active | Read the `code` in the response; resync from `/aviator/current-round/` |
| Two rounds start at once | Two engine instances running | Stop the extra `run_game_engine` process |
| Celery tasks never run | Broker unreachable or worker not running | Check `REDIS_URL`, `systemctl status aviator-celery` |
| WebSocket 400/404 behind Apache | `mod_proxy_wstunnel` missing | Enable it in EasyApache 4, rebuild Apache config |
| `SynchronousOnlyOperation` in the engine | ORM touched from async code | Wrap DB access in `sync_to_async` |

## 16. Status and roadmap

- [x] Architecture and README
- [x] Authentication (register, login, refresh, me)
- [x] Wallet engine and ledger
- [x] Aviator models
- [x] Provably-fair engine
- [x] Game round engine with pause/resume
- [x] Channels + Redis
- [x] WebSocket protocol
- [x] Betting and cash-out engines (idempotent, row-locked)
- [x] M-Pesa STK Push deposits and withdrawal requests
- [x] Admin panel (stats, users, transactions, rounds, live round, engine control)
- [x] React app, WebSocket integration and animation
- [ ] Persist paused time on `GameRound` so cash-out multipliers match the engine after a pause
- [ ] Celery tasks: deposit reconciliation, cleanup
- [ ] Full test suite (auth, wallet, betting, cash-out, engine, WebSocket) and security pass

---

## Author

**Steve Ongera**, software developer focused on Python, Java, React, asynchronous processing and software optimization.

© 2026 Steve Ongera. All rights reserved.