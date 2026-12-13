# Audit di prodotto — Abita

> Analisi completa dello stato attuale (dicembre 2026): cosa esiste, cosa va
> rivisto, cosa manca e in che ordine di priorità — con attenzione a
> **famiglie numerose** e a **chi vive da solo**.
> Metodo: ispezione del codice, test API (`scripts/smoke-test.mjs`, 25 controlli
> più `check-nutrition`, `check-flyers`, `check-calendar` e `check-voice`
> in CI), test UI nel browser (desktop e mobile emulato), deploy reale
> su Railway.
> Aggiornato al 13/12/2026 dopo P1 completa (membri, abituali, categorie,
> modifica oggetti, valuta con conversione, export/import, documenti in
> Home, ricerca per nome), copertura alimentare v2, volantini offerte,
> calendario interno, assistente vocale/comandi rapidi ampliato,
> notifiche in-app realtime con centro notifiche, più scansione di
> sicurezza e due giri di revisione completa del codice con fix (vedi
> sezioni dedicate).

## Sintesi

Abita copre già il ciclo domestico quotidiano: spesa condivisa realtime con
coda offline (con volantini offerte dei supermercati da cui selezionare i
prodotti in offerta), dispensa con scadenze e scansione barcode (EAN + GS1 2D),
copertura alimentare a ruoli multipli con qualità nutrizionale, task
ricorrenti, menu settimanale, spese con saldi, contatti e documenti con
allegati, un calendario interno che riunisce bollette da pagare,
scadenze e promemoria, un assistente vocale per agire a voce o a testo
senza compilare moduli, e notifiche in-app realtime sulle azioni degli
altri familiari con centro notifiche. Tre lingue complete (IT/EN/ES)
con controllo di parità in CI.

I limiti principali non sono più nelle funzioni base, ma attorno ad esse:
**template spesa senza UI di creazione**, **backup esterno**
(non solo il volume), **promemoria** (nessuna notifica push) e **maturità
dei test** (manca una suite E2E su flussi UI; camera/torcia/GS1 certificati
solo in emulazione). Gestione membri, abituali, categorie, modifica
oggetti, valuta con conversione, export/import, documenti in Home e
ricerca per nome sono usciti da questa lista: sono fatti (vedi sotto).

## Inventario attuale

