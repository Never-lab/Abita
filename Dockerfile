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

RUN apk add --no-cache ca-certificates nodejs unzip \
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

# /pb_data sarà il volume Railway (o il volume Docker locale): dentro ci sono
# database SQLite, file caricati e backup. SENZA volume, i dati si perdono
# a ogni redeploy.
VOLUME ["/pb_data"]
EXPOSE 8080

ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
