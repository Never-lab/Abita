<p align="center">
  <img src="public/icons/icon-512.png" alt="Logo Abita" width="96">
</p>

<h1 align="center">Abita</h1>

<p align="center"><strong>La casa, insieme.</strong></p>

<p align="center">
  Un'app open source e self-hosted per gestire la casa in famiglia: lista della spesa
  condivisa, dispensa intelligente, scansione dei codici a barre, controllo scadenze
  e task ricorrenti — in un'unica PWA responsive che funziona bene sia sul telefono
  al supermercato sia sul PC di casa.
</p>

<p align="center">
  <a href="https://github.com/Never-lab/Abita/actions/workflows/ci.yml"><img src="https://github.com/Never-lab/Abita/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="Licenza: MIT"></a>
  <img src="https://img.shields.io/badge/backend-PocketBase%200.40-1e6b52?style=flat-square" alt="Backend: PocketBase">
  <img src="https://img.shields.io/badge/frontend-React%2019-61dafb?style=flat-square" alt="Frontend: React 19">
  <img src="https://img.shields.io/badge/PWA-ready-1e6b52?style=flat-square" alt="PWA pronta">
  <img src="https://img.shields.io/badge/self--hosted-Docker-2496ed?style=flat-square" alt="Self-hosted con Docker">
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>Italiano</strong> · <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src="docs/screenshots/home-desktop.jpg" alt="Home di Abita su desktop" width="860">
</p>
<p align="center">
  <img src="docs/screenshots/mobile-login.png" alt="Login di Abita su telefono" width="230">
</p>

---

## Funzionalità