| Modulo | Stato | Note |
|---|---|---|
| Home «Oggi» | ✅ | Task dovuti, scadenze ≤3gg, spesa aperta, promemoria volantini al penultimo/ultimo giorno di validità |
| Spesa realtime + offline | ✅ | Coda offline solo per la spesa |
| Prodotti abituali | ✅ | CRUD completo in Spesa + segnalibro dai comprati |
| Template spesa | ⚠️ | Applicazione in UI; creazione/modifica solo via DB |
| Dispensa + scadenze | ✅ | Batch separati per scadenza possibili |
| Suggerimenti da abitudini | ✅ | Home (riacquisto/variazione), chip Spesa, consigli copertura, ingredienti e piatti storici nel Menu |
| Scansione EAN → Open Food Facts | ✅ | 404 gestito come «non trovato»; fallback Open Products Facts per il non-food |
| Scansione GS1 2D → scadenza | ✅ (da confermare su device) | Parser testato su 4 formati; lettura camera non certificata su hardware reale |
| Memoria locale prodotti | ✅ | Upsert per EAN canonico in `known_products` |
| Copertura alimentare + stime | ✅ | Ruoli multipli per prodotto con qualità (Nutri-Score/fibre/zuccheri); stati per gruppo con esempi; stime macro (kcal, proteine) |
| Volantini offerte in spesa | ✅ | Upload foto/PDF del volantino (ibrido PDF+testo estratto in backend: dal PDF, supermercato e validità estratti nel browser e precompilati, testo salvato per riletture senza riaprire il file), promemoria in Home penultimo/ultimo giorno, eliminazione automatica a fine validità (client + bootstrap), selezione prodotti con prezzo offerta collegati alla lista |
| Task ricorrenti | ✅ | 4 tipi di frequenza, assegnatario, storico |
| Menu settimanale | ✅ | Ingredienti → spesa; niente ricette riutilizzabili |
| Spese + saldi | ⚠️ | Split pari tra utenti; valuta impostabile (ISO 4217); niente modifica voce |
| Membri e ruoli | ✅ | Admin/member, `is_active` imposto dalle regole API, ultimo admin protetto |
| Categorie e reparti | ✅ | Codici stabili EN nel DB, etichette localizzate, CRUD con guard in-uso |
| Contatti | ✅ | Tipi, chiamata/mailto, modifica |
| Documenti (foto/PDF) | ✅ | Expiry alert nelle card e badge sidebar |
| Guida e tutorial iniziale | ✅ | Tour guidato al primo accesso (riproponibile in Altro) + pagina Guida cercabile con sezioni per modulo e risoluzione problemi |
| Calendario interno | ✅ | Mese con eventi da task ricorrenti (espansi), scadenze dispensa/documenti, bollette (`due_date` in Spese), fine volantini, menu e note/promemoria (`calendar_notes`); agenda del giorno, prossime scadenze, export .ics dei prossimi 180 giorni |
| i18n IT/EN/ES + setup guidato | ✅ | YAML a build-time, scelta al primo avvio |
| Assistente vocale / comandi rapidi | ✅ | Pulsante microfono globale (Web Speech API) + casella comandi testuale: aggiunte a spesa/dispensa (anche più voci in una frase, quantità/unità, sinonimi «compra/prendi/mi manca»), task con data («domani», «tra 3 giorni», giorni della settimana, date esplicite), **eventi/promemoria a calendario con ora**, spesa/bolletta con importo anche a parole («ho speso cinquanta euro per…», «nuova bolletta… entro venerdì»), interrogazioni (task di oggi, agenda del giorno, totale del mese, task aperti, contenuto lista, prossime scadenze) e navigazione; parser locale senza LLM/server (`src/lib/voiceCommands.ts`, test in CI), anteprima prima dell'esecuzione |
| Notifiche in-app realtime | ✅ | Banner su azioni di altri utenti (in alto su viewport mobile, in basso a sinistra da desktop, posizione modificabile), campanella con badge non-letti e pannello ultime 15; ogni mutazione rilevante crea una notifica persistente (attore, azione, titolo, fonte UI/voce), pulizia oltre 30 giorni client+bootstrap |
| Notifiche push / promemoria esterni | ❌ | Solo badge in-app; Web Push VAPID con app chiusa richiede un servizio sender dedicato (non ancora presente) |

## Correzioni applicate durante l'audit (già nel codice)

- **Torcia nello scanner** con rilevamento supporto reale del dispositivo
  (nascosta dove il browser non la dichiara, tipicamente iOS Safari).
- **ErrorBoundary globale**: un errore di render non lascia più pagina bianca.
- **Controllo parità lingue in CI** (`npm run check-locales`): YAML validi,
  stesse chiavi nei 3 dizionari, chiavi statiche referenziate tutte presenti.
- Nei giri precedenti: fix deploy Railway (`VOLUME` rimosso), fix crash
  ordinamento `created` su PocketBase 0.40, gestione 404 di Open Food Facts,
  canonicalizzazione EAN↔GTIN, setup guidato al primo avvio.
- **Abitudini**: motore `src/lib/habits.ts` (frequenze da storico acquisti,
  pasti e memoria prodotti) con suggerimenti di riacquisto, variazione per
  gruppo alimentare e piatti storici; test unitari ad hoc verdi.
- **Prestazioni/rete scarsa**: code-splitting per rotta, scanner fuori dal
  precache (cache runtime al primo uso), font self-hosted (niente richieste
  a Google), miniature immagini ridotte, `prefers-reduced-motion`,
  sottoscrizioni realtime chiuse con app in background.
- **Valuta impostabile**: selettore con elenco ISO 4217 completo
  (`Intl.supportedValuesOf`), default EUR, persistito per dispositivo;
  gli importi non vengono convertiti (si registrano già nella valuta scelta).
