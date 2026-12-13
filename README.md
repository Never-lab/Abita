# Abita — Gestione familiare

**Abita** (dal verbo *abitare*: "vivi qui") è una PWA mobile-first per la gestione domestica di **2 adulti**: lista della spesa
condivisa in tempo reale, dispensa con scadenze, task ricorrenti e una home
«Oggi» che riassume tutto.

- **Frontend:** React + TypeScript + Vite + Tailwind CSS (PWA installabile)
- **Backend:** PocketBase (API REST, Realtime, Auth, file statici) — un solo
  servizio Docker serve app e API sullo stesso dominio
- **Deploy:** Railway (1 servizio + 1 volume) oppure Docker in locale

## Moduli MVP

| Schermata | Cosa fa |
|---|---|
| **Oggi** | Task dovuti/in ritardo, prodotti in scadenza ≤3 giorni, spesa aperta |
| **Spesa** | Aggiunta rapida con autocompletamento, prodotti abituali con un tap, gruppi per reparto, template settimanali, realtime, offline con coda di sincronizzazione |
| **Dispensa** | Prodotti in casa con quantità e scadenza, badge di allerta, «Finito» → va in spesa senza duplicati, «+ Dispensa» dalla spesa. **Scansione barcode** con fotocamera (o codice digitato) e ricerca su Open Food Facts: nome, marca, quantità, foto e valori nutrizionali precompilati. Pannello **Copertura alimentare**: gruppi presenti/mancanti — toccando un gruppo mancante finisce in spesa — e stima indicativa di kcal/proteine in dispensa dalle etichette |
| **Task** | Ricorrenti (una tantum, ogni N giorni, settimanale, mensile) con assegnatario; «Fatto» registra chi/quando e ricalcola la prossima scadenza dal giorno del completamento |
| **Altro** | Account, installazione PWA, backup — Menu/Spese/Documenti sono in Fase 2 |

Accesso: solo i 2 account familiari (email + password). La registrazione
pubblica è **chiusa** — gli account li crea il bootstrap, nessuno dall'esterno
può registrarsi. Le collezioni accettano solo utenti autenticati.

### Barcode e nutrizione (Dispensa)

- **Scansiona** apre la fotocamera (libreria ZXing, caricata solo quando serve)
  e legge EAN/UPC; in alternativa si digita il codice a mano. La fotocamera
  richiede un contesto sicuro: `localhost` va bene, da telefono serve il
  dominio **HTTPS** (quello di Railway) — su HTTP in LAN il browser la blocca
  e resta disponibile l'inserimento manuale.
- Il codice viene cercato su **Open Food Facts** (API pubblica gratuita, vedi
  `src/lib/barcode.ts`): nome in italiano, marca, quantità, foto e nutrienti
  per 100g compilano il modulo. In dispensa si salvano anche `barcode`,
  `brand`, `food_group`, `image_url` e `nutriments` (JSON). Se il prodotto non
  esiste su Open Food Facts, i dati si inseriscono a mano e il codice viene
  comunque salvato.
- **Scadenza**: un EAN normale non la contiene (identifica solo il prodotto,
  stessa data per tutti i lotti) e il campo `expiration_date` di Open Food
  Facts è un valore storico di un contributor (per la Nutella è fermo al
  12-2024), quindi non va mai usato come scadenza. Automatica arriva solo
  dai codici 2D GS1 con Application Identifier 17, se la confezione li ha:
  il parser in `src/lib/gs1.ts` estrae GTIN e scadenza e li inserisce nel
  modulo. In tutti gli altri casi restano i chip rapidi (+7 giorni, +30,
  +6 mesi, durata "tipica" per gruppo alimentare) da correggere con la data
  stampata sulla confezione.
- Il gruppo alimentare (Verdura, Frutta, Cereali, Proteine, Latticini, Grassi
  e oli, Dolci, Bevande) è dedotto dai tag Open Food Facts o dalle parole
  chiave del nome (`src/lib/nutrition.ts`). La card «Copertura alimentare»
  mostra i gruppi presenti e quelli mancanti: toccando un gruppo mancante,
  il suggerimento (es. «Verdura fresca») finisce nella lista della spesa.
- I totali kcal/proteine sono una **stima indicativa** dalle etichette
  (valori per 100g × quantità dei prodotti che li hanno), non un consiglio
  medico. Al codice a barre viene inviato solo il numero del prodotto:
  nessun dato personale lascia questo server verso Open Food Facts.

## Avvio locale (Docker, consigliato)

Serve Docker Desktop. Dalla cartella del progetto:

```bash
docker compose up --build
```

Poi apri <http://localhost:8080> e accedi con l'utente creato dal bootstrap:

| Ruolo | Email | Password |
|---|---|---|
| Utente familiare (demo locale) | `famiglia@abita.local` | `Abita1234!` |
| Superuser PocketBase (`http://localhost:8080/_/`) | `admin@abita.local` | `Admin1234!` |

Le collezioni, i reparti e i prodotti abituali vengono creati automaticamente
al primo avvio (`scripts/bootstrap.mjs`, idempotente a ogni riavvio).
`SEED_DEMO=1` in locale aggiunge dispensa/task di esempio: in produzione va
impostato a `0`.

