#!/bin/sh
set -e

PORT="${PORT:-8080}"
mkdir -p /pb_data /pb_public

# Superuser PocketBase: upsert idempotente dalle variabili d'ambiente.
# A ogni avvio la password viene riallineata a PB_ADMIN_PASSWORD.
if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
  echo "[entrypoint] allineo il superuser PocketBase..."
  pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir /pb_data \
    || echo "[entrypoint] WARN: superuser upsert fallita, continuo"
else
  echo "[entrypoint] WARN: PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD assenti, salto il superuser"
fi

echo "[entrypoint] avvio PocketBase sulla porta $PORT..."
pocketbase serve --http="0.0.0.0:$PORT" --dir /pb_data --publicDir /pb_public &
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

echo "[entrypoint] PocketBase pronto, eseguo il bootstrap (collezioni, utenti, seed)..."
PB_URL="http://127.0.0.1:$PORT" node /bootstrap.mjs \
  || echo "[entrypoint] WARN: bootstrap fallito, l'app resta comunque avviata (riproverà al prossimo riavvio)"

wait "$PB_PID"
