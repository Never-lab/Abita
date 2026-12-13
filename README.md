<p align="center">
  <img src="public/icons/icon-512.png" alt="Abita logo" width="96">
</p>

<h1 align="center">Abita</h1>

<p align="center"><strong>La casa, insieme.</strong> — your home, together.</p>

<p align="center">
  A self-hosted, open-source home manager for families: shared shopping, smart pantry,
  barcode scanning, expiry tracking and recurring tasks — in one responsive web app
  that works as well on a phone in the supermarket as on the kitchen desktop.
</p>

<p align="center">
  <a href="https://github.com/Never-lab/Abita/actions/workflows/ci.yml"><img src="https://github.com/Never-lab/Abita/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/backend-PocketBase%200.40-1e6b52?style=flat-square" alt="Backend: PocketBase">
  <img src="https://img.shields.io/badge/frontend-React%2019-61dafb?style=flat-square" alt="Frontend: React 19">
  <img src="https://img.shields.io/badge/PWA-ready-1e6b52?style=flat-square" alt="PWA ready">
  <img src="https://img.shields.io/badge/self--hosted-Docker-2496ed?style=flat-square" alt="Self-hosted with Docker">
</p>

<p align="center">
  <strong>English</strong> · <a href="README.it.md">Italiano</a> · <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src="docs/screenshots/home-desktop.jpg" alt="Abita dashboard on desktop" width="860">
</p>
<p align="center">
  <img src="docs/screenshots/mobile-login.png" alt="Abita login on phone" width="230">
</p>

---

## Features

| | |
|---|---|
| 🛒 **Real-time shared shopping** | Add items from home, check them off at the store — everyone sees changes instantly. Frequent items in one tap, supermarket-aisle grouping, weekly list templates, and an offline queue that syncs when the signal returns. |
| 📦 **Pantry & expiry tracking** | Quantities, optional expiry dates with 3-day warnings, one-tap *Finished* that moves the item to the shopping list (without duplicates) and *+ Pantry* from bought items. |
| 📷 **Barcode scanning** | Point the camera at the package (or type the EAN): Open Food Facts fills in name, brand, quantity, photo and nutrition facts automatically. GS1 2D codes also provide the real expiry date when printed on the pack. Products missing from Open Food Facts are remembered locally: scan the same pack again and your saved data comes back. |
| 🥗 **Food-group coverage** | Every product is classified (vegetables, fruit, cereals, protein, dairy, fats, sweets, drinks). Missing groups are highlighted — tap one and it lands in the shopping list — with an indicative kcal/protein estimate of your stocks from label data. |
| ✅ **Recurring tasks** | Bins, cleaning rota, filter changes, bills: one-off or recurring (every N days, weekly, monthly), assignable to a family member. *Done* records who and when, and the next due date always restarts from the completion day. |
| 🍽️ **Weekly menu** | Lunch/dinner grid for the whole week with per-dish ingredients: one tap sends the missing ingredients straight to the shopping list. |
| 💶 **Shared expenses** | Log who paid what (bills, shopping, home…), monthly totals and automatic settlements: *Sam owes Alex €40*. |
| 📁 **Contacts & documents** | Plumber, pediatrician, electrician with one-tap calling; warranties, receipts and contracts as photo/PDF attachments with expiry alerts. |
| 🏠 **Today dashboard** | Due tasks, products expiring soon and the open shopping list in a single glance — no digging through screens. |
| 📱 **Phone & desktop** | Bottom navigation on mobile, sidebar and multi-column grids on desktop. Installable PWA, big touch targets. Interface in Italian, English and Spanish (YAML dictionaries, chosen at first launch and switchable in Settings). |
| 🔒 **Private by design** | One Docker service, your data in one SQLite volume, no telemetry, no accounts except the family's. Public registration is closed; only authenticated users can read or write. |