| | |
|---|---|
| 🛒 **Spesa condivisa in tempo reale** | Aggiungi da casa, spunta al supermercato: tutti vedono le modifiche subito. Prodotti abituali con un tap, raggruppamento per reparto, modelli di spesa settimanali e coda offline che si sincronizza al ritorno della rete. |
| 📦 **Dispensa e scadenze** | Quantità e scadenza facoltativa con avviso a 3 giorni, «Finito» che sposta il prodotto in spesa senza duplicati e «+ Dispensa» dai prodotti comprati. |
| 📷 **Scansione codice a barre** | Inquadra la confezione (o digita l'EAN): Open Food Facts compila in automatico nome, marca, quantità, foto e valori nutrizionali. I codici 2D GS1 portano anche la scadenza vera, quando è stampata. I prodotti assenti da Open Food Facts vengono ricordati in locale: alla scansione successiva ritrovi i dati che avevi inserito. |
| 🥗 **Copertura alimentare** | Ogni prodotto è classificato in un gruppo (verdura, frutta, cereali, proteine, latticini, grassi, dolci, bevande). I gruppi mancanti sono evidenziati: tocchi e finiscono in spesa. Con stima indicativa di kcal e proteine in dispensa dalle etichette. |
| ✅ **Task ricorrenti** | Differenziata, turni di pulizia, filtri, bollette: una tantum o ricorrenti (ogni N giorni, settimanali, mensili), assegnabili a un membro della famiglia. «Fatto» registra chi e quando, e la prossima scadenza riparte sempre dal completamento. |
| 🍽️ **Menu settimanale** | Griglia pranzo/cena di tutta la settimana con ingredienti per piatto: un tap manda quelli mancanti dritti in spesa. |
| 💶 **Spese comuni** | Registro di chi ha pagato cosa (bollette, spesa, casa…), totali mensili e saldi automatici: *«Marco deve a Sara 40 €»*. |
| 📁 **Contatti e documenti** | Idraulico, pediatra, elettricista con chiamata in un tap; garanzie, scontrini e contratti come allegati foto/PDF con allerta scadenza. |
| 🏠 **Home «Oggi»** | Task dovuti, prodotti in scadenza e spesa aperta in un colpo d'occhio, senza cercare schermata per schermata. |
| 📱 **Telefono e PC** | Su mobile: bottom-nav, bottoni grandi, una mano sola. Su desktop: sidebar e griglie a più colonne. PWA installabile. Interfaccia in italiano, inglese e spagnolo (dizionari YAML, scelti al primo avvio e cambiabili nelle impostazioni). |
| 🔒 **Privata per design** | Un solo servizio Docker, i dati in un unico volume SQLite, nessuna telemetria, nessun account oltre quelli familiari. Registrazione pubblica chiusa: solo utenti autenticati leggono e scrivono. |

<p align="center">
  <img src="docs/screenshots/shopping-desktop.jpg" alt="Lista della spesa condivisa" width="49%">
  <img src="docs/screenshots/pantry-desktop.jpg" alt="Dispensa con copertura alimentare" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/tasks-desktop.jpg" alt="Task ricorrenti" width="49%">
</p>

## Avvio rapido

Serve [Docker](https://docs.docker.com/get-docker/) (con Compose v2).

```bash
git clone https://github.com/Never-lab/Abita.git
cd Abita
docker compose up --build
```

Apri <http://localhost:8080> e accedi con l'account demo creato al primo avvio:

| Ruolo | Email | Password |
|---|---|---|
| Utente familiare (demo locale) | `famiglia@abita.local` | `Abita1234!` |
| Superuser PocketBase (`/_/`) | `admin@abita.local` | `Admin1234!` |

> ⚠️ Queste credenziali valgono **solo per la prima prova in locale**. Prima di
> qualsiasi deploy pubblico impostale tu con le variabili d'ambiente (vedi
> sotto) — il modo più semplice è copiare `.env.example` in `.env`.

Collezioni, reparti, prodotti abituali e dati di esempio vengono creati in
automatico a ogni avvio (`scripts/bootstrap.mjs`, idempotente). Ferma tutto con
`docker compose down` — i dati restano nel volume `abita_pb_data`
(`docker compose down -v` li cancella).

## Deploy

### Docker Compose (qualsiasi server, NAS, vecchio PC…)

Copia `.env.example` in `.env` e imposta password forti:

```bash
PB_ADMIN_EMAIL=tua@email.it
PB_ADMIN_PASSWORD=una-password-lunga-e-unica
FAMILY_EMAIL_1=adulto1@email.it
FAMILY_PASSWORD_1=unaltra-password-lunga
FAMILY_NAME_1=Nome
FAMILY_EMAIL_2=adulto2@email.it
FAMILY_PASSWORD_2=unaltra-password-lunga
FAMILY_NAME_2=Nome
SEED_DEMO=0
```

Poi `docker compose up -d --build`. Per usarla fuori dalla rete locale metti
HTTPS davanti (Caddy, Traefik, Cloudflare Tunnel, Tailscale…): la PWA è più
contenta, e la fotocamera per i barcode richiede un contesto sicuro.

### Railway

1. Forka/pusha questo repo sul tuo GitHub.
2. Railway → **New Project → Deploy from GitHub repo** (rileva da solo il
   `Dockerfile` multi-stage; se la root del repo non è questa cartella,
   imposta *Root Directory* su `abita`).
3. Aggiungi un **Volume** montato su **`/pb_data`** — ⚠️ senza volume, SQLite
   vive nel filesystem effimero del container e **perdi tutto a ogni redeploy**.
4. Imposta le variabili della tabella sotto (`SEED_DEMO=0`). Non impostare
   `PORT` a mano: lo fornisce Railway e l'entrypoint lo usa da solo.
   **Niente variabili a portata di mano?** Al primo avvio l'app genera un
   superuser PocketBase (credenziali nei log del servizio) e la pagina di
   login mostra il pulsante *Prima configurazione guidata* per creare gli
   account familiari dalla UI — poi copia quelle credenziali amministratore
   nelle variabili `PB_ADMIN_*`.
5. **Genera un dominio** (Settings → Networking): ottieni HTTPS gratis, che
   servono alla PWA e allo scanner.
6. Apri il dominio, accedi, installa la PWA su entrambi i telefoni.

### Backup

⚠️ **Il volume non è un backup.** Attiva i backup automatici in PocketBase
(`/_/` → Settings → Backups) e scarica una copia di tanto in tanto: è un
unico file con database e impostazioni. Conservalo al sicuro (vecchio PC, cloud).

## Configurazione

| Variabile | Obbligatoria | Descrizione |
|---|---|---|
| `PB_ADMIN_EMAIL` | ✅ | Superuser PocketBase (pannello admin), creato/aggiornato a ogni avvio. |
| `PB_ADMIN_PASSWORD` | ✅ | Password del superuser. |
| `FAMILY_EMAIL_1` / `FAMILY_PASSWORD_1` / `FAMILY_NAME_1` | ✅ | Primo account adulto (registrazione pubblica chiusa: gli account li crea il bootstrap). |
| `FAMILY_EMAIL_2` / `FAMILY_PASSWORD_2` / `FAMILY_NAME_2` | — | Secondo account adulto. |
| `SEED_DEMO` | — | `1` aggiunge dispensa/task di esempio (solo sviluppo locale, in produzione `0`). |
| `APP_PORT` | — | Porta host per Compose in locale (default `8080`). Su Railway `PORT` è fornita automaticamente. |
| `VITE_PB_URL` | — | Solo sviluppo: URL di PocketBase con `npm run dev`. |

## Barcode, nutrizione e scadenze — la versione onesta

- Un **EAN/UPC identifica il prodotto, non il lotto**: dentro non c'è nessuna
  data, per nessun prodotto. Il campo `expiration_date` di Open Food Facts è
  un valore storico inserito da un utente (per la Nutella è fermo al 12-2024),
  quindi Abita lo ignora di proposito.
- La scadenza automatica vera arriva solo dai **codici 2D GS1** (DataMatrix/QR
  con Application Identifier 17) quando la confezione li ha:
  `src/lib/gs1.ts` estrae GTIN e scadenza e li inserisce nel modulo.
- Negli altri casi ci sono i chip rapidi (*+7 giorni*, *+30 giorni*, *+6 mesi*,
  durata "tipica" per gruppo alimentare) da correggere con la data stampata
  sulla confezione.
- I totali kcal/proteine sono una **stima indicativa** dalle etichette
  (valori per 100g × quantità), non un consiglio medico. A Open Food Facts va
  solo il numero del prodotto: nessun dato personale lascia il tuo server.
- I dati prodotto sono di [Open Food Facts](https://openfoodfacts.org/),
  licenza ODbL / CC BY-SA.

## Architettura

```text
Telefono / browser desktop (PWA installabile)
        │  HTTPS
        ▼
┌──────────────────────────────────────────────┐
│  Un unico servizio Docker (Railway / host)   │
│  PocketBase serve:                           │
│    ├─ API REST + Realtime (SSE)              │
│    ├─ Auth (2 utenti familiari, iscrizioni   │
│    │    chiuse)                              │
│    └─ la PWA compilata da pb_public          │
│  Volume /pb_data → SQLite + backup           │
└──────────────────────────────────────────────┘
        ▲
        └── API Open Food Facts (solo ricerche barcode, lato client)
```

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 4, React Router,
  TanStack Query, `vite-plugin-pwa` (cache dell'app + coda offline sulla spesa),
  ZXing caricato solo quando si apre lo scanner.
- **Backend:** PocketBase 0.40.6 (versione fissata nel `Dockerfile`):
  collezioni, regole API ("solo utenti familiari autenticati") e realtime;
  `scripts/bootstrap.mjs` crea e aggiorna lo schema in modo idempotente.
- **Immagine:** build multi-stage (Node 24 → bundle statico copiato in
  `pb_public`; runtime Alpine con binario PocketBase + Node per il bootstrap).

## Sviluppo

Con il backend attivo via Docker (`docker compose up -d`):

```bash
npm install
npm run dev        # http://localhost:5173 (.env.development punta alla :8080)
npm run lint       # oxlint
npm run build      # type-check + build di produzione + service worker
node scripts/smoke-test.mjs   # test end-to-end API + realtime (server attivo)
```

Lo smoke test copre health check, blocco degli anonimi, login, CRUD di
spesa/dispensa/task (inclusi i campi barcode/nutrienti) e un giro completo di
realtime tra due client. La CI esegue lint, build, build Docker e questo smoke
test a ogni push e pull request.

## Roadmap

- [x] Menu settimanale → ingredienti mancanti in spesa
- [x] Registro spese comuni con totali mensili e saldi
- [x] Contatti e documenti (numeri utili, foto di garanzie)
- [ ] Promemoria push per task dovuti e prodotti in scadenza

## Contribuire

Issue e pull request sono benvenute. Prima di inviare: `npm run lint`,
`npm run build` e smoke test con lo stack attivo. Per modifiche più grandi di
un piccolo fix, apri prima un'issue per discutere l'ambito.

## Licenza

MIT — vedi [LICENSE](LICENSE). Informazioni e foto dei prodotti da
[Open Food Facts](https://openfoodfacts.org/), con licenza ODbL / CC BY-SA.

---

<p align="center">Fatto per le famiglie, self-hosted per design. 🏠</p>