- **Tassonomie DB in inglese**: le categorie seminate hanno codice stabile
  (`produce`, `dairy`, …) e nome inglese nel DB (migrazione automatica dei
  DB esistenti con nomi italiani); la UI mostra l'etichetta tradotta per
  codice, le categorie personalizzate mantengono il loro nome.
- **Gestione membri**: campo `role` con backfill del primo utente esistente
  ad admin; creazione account riservata agli admin (regola server-side),
  `is_active` imposto dalle regole di tutte le collezioni dati (utente
  disattivato: letture filtrate, scritture rifiutate — verificato via API);
  pagina Famiglia per creare/modificare/disattivare, con guardia
  "ultimo admin attivo" e refresh auth all'avvio per i token vecchi.
- **Gestione abituali**: pannello CRUD in Spesa (nome, quantità, unità,
  reparto, preferito) + segnalibro sui prodotti comprati per salvarli al volo.
- **Gestione categorie**: CRUD in Altro (icona emoji, ordine, eliminazione
  bloccata se la categoria è in uso; le categorie di sistema hanno il nome
  locked perché la UI lo traduce dal codice).
- **Copertura alimentare v2**: classificazione a ruoli multipli con pesi
  (PNNS/tag/nutrienti/parole chiave) e valutazione qualità da Nutri-Score,
  fibre e zuccheri per 100g; un prodotto può contare come cereale *e* dolce
  con qualità diverse, e la card mostra ruoli, score e fibre. Fallback di
  ricerca su Open Products Facts per i prodotti non alimentari assenti da
  Open Food Facts. Contribuire i prodotti mancanti su Open Food Facts
  richiede un account personale (API di scrittura autenticata): nell'app
  c'è il collegamento diretto, la memoria locale copre il caso d'uso
  familiare senza credenziali condivise.
- **Volantini offerte in spesa**: upload foto/PDF con supermercato e validità;
  dai PDF con livello di testo il browser estrae una volta sola testo,
  supermercato e date (pdfjs in chunk lazy fuori precache, pattern date
  IT numeriche/testuali in `src/lib/flyerText.ts` con check in CI), e il
  **testo estratto resta salvato nel record** (`extracted_text`, pochi KB)
  accanto al PDF per rileggere le info senza riaprire il file — nessun
  servizio di conversione lato server (decisione: container unico
  PocketBase, niente sidecar Rust/Python). Da un volantino si aggiungono
  prodotti in offerta con prezzo (`offer_price`, badge in lista); la Home
  ricorda il volantino al penultimo e ultimo giorno di validità; a fine
  validità il volantino viene **eliminato automaticamente** (file incluso,
  voci in lista sganciate ma conservate col prezzo) sia dal client alla
  prima apertura di Home/Spesa sia dal bootstrap a ogni avvio del container
  — così lo storage non si accumula e non restano offerte scadute. Per le
  foto dei volantini cartacei nessuna estrazione possibile: niente testo,
  i campi si compilano a mano (OCR in P2).
- **Calendario interno**: pagina `/calendario` (sidebar desktop, card in
  Altro su mobile) che aggrega in mesi/agenda le fonti già presenti —
  task con ricorrenze espanse nel mese, scadenze dispensa e documenti,
  volantini in fine validità, pasti pianificati — più due novità: le
  **bollette da pagare** (campo `due_date` sulle spese, badge «da pagare
  entro…» in Spese, la voce senza `paid_at` non entra nei saldi) e le
  **note/promemoria** (`calendar_notes`: titolo, nota, data). Sezione
  «Scadenze più vicine» con gli scaduti in testa. Export **.ics** in un
  tap dai prossimi 180 giorni (logica pura testata in CI). Esclusa
  deliberatamente la sincronizzazione bidirezionale Gmail/Apple
  (OAuth/CalDAV richiedono un servizio backend dedicato con credenziali
  per utente): il passo successivo leggero è un **feed .ics in
  abbonamento** con token (Google/Apple Calendar lo interrogano da soli,
  niente riesportazioni manuali) — vedi P2.
