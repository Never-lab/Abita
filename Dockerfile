# syntax=docker/dockerfile:1

# ---------- Stage 1: build della PWA ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build \
  && mkdir -p dist/tesseract \
  && cd dist/tesseract \
  && wget -q https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js \
  && wget -q https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-lstm.wasm.js \
  && wget -q https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js \
  && wget -q https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-relaxedsimd-lstm.wasm.js \
  && wget -q -O ita.traineddata.gz https://cdn.jsdelivr.net/npm/@tesseract.js-data/ita@1.0.0/4.0.0_best_int/ita.traineddata.gz

# ---------- Stage 2: PocketBase + PWA statica ----------
FROM alpine:3.21

ARG PB_VERSION=0.40.6
ARG TARGETARCH

RUN apk add --no-cache ca-certificates nodejs sqlite unzip su-exec \
  && wget -q -O /tmp/pocketbase.zip \
       "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
  && case "$TARGETARCH" in \
       amd64) PB_SHA256=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f ;; \
       arm64) PB_SHA256=d22c66ceb67ca92b7d767f36d826e848a276bcfa3c197ead20bf87c42208984f ;; \
       *) echo "architettura non supportata: $TARGETARCH" && exit 1 ;; \
     esac \
  && echo "$PB_SHA256  /tmp/pocketbase.zip" | sha256sum -c - \
  && unzip -o /tmp/pocketbase.zip -d /usr/local/bin \
  && chmod +x /usr/local/bin/pocketbase \
  && rm /tmp/pocketbase.zip \
  && addgroup -S appuser \
  && adduser -S appuser -G appuser -h /home/appuser \
  && mkdir -p /pb_data /pb_hooks \
  && chown -R appuser:appuser /pb_data /pb_hooks /home/appuser

# La build Vite viene servita da PocketBase stesso (pb_public)
COPY --from=build /app/dist /pb_public
COPY scripts/bootstrap.mjs /bootstrap.mjs
COPY pb_hooks/calendar_feed.pb.js /pb_hooks/calendar_feed.pb.js
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# NOTA: niente VOLUME nel Dockerfile — Railway lo rifiuta ("docker VOLUME is
# not supported, use Railway Volumes"). Il volume su /pb_data (dove vivono
# database SQLite, file caricati e backup) va dichiarato nella configurazione
# del servizio: volume Railway in produzione, volume Compose in locale.
# Senza, i dati si perdono a ogni redeploy.
EXPOSE 8080

ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
