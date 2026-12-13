# syntax=docker/dockerfile:1

# ---------- Stage 1: build della PWA ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------- Stage 2: PocketBase + PWA statica ----------
FROM alpine:3.21

ARG PB_VERSION=0.40.6
ARG TARGETARCH

RUN apk add --no-cache ca-certificates nodejs sqlite unzip \
  && wget -q -O /tmp/pocketbase.zip \
       "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
  && unzip -o /tmp/pocketbase.zip -d /usr/local/bin \
  && chmod +x /usr/local/bin/pocketbase \
  && rm /tmp/pocketbase.zip

# La build Vite viene servita da PocketBase stesso (pb_public)
COPY --from=build /app/dist /pb_public
COPY scripts/bootstrap.mjs /bootstrap.mjs
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# NOTA: niente VOLUME nel Dockerfile — Railway lo rifiuta ("docker VOLUME is
# not supported, use Railway Volumes"). Il volume su /pb_data (dove vivono
# database SQLite, file caricati e backup) va dichiarato nella configurazione
# del servizio: volume Railway in produzione, volume Compose in locale.
# Senza, i dati si perdono a ogni redeploy.
EXPOSE 8080

ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