- **Assistente vocale + notifiche in-app**: pulsante microfono globale con
  parser locale di comandi (Web Speech API + fallback testuale, anteprima
  prima dell'esecuzione, azioni marcate `source=voice`) ed eventi
  realtime tra dispositivi — banner in alto su viewport mobile / in basso
  a sinistra su desktop (posizione modificabile), campanella con badge e
  pannello ultime 15, generazione automatica a ogni mutazione rilevante
  (wrapper centralizzati in `src/lib/hooks.ts`, coda offline inclusa),
  pulizia oltre 30 giorni client+bootstrap.
- **Fix bootstrap su volume fresco**: il seed demo usava la vecchia
  `catByName` (crash con `SEED_DEMO=1` su DB vuoto, intercettato dalla CI);
  la pipeline ora attende la riga "bootstrap completato" prima dello smoke
  test, eliminando la race health-check/bootstrap.

---

## P0 — prima di presentarlo ad altre famiglie

| # | Intervento | Perché | Criterio di accettazione |
|---|---|---|---|
| P0-1 | **Test su device reali** (Android Chrome, iPhone Safari): camera, torcia, DataMatrix su confezioni curve, installazione PWA, aggiornamento SW | Tutta la parte camera è provata solo in emulazione; iOS ha vincoli diversi (niente torcia via API, `getUserMedia` solo in contesto sicuro) | Checklist firmata per device: EAN, DataMatrix GS1 con scadenza, torcia on/off, installazione home |
| P0-2 | **Backup esterno programmato** | Il volume Railway non è un backup (perso una volta in questo progetto, per fortuna a vuoto); i backup PocketBase programmati restano sullo stesso volume | Export schedulato fuori dal volume (es. dump JSON + storage) con restore provato su istanza vuota |
| P0-3 | **Recupero password self-service** | Il reset assistito da un admin esiste già (pagina Famiglia: l'admin imposta una nuova password a un membro); manca il reset autonomo via email, che richiede SMTP configurato | Reset via email (SMTP) provato end-to-end, oppure decisione documentata: reset solo assistito da admin |
| P0-4 | **Onboarding a prova di errore sugli stati backend** | Matrice stati: env impostate / superuser generato / superuser pre-esistente senza env / volume vuoto — ogni stato deve avere login o setup funzionante, mai vicoli ciechi | Tabella stati testata riga per riga su istanze pulite (già coperta: env, generato, superuser pre-esistente con avviso in UI e nei log) |

## P1 — prossima release (0.2): gestione completa in UI

Per un progetto open source "da scaricare e usare", tutto ciò che oggi
richiede il pannello PocketBase o le variabili d'ambiente deve avere una UI:

1. **Gestione membri della famiglia** — ✅ FATTA (13/12/2026), modello
   adottato: campo `role` (`admin`/`member`) con backfill del primo utente
   esistente ad admin; pagina Famiglia (sidebar desktop, card in Altro su
   mobile) dove **solo un admin attivo** crea/modifica/disattiva account
   (regole server-side, non solo UI); `is_active` imposto dalle regole di
   tutte le collezioni dati (un disattivato non legge né scrive, verificato
   via API) senza cancellarne lo storico; guardia "ultimo admin attivo" e
   niente auto-disattivazione. Accettazione già verificata: creazione via
   UI, disattivazione con badge, non-admin bloccato dal server (400),
   5+ account possibili senza riavvii. Resta in P2: profili limitati per
   bambini/ragazzi e reset password self-service via email.
2. **Gestione prodotti abituali** — ✅ FATTA: pannello in Spesa con CRUD
   completo (quantità/unità/reparto/preferito) e segnalibro sui prodotti
   comprati per salvarli negli abituali con un tap. **Template di spesa**:
   resta da fare la sola gestione in UI (creare/modificare modelli;
   l'applicazione esiste già, i modelli si creano solo da DB).
3. **Gestione categorie/reparti** — ✅ FATTA: CRUD in Altro (nome, icona,
   ordine; eliminazione bloccata se la categoria è in uso; nomi delle
   categorie di sistema locked perché tradotti da codice). Le categorie
   personalizzate non hanno codice e mostrano il loro nome letterale.
4. **Modifica completa degli oggetti** — ✅ FATTA: dispensa con modulo
   inline nella card (nome/quantità/scadenza/categoria/nota, ruoli
   ricalcolati al cambio nome); spesa e spese con il rispettivo form in
   modalità modifica (pencil → form precompilato; per le bollette si può
   così impostare la data di pagamento). Voce di menu già modificabile.
5. **Conversione multi-valuta** — ✅ FATTA (forma scoped): ogni spesa salva
   la propria valuta ISO 4217 (scelta nel form, default = valuta del
   dispositivo); totali, saldi e importi in lista si convertono nella
   valuta del dispositivo con i cambi giornalieri gratuiti di
   open.er-api.com (cache su dispositivo, fallback offline = importi
   originali). I record storici senza valuta sono trattati come già nella
   valuta corrente.
6. **Export/import JSON** — ✅ FATTA: in Altro, export di tutte le
   collezioni dati in un file JSON (account esclusi, foto binarie escluse
   e dichiarate in UI: per quelle serve il backup del volume) e import
   con conferma esplicita, upsert per id in ordine di dipendenza, conteggi
   creati/aggiornati/falliti nel feedback.
7. **Documenti in scadenza in Home** — ✅ FATTA: sezione in Home per
   garanzie/bollette/contratti con scadenza ≤30 giorni (inclusi scaduti),
   ordinati per urgenza.
8. **Ricerca prodotto per nome** — ✅ FATTA con limite noto: nel modulo
   aggiungi dispensa, prima la memoria locale (sempre disponibile, anche
   offline), poi Open Food Facts (endpoint legacy). Limite verificato:
   OFF richiede uno User-Agent identificabile e i browser non possono
   impostarlo (risponde 503 «pagina per utenti con account») — la parte
   remota dal browser è quindi spesso vuota e resta il presidio locale +
   inserimento manuale. Per sbloccarla servirebbe un token account
   Open Food Facts opzionale dell'utente o un proxy lato PocketBase.
9. **Coda offline estesa** a dispensa/task/menu/spese (oggi solo spesa):
   almeno le creazioni, con gli stessi toast di sincronizzazione.

## P2 — crescita (0.3)

- **Profili limitati**: admin/member esistono già; manca il livello
  "sola lettura/spunta" per bambini e ragazzi (oggi ogni membro autenticato
  può cancellare documenti e spese).
- **Web Push con app chiusa** (VAPID): le notifiche in-app realtime per le
  azioni degli altri utenti esistono già (banner + centro con ultime 15,
  posizione in alto su mobile / in basso a sinistra su desktop). Per
  recapitare anche a PWA chiusa serve un servizio sender dedicato con
  chiavi VAPID e subscription per dispositivo — componente backend
  nuovo, da valutare come sidecar o hook PocketBase.
- **Feed calendario in abbonamento (.ics con token)**: l'export .ics
  manuale esiste già (pagina Calendario); il passo successivo è un URL
  feed protetto da token segreto per-istanza che Google/Apple Calendar
  interrogano da soli dopo un'unica sottoscrizione — sync automatica
  in sola lettura senza riesportare a mano. Il vero sync bidirezionale
  (OAuth Google, CalDAV Apple con password per-utente) resta fuori
  scope finché non esiste un servizio backend dedicato.
- **Impostazione dimensione famiglia** per le stime nutrizionali: target
  indicativi (kcal/proteine a settimana) proporzionali ai membri.
- **Insight nutrizionali mirati**: in copertura sono già esposti qualità,
  avviso zuccheri alti e fibre per prodotto; restano target per persona
  (dimensione famiglia) e dettagli sale/fibra per gruppo.
- **OCR assistito per foto e PDF scansionati dei volantini** — ✅ FATTO:
  le foto (e i PDF immagine senza testo) passano da Tesseract.js nel
  browser (worker+core+dati ITA int8 scaricati nel build Docker in
  `/tesseract/`, fuori precache con cache runtime NetworkFirst; il PDF
  resta il percorso veloce, l'OCR è più lento e meno preciso su foto
  storte/sfumate — i campi precompilati si confermano a mano). Nessuna
  API pubblica gratuita ufficiale delle catene italiane per i volantini
  è nota: la selezione offerte resta manuale (con barcode→Open Food
  Facts già automatizzato puntando lo scanner sui codici EAN stampati
  sul volantino).
- **Anteprima documenti in-app** (lightbox foto/PDF) e collegamento
  spesa ↔ scontrino fotografato.
- **Copia settimana / ripeti piatto** nel menu, e template piatti frequenti.
- **Dark mode** (oggi solo tema chiaro) con preferenza di sistema.
- **Budget di performance in CI** (code-splitting per rotta, font self-hosted,
  scanner ZXing e pdfjs fuori precache con cache runtime al primo uso, e
  miniature ridotte sono già stati fatti: restano budget numerici in CI).
- **Container non-root** e aggiornamenti dipendenze (audit npm: 4 moderate
  transitive); policy di aggiornamento PocketBase pinnato documentata.

## P3 — esplorazioni

- Suggerimenti "svuota-frigo" da prodotti in scadenza (euristici, non AI generativa)
- Dettatura vocale nei singoli campi (oltre all'assistente comandi già presente) — utile in cucina
- Foto→decode barcode come fallback dove la camera live è difficile (iOS)
- Multi-istanza/single sign-on "household" per chi ospita più famiglie
  (oggi un deploy = una famiglia: per il self-hosted è corretto, va solo
  dichiarato)

---

## Famiglie numerose vs chi vive da solo

| Esigenza | Famiglia numerosa (3+) | Single |
|---|---|---|
| Account | ✅ Illimitati, creati dagli admin dalla UI (profili limitati in P2) | ✅ 1 account basta, secondo facoltativo |
| Task assegnabili | ✅ a qualsiasi membro (lista dinamica) | ✅ assegnarsi i task; "Entrambi" equivale a sé |
| Spese/saldi | ✅ algoritmo N persone; nomi uguali ambigui (due "Famiglia"!) → mostrare email quando i nomi collidono | ✅ nessun saldo con 1 utente (già gestito) |
| Menu/quantità | Ingredienti per N persone non guidati (quantità libere) | Porzioni singole: i chip quantità aiutano poco → template ricette P2 |
| Dispensa | ✅ batch multipli stesso EAN | ✅ memoria locale già ottima |
| Promemoria | Push diventerà pressoché indispensabile | Idem, specie scadenze dimenticate da soli |

## Test e qualità: cosa manca

| Area | Oggi | Da aggiungere |
|---|---|---|
| Logica pura (`gs1`, `nutrition`, `barcode`, `flyerText`, `calendar`, `voiceCommands`) | In CI senza framework (script Node): coverage/ruoli/qualità (`check-nutrition`), estrazione info volantini (`check-flyers`), aggregazione calendario ed export .ics (`check-calendar`), parser comandi vocali (`check-voice`); parser GS1 provato a mano su 4 formati | Unit test estesi (vitest o script) per: GS1 tutti i formati, quantità multipack, totals, date relative |
| Flussi UI | Smoke API (25 check) + prove manuali nel browser (setup, membri, abituali, categorie, barcode/GS1, copertura v2, volantino PDF→offerta→lista, promemoria ed eliminazione automatica, calendario+bollette, assistente vocale testuale, notifiche realtime banner+pannello) | E2E Playwright: setup→login, scansione manuale, menu→spesa, spesa→saldo, upload documento |
| Device reali | Emulazione CDP 390px | Matrice fisica Android/iOS/desktop (P0-1) |
| Offline | Coda spesa provata a codice | Test airplane-mode su device |
| Lingue | Parità chiavi in CI ✓ | Controllo anche dei nuovi testi a ogni PR (già attivo) |
| Accessibilità | Touch target ≥44px, contrasto base | `htmlFor`/id su tutte le Label dei form, focus-visible, `prefers-reduced-motion`, audit contrasto testi ambra |

## Sicurezza e privacy (note)

- Segreti solo in variabili Railway/dashboard; mai in git (nemmeno nel repo
  privato `Abita-Family`): password superuser generata vive nei log del
  primo avvio → va ruotata/salvata in `PB_ADMIN_*` dopo il setup.
- `app_meta` è leggibile pubblicamente di proposito (solo `initialized`)
  — nessun dato personale.
- Le notifiche in-app sono leggibili/scrivibili solo da utenti familiari
  attivi (regola standard `AUTH_RULE`); contengono attore, azione e
  titolo del record — gli stessi dati già visibili ai membri nelle
  rispettive pagine, nessuna informazione nuova esposta. I banner non
  mostrano contenuti se non a dispositivi già autenticati.
- Le foto documenti stanno nel volume insieme al DB: includerle nel backup
  esterno (P0-2) o un export che le perde è un backup incompleto.
- A Open Food Facts va solo il numero di barcode; le foto prodotto sono
  hotlink dal loro CDN (potenziale tracciamento di terze parti, accettato e
  documentato).
- Rate-limit e lockout tentativi login: affidati a PocketBase; valutare
  messaggio anti-enumerazione già presente lato UI.
- **Scansione di sicurezza (13/12/2026)**: `npm audit` = 0 critical/high,
  4 moderate solo build-time (`minimatch` via workbox-build di
  vite-plugin-pwa: il fix richiede un upgrade breaking, accettato perché
  il codice vulnerabile gira solo in fase di build su file locali, mai
  nel bundle servito). Nessun sink XSS nel frontend (grep: zero
  `dangerouslySetInnerHTML`/`eval`/`innerHTML=`), link esterni tutti con
  `rel=noreferrer`, nessun segreto in git (`.env` ignorato; le sole
  credenziali tracciate sono i default demo locali dichiarati in
  compose/CI). Lo zip di PocketBase nel Dockerfile è verificato con
  SHA256 pinnato per architettura (amd64/arm64). Token di sessione in
  localStorage (default SDK PocketBase): impatto ridotto dall'assenza di
  sink di injection, resta il tradeoff standard. L'import JSON richiede
  un utente attivo autenticato e fa upsert per id: nel modello familiare
  un membro potrebbe sovrascrivere record altrui — accettato, è lo stesso
  livello di fiducia di eliminazioni/modifiche esistenti. Invio a terzi:
  barcode e termini di ricerca nome vanno a Open Food Facts (come
  sempre), valute richieste a open.er-api.com senza dati personali.
  Restano aperti e già tracciati: container non-root (P2, rischio
  permessi sul volume Railway) e password superuser generata a schermo
  nei log di primo avvio (da ruotare in `PB_ADMIN_*`, vedi sopra).

## Ordine di esecuzione suggerito

1. **0.2** — ✅ P1 completa (membri/abituali/categorie, modifica oggetti,
   valuta con conversione, export/import JSON, documenti in Home, ricerca
   per nome, calendario interno; vedi sezioni sopra).
   Prossimo blocco: P0-2 backup esterno documentato/provato, gestione
   template spesa in UI, feed calendario in abbonamento.
   Criterio: un'installazione fresca si usa senza mai aprire PocketBase
   admin né variabili BE, e si può ripristinare da un backup esterno.
2. **0.3** — P1-9 (offline esteso), P2 ruoli, feed .ics in abbonamento,
   insight nutrizionali estesi, dark mode.
3. **1.0** — push notifications, matrice device certificata, E2E in CI,
   documentazione completa per terzi (installazione in 1 comando,
   aggiornamenti, backup/restore provato).

Ogni voce sopra è scritta perché emersa da uso reale o da test di questo
progetto (crash da pagina bianca → ErrorBoundary, 404 scambiato per rete,
overflow pulsanti in inglese, formati GS1 reali): la lista è la fotografia
del gap tra "funziona per noi" e "funziona per chiunque".