Per fermare tutto: `docker compose down` (i dati restano nel volume
`abita_pb_data`; `docker compose down -v` li cancella).

### Credenziali diverse in locale

Copia `.env.example` in `.env` e cambia email/password, poi riavvia con
`docker compose up -d`. Le password di demo qui sopra sono **solo per la
prima prova locale**: non usarle mai su un deploy pubblico.

## Sviluppo frontend

Con PocketBase in esecuzione su `localhost:8080` (da `docker compose up`):

```bash
npm install
npm run dev        # http://localhost:5173 (VITE_PB_URL già in .env.development)
```

In produzione la PWA e PocketBase condividono il dominio, quindi l'URL API
non serve configurarlo (`src/lib/pb.ts` usa `window.location.origin`).

```bash
npm run build      # type-check + build + service worker PWA
npm run lint       # oxlint
node scripts/smoke-test.mjs   # test end-to-end API + Realtime (server deve girare)
```

Lo smoke test verifica: health, blocco anonimi, login (giusto/sbagliato),
CRUD spesa/dispensa/task e la **ricezione realtime di una modifica fatta da
un secondo client**.

## Deploy su Railway

1. **Metti il repo su GitHub** (la cartella `abita/` deve essere la root
   del repo, oppure imposta *Root Directory* su `abita` nelle impostazioni
   del servizio Railway).
2. Su Railway: **New Project → Deploy from GitHub repo** → seleziona il repo.
   Railway rileva il `Dockerfile` e costruisce l'immagine (nessun Nixpacks
   Node separato: il Dockerfile è multi-stage e tutto-in-uno).
3. **Aggiungi un volume** al servizio con mount path **`/pb_data`**.
   ⚠️ Senza volume, SQLite vive nel filesystem effimero del container e
   **perdi tutti i dati a ogni redeploy**.
4. **Imposta le variabili** (Settings → Variables). Non impostare `PORT`
   a mano: lo fornisce Railway, l'entrypoint lo usa da solo.

   | Variabile | Valore |
   |---|---|
   | `PB_ADMIN_EMAIL` | email superuser, es. `tu@esempio.it` |
   | `PB_ADMIN_PASSWORD` | password lunga e diversa da tutto il resto |
   | `FAMILY_EMAIL_1` / `FAMILY_PASSWORD_1` / `FAMILY_NAME_1` | primo adulto |
   | `FAMILY_EMAIL_2` / `FAMILY_PASSWORD_2` / `FAMILY_NAME_2` | secondo adulto (facoltativo) |
   | `SEED_DEMO` | `0` |
5. **Genera un dominio pubblico** (Settings → Networking → Generate Domain):
   ottieni l'HTTPS automatico, necessario per la PWA e per usarla dal telefono.
6. Apri il dominio, accedi con `FAMILY_EMAIL_1`, installa la PWA su entrambi
   i telefoni (Android: «Installa app»; iPhone: Condividi → «Aggiungi a Home»).

Al primo avvio il bootstrap crea collezioni, reparti, prodotti abituali e i
due account. Ai riavvii successivi è idempotente (salta ciò che esiste) e
riallinea la password del superuser a `PB_ADMIN_PASSWORD`.

### Backup

⚠️ **Il volume non è un backup.** In PocketBase (`/_/` → Settings → Backups)
attiva i backup automatici e scarica una copia periodica: è un unico file
con dentro database e impostazioni. Consérvala al sicuro (PC vecchio, cloud).

### Aggiornamenti

La versione di PocketBase è fissata nel `Dockerfile` (`PB_VERSION=0.40.6`).
Per aggiornarla cambia quel valore e fai redeploy: le migrazioni automatiche
di PocketBase aggiornano il database nel volume.

## Vecchio PC in alternativa a Railway

Puoi usare lo stesso `docker compose` su un PC sempre acceso in casa, ma
l'app sarà raggiungibile solo dalla rete locale (o tramite VPN tipo
Tailscale sul telefono). Per il supermercato serve un URL pubblico: Railway
è la via più semplice. Il PC vecchio resta comodissimo per sviluppo locale
e come archivio dei backup.

## Note su offline e notifiche

- La PWA mette in cache l'app: si apre anche senza rete.
- Le azioni sulla spesa fatte offline (aggiungi, spunta, rimuovi) finiscono
  in una coda locale e si sincronizzano al ritorno della rete
  (conflitti: ultima modifica vince — adeguato per una lista condivisa).
- Nessuna push notification nell'MVP: le scadenze si vedono aprendo l'app,
  nella Home e nei badge della navigazione.

## Struttura

```
abita/
├── Dockerfile            # build Vite + PocketBase 0.40.6 (immagine unica)
├── entrypoint.sh         # superuser upsert -> serve -> bootstrap
├── docker-compose.yml    # avvio locale con volume pb_data
├── scripts/
│   ├── bootstrap.mjs     # collezioni, regole, utenti, seed (idempotente)
│   └── smoke-test.mjs    # verifica end-to-end API + Realtime
└── src/
    ├── pages/            # Login, Oggi, Spesa, Dispensa, Task, Altro
    ├── components/       # Layout (bottom-nav), Toast, UI
    └── lib/              # client PocketBase, hook realtime, coda offline, date,
                          # lookup barcode Open Food Facts, gruppi alimentari
```
