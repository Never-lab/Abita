#!/bin/sh
set -e

# Esegui come utente non-root: la prima volta (root) correggiamo la
# proprietà del volume dati (Railway lo crea root-owned), poi ci
# rieseguiamo come appuser per tutto il resto.
if [ "$(id -u)" = "0" ]; then
  chown -R appuser:appuser /pb_data 2>/dev/null || true
  exec su-exec appuser "$0" "$@"
fi

PORT="${PORT:-8080}"
mkdir -p /pb_data /pb_public

# Superuser PocketBase.
# - Con PB_ADMIN_* impostate: upsert idempotente da quelle variabili.
# - Senza: se non esiste ancora nessun superuser, ne generiamo uno segnaposto
#   e stampiamo le credenziali nei log per il setup guidato dalla UI
#   (pagina di prima configurazione). Se esiste già, non tocchiamo nulla.
if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
  echo "[entrypoint] allineo il superuser PocketBase..."
  pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir /pb_data \
    || echo "[entrypoint] WARN: superuser upsert fallita, continuo"
else
  existing_superusers=""
  if [ -f /pb_data/data.db ]; then
    existing_superusers=$(sqlite3 /pb_data/data.db "SELECT COUNT(*) FROM _superusers;" 2>/dev/null || echo "")
  fi
  case "$existing_superusers" in
    ''|*[!0-9]*|0)
      PB_ADMIN_EMAIL="${ABITA_ADMIN_EMAIL:-admin@abita.local}"
      PB_ADMIN_PASSWORD=$(tr -dc 'A-Za-z0-9@#%*.' < /dev/urandom | head -c 20)
      export PB_ADMIN_EMAIL PB_ADMIN_PASSWORD
      pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir /pb_data \
        || echo "[entrypoint] WARN: creazione superuser generato fallita"
      echo "=================================================================="
      echo "ABITA — SETUP GUIDATO / FIRST-RUN SETUP"
      echo "Superuser generato automaticamente, salvalo in un posto sicuro:"
      echo "  Email:    $PB_ADMIN_EMAIL"
      echo "  Password: $PB_ADMIN_PASSWORD"
      echo "Apri l'app e premi 'Prima configurazione guidata' con queste credenziali,"
      echo "poi salvale anche nelle variabili Railway PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD."
      echo "=================================================================="
      ;;
    *)
      meta_tables=$(sqlite3 /pb_data/data.db "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='app_meta';" 2>/dev/null || echo "?")
      if [ "$meta_tables" = "0" ]; then
        echo "[entrypoint] BOOTSTRAP INCOMPLETO: esiste un superuser ma le collezioni dell'app non sono mai state create (app_meta assente)."
        echo "[entrypoint] Per completare: imposta PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD nelle variabili del servizio con le credenziali del superuser esistente e riavvia."
        echo "[entrypoint] In alternativa, elimina il volume dati per far generare un nuovo superuser al prossimo avvio (password nei log)."
      else
        echo "[entrypoint] Superuser esistente ($existing_superusers) e PB_ADMIN_* assenti: salto bootstrap (già inizializzato). Per rieseguirlo imposta PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD."
      fi
      ;;
  esac
fi

echo "[entrypoint] avvio PocketBase sulla porta $PORT..."
pocketbase serve --http="0.0.0.0:$PORT" --dir /pb_data --publicDir /pb_public --hooksDir /pb_hooks &
PB_PID=$!

echo "[entrypoint] attendo che risponda..."
attempts=0
until wget -qO- "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; do
  attempts=$((attempts + 1))
  if [ "$attempts" -gt 60 ]; then
    echo "[entrypoint] ERRORE: PocketBase non risponde dopo 60s"
    kill "$PB_PID" 2>/dev/null || true
    exit 1
  fi
  sleep 1
done

if [ -n "$PB_ADMIN_PASSWORD" ]; then
  echo "[entrypoint] PocketBase pronto, eseguo il bootstrap (collezioni, utenti, seed)..."
  PB_URL="http://127.0.0.1:$PORT" node /bootstrap.mjs \
    || echo "[entrypoint] WARN: bootstrap fallito, l'app resta comunque avviata (riproverà al prossimo riavvio)"
else
  echo "[entrypoint] Bootstrap saltato: superuser presente ma PB_ADMIN_* assenti."
fi

wait "$PB_PID"