<p align="center">
  <img src="docs/screenshots/shopping-desktop.jpg" alt="Shared shopping list" width="49%">
  <img src="docs/screenshots/pantry-desktop.jpg" alt="Pantry with food-group coverage" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/tasks-desktop.jpg" alt="Recurring tasks" width="49%">
</p>

## Quick start

Requirements: [Docker](https://docs.docker.com/get-docker/) (with Compose v2).

```bash
git clone https://github.com/Never-lab/Abita.git
cd Abita
docker compose up --build
```

Open <http://localhost:8080> and sign in with the demo account created on first boot:

| Name | Role | Email | Password |
|---|---|---|---|
| Mario | Family admin (local demo) | `famiglia@abita.local` | `Abita1234!` |
| Nicholas | Family user (local demo) | `nicholas@abita.local` | `Abita2345!` |
| — | PocketBase superuser (`/_/`) | `admin@abita.local` | `Admin1234!` |

> ⚠️ These credentials are **only for the first local run**. Before any public
> deployment, set your own via environment variables (see below) — copying
> `.env.example` to `.env` in the project folder is the easiest way.

Collections, supermarket categories, frequent items and sample data are created
automatically and idempotently on every boot (`scripts/bootstrap.mjs`).
Stop with `docker compose down` — data stays in the `abita_pb_data` volume
(`docker compose down -v` deletes it).

## Deployment

### Docker Compose (any server, NAS, old PC…)

Same image as local dev. Set strong secrets in a `.env` file next to
`docker-compose.yml`:

```bash
PB_ADMIN_EMAIL=you@example.com
PB_ADMIN_PASSWORD=a-long-unique-password
FAMILY_EMAIL_1=adult1@example.com
FAMILY_PASSWORD_1=another-long-password
FAMILY_NAME_1=Alex
FAMILY_EMAIL_2=adult2@example.com
FAMILY_PASSWORD_2=another-long-password
FAMILY_NAME_2=Sam
SEED_DEMO=0
```

Then `docker compose up -d --build`. For use outside your LAN, terminate HTTPS
in front of it (Caddy, Traefik, Cloudflare Tunnel, Tailscale…) — the PWA is
also *much* happier on HTTPS (camera access for barcode scanning requires a
secure context).

### Railway

1. Push/fork this repo to your GitHub account.
2. Railway → **New Project → Deploy from GitHub repo** (it detects the
   multi-stage `Dockerfile`; if the repo root is not this folder, set
   *Root Directory* to `abita`).
3. Add a **Volume** mounted at **`/pb_data`** — ⚠️ without it, SQLite lives in
   the ephemeral container filesystem and **all data is lost on every redeploy**.
4. Set the variables from the table below (`SEED_DEMO=0`). Don't set `PORT` by
   hand: Railway provides it and the entrypoint uses it automatically.
   **No variables handy?** On first boot the app generates a PocketBase
   superuser (credentials in the service logs) and the login page shows a
   *Guided first-time setup* button to create the family accounts from the UI —
   afterwards, copy those admin credentials into the `PB_ADMIN_*` variables.
5. **Generate a domain** (Settings → Networking): you get HTTPS for free, which
   the PWA and the camera scanner need.
6. Open the domain, sign in, install the PWA on both phones.

### Backups

⚠️ **The volume is not a backup.** Enable scheduled backups in PocketBase
(`/_/` → Settings → Backups) and download a copy regularly: it's a single file
containing database and settings. Keep it somewhere safe (old PC, cloud storage).

## Configuration

| Variable | Required | Description |
|---|---|---|
| `PB_ADMIN_EMAIL` | ✅ | PocketBase superuser (admin panel). Created/updated at every boot from this value. |
| `PB_ADMIN_PASSWORD` | ✅ | Superuser password. |
| `FAMILY_EMAIL_1` / `FAMILY_PASSWORD_1` / `FAMILY_NAME_1` | ✅ | First adult account (public registration is closed; accounts are created by the bootstrap). |
| `FAMILY_EMAIL_2` / `FAMILY_PASSWORD_2` / `FAMILY_NAME_2` | — | Second adult account. |
| `SEED_DEMO` | — | `1` adds sample pantry/tasks (local dev only, keep `0` in production). |
| `APP_PORT` | — | Host port for local Compose (default `8080`). On Railway, `PORT` is provided automatically. |
| `VITE_PB_URL` | — | Dev only: PocketBase URL when running `npm run dev` against a containerized backend. |

## Barcode, nutrition & expiry dates — the honest version

- A plain **EAN/UPC identifies the product, not the lot**: there is no expiry
  date inside it, for any product. Open Food Facts' own `expiration_date`
  field is a stale, crowd-sourced value (for Nutella it still says 12-2024),
  so Abita deliberately ignores it.
- Automatic expiry comes only from **GS1 2D codes** (DataMatrix/QR with
  Application Identifier 17) when the package prints one:
  `src/lib/gs1.ts` extracts GTIN + expiry and pre-fills the form.
- Otherwise, quick chips (*+7 days*, *+30 days*, *+6 months*, …) set a typical
  shelf life by food group in one tap — always to be corrected against the
  date printed on the pack.
- Nutrition totals are an **indicative estimate** from label values
  (per-100g × quantity), not medical advice. Only the barcode number is sent
  to Open Food Facts; no personal data leaves your server.
- Product data is provided by [Open Food Facts](https://openfoodfacts.org/)
  under the ODbL / CC BY-SA license.

## Architecture

```text
Phone / desktop browser (installable PWA)
        │  HTTPS
        ▼
┌──────────────────────────────────────────────┐
│  One Docker service (Railway / any host)     │
│  PocketBase serves:                          │
│    ├─ REST API + Realtime (SSE)              │
│    ├─ Auth (2 family users, closed signup)   │
│    └─ the built PWA from pb_public           │
│  Volume /pb_data → SQLite + backups          │
└──────────────────────────────────────────────┘
        ▲
        └── Open Food Facts API (barcode lookups only, from the client)
```

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 4, React Router,
  TanStack Query, `vite-plugin-pwa` (app-shell cache + offline mutation queue
  for the shopping list), ZXing lazy-loaded only when the scanner opens.
- **Backend:** PocketBase 0.40.6 (pinned in the `Dockerfile`) — collections,
  API rules ("authenticated family users only") and realtime live there;
  `scripts/bootstrap.mjs` creates and migrates the schema idempotently.
- **Images:** multi-stage build (Node 24 → static bundle copied into
  `pb_public`; Alpine runtime with the PocketBase binary + Node for bootstrap).

## Development

With the backend running via Docker (`docker compose up -d`):

```bash
npm install
npm run dev        # http://localhost:5173 (.env.development points to :8080)
npm run lint       # oxlint
npm run build      # type-check + production build + service worker
node scripts/smoke-test.mjs   # end-to-end API + realtime checks (server must be up)
```

The smoke test covers the health endpoint, anonymous access denial, login,
shopping/pantry/task CRUD (including the barcode/nutrition fields) and a real
realtime round-trip between two clients. CI runs lint, build, the Docker image
build and this smoke test on every push and pull request.

## Roadmap

- [x] Weekly meal planner → missing ingredients to the shopping list
- [x] Shared expenses ledger with monthly totals and balances
- [x] Contacts & documents (utility numbers, warranty photos)
- [ ] Push reminders for due tasks and expiring products

## Contributing

Issues and pull requests are welcome. Please run `npm run lint`,
`npm run build` and the smoke test (with the stack up) before submitting.
For anything larger than a small fix, open an issue first to discuss scope.

## License

MIT — see [LICENSE](LICENSE). Product information and photos via
[Open Food Facts](https://openfoodfacts.org/), used under ODbL / CC BY-SA.

---

<p align="center">Made for families, self-hosted by design. 🏠</p>
