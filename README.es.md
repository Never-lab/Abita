<p align="center">
  <img src="public/icons/icon-512.png" alt="Logo de Abita" width="96">
</p>

<h1 align="center">Abita</h1>

<p align="center"><strong>La casa, juntos.</strong> — el hogar, en equipo.</p>

<p align="center">
  Una app open source y autohospedada para gestionar el hogar en familia: lista de la
  compra compartida, despensa inteligente, escaneo de códigos de barras, control de
  caducidades y tareas recurrentes — en una única PWA responsive que funciona igual
  de bien en el móvil del supermercado que en el escritorio de la cocina.
</p>

<p align="center">
  <a href="https://github.com/Never-lab/Abita/actions/workflows/ci.yml"><img src="https://github.com/Never-lab/Abita/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="Licencia: MIT"></a>
  <img src="https://img.shields.io/badge/backend-PocketBase%200.40-1e6b52?style=flat-square" alt="Backend: PocketBase">
  <img src="https://img.shields.io/badge/frontend-React%2019-61dafb?style=flat-square" alt="Frontend: React 19">
  <img src="https://img.shields.io/badge/PWA-ready-1e6b52?style=flat-square" alt="PWA lista">
  <img src="https://img.shields.io/badge/self--hosted-Docker-2496ed?style=flat-square" alt="Autohospedado con Docker">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.it.md">Italiano</a> · <strong>Español</strong>
</p>

<p align="center">
  <img src="docs/screenshots/home-desktop.jpg" alt="Panel de Abita en escritorio" width="860">
</p>
<p align="center">
  <img src="docs/screenshots/mobile-login.png" alt="Inicio de sesión de Abita en el móvil" width="230">
</p>

---

## Funciones

| | |
|---|---|
| 🛒 **Lista de la compra compartida en tiempo real** | Añade desde casa y tacha en la tienda: todos ven los cambios al instante. Productos frecuentes en un toque, agrupación por pasillo, plantillas semanales y cola sin conexión que se sincroniza al recuperar la señal. |
| 📦 **Despensa y caducidades** | Cantidades y fecha de caducidad opcional con aviso a 3 días, «Terminado» que mueve el producto a la lista (sin duplicados) y «+ Despensa» desde lo comprado. |
| 📷 **Escaneo de códigos de barras** | Apunta la cámara al envase (o escribe el EAN): Open Food Facts rellena nombre, marca, cantidad, foto y valores nutricionales automáticamente. Los códigos 2D GS1 aportan también la caducidad real cuando viene impresa. Los productos que no están en Open Food Facts se recuerdan localmente: al volver a escanearlos recuperas tus datos. |
| 🥗 **Cobertura alimentaria** | Cada producto se clasifica en un grupo (verdura, fruta, cereales, proteínas, lácteos, grasas, dulces, bebidas). Los grupos ausentes se destacan: tócalos y van a la lista de la compra. Con estimación indicativa de kcal y proteínas en reserva desde las etiquetas. |
| ✅ **Tareas recurrentes** | Basura, turnos de limpieza, filtros, facturas: puntuales o recurrentes (cada N días, semanal, mensual), asignables a un miembro. «Hecho» registra quién y cuándo, y el próximo vencimiento siempre cuenta desde el día de finalización. |
| 🍽️ **Menú semanal** | Rejilla de comida/cena de toda la semana con ingredientes por plato: un toque envía los que faltan directos a la lista. |
| 💶 **Gastos comunes** | Registro de quién pagó qué (facturas, compra, hogar…), totales mensuales y saldos automáticos: *«Sam debe a Alex 40 €»*. |
| 📁 **Contactos y documentos** | Fontanero, pediatra, electricista con llamada en un toque; garantías, recibos y contratos como adjuntos foto/PDF con alerta de caducidad. |
| 🏠 **Panel «Hoy»** | Tareas vencidas, productos por caducar y lista abierta en un vistazo, sin navegar pantalla a pantalla. |
| 📱 **Móvil y escritorio** | Navegación inferior en el móvil; barra lateral y rejillas en el escritorio. PWA instalable, botones grandes, una sola mano. Interfaz en italiano, inglés y español (diccionarios YAML, elegidos en el primer arranque y cambiables en los ajustes). |
| 🔒 **Privado por diseño** | Un solo servicio Docker, tus datos en un volumen SQLite, sin telemetría ni cuentas más allá de las familiares. Registro público cerrado: solo usuarios autenticados leen y escriben. |

<p align="center">
  <img src="docs/screenshots/shopping-desktop.jpg" alt="Lista de la compra compartida" width="49%">
  <img src="docs/screenshots/pantry-desktop.jpg" alt="Despensa con cobertura alimentaria" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/tasks-desktop.jpg" alt="Tareas recurrentes" width="49%">
</p>

## Inicio rápido

Requisitos: [Docker](https://docs.docker.com/get-docker/) (con Compose v2).

```bash
git clone https://github.com/Never-lab/Abita.git
cd Abita
docker compose up --build
```

Abre <http://localhost:8080> e inicia sesión con la cuenta demo creada en el
primer arranque:

| Rol | Email | Contraseña |
|---|---|---|
| Usuario familiar (demo local) | `famiglia@abita.local` | `Abita1234!` |
| Superusuario PocketBase (`/_/`) | `admin@abita.local` | `Admin1234!` |

> ⚠️ Estas credenciales son **solo para la primera prueba en local**. Antes de
> cualquier despliegue público, define las tuyas con variables de entorno
> (ver abajo): copiar `.env.example` a `.env` es lo más sencillo.

Las colecciones, categorías del supermercado, productos frecuentes y datos de
ejemplo se crean automática e idempotentemente en cada arranque
(`scripts/bootstrap.mjs`). Detén todo con `docker compose down`: los datos
quedan en el volumen `abita_pb_data` (`docker compose down -v` los borra).

## Despliegue

### Docker Compose (cualquier servidor, NAS, PC viejo…)

Copia `.env.example` a `.env` y pon contraseñas fuertes:

```bash
PB_ADMIN_EMAIL=tu@email.com
PB_ADMIN_PASSWORD=una-contraseña-larga-y-única
FAMILY_EMAIL_1=adulto1@email.com
FAMILY_PASSWORD_1=otra-contraseña-larga
FAMILY_NAME_1=Nombre
FAMILY_EMAIL_2=adulto2@email.com
FAMILY_PASSWORD_2=otra-contraseña-larga
FAMILY_NAME_2=Nombre
SEED_DEMO=0
```

Después, `docker compose up -d --build`. Para usarla fuera de tu red, pon
HTTPS delante (Caddy, Traefik, Cloudflare Tunnel, Tailscale…): la PWA lo
necesita para la cámara del escáner de códigos.

### Railway

1. Sube/forkea este repo a tu GitHub.
2. Railway → **New Project → Deploy from GitHub repo** (detecta el `Dockerfile`
   multietapa; si la raíz del repo no es esta carpeta, ajusta *Root Directory*
   a `abita`).
3. Añade un **Volume** montado en **`/pb_data`** — ⚠️ sin volumen, SQLite vive
   en el sistema de archivos efímero del contenedor y **pierdes todo en cada
   despliegue**.
4. Define las variables de la tabla siguiente (`SEED_DEMO=0`). No toques `PORT`
   a mano: lo proporciona Railway y el entrypoint lo usa solo.
   **¿Sin variables a mano?** En el primer arranque la app genera un
   superusuario de PocketBase (credenciales en los logs del servicio) y la
   página de inicio muestra el botón *Configuración inicial guiada* para crear
   las cuentas familiares desde la UI; después copia esas credenciales de
   administrador a las variables `PB_ADMIN_*`.
5. **Genera un dominio** (Settings → Networking): obtienes HTTPS gratis, que
   la PWA y el escáner necesitan.
6. Abre el dominio, inicia sesión e instala la PWA en ambos móviles.

### Copias de seguridad

⚠️ **El volumen no es una copia de seguridad.** Activa las copias automáticas
en PocketBase (`/_/` → Settings → Backups) y descarga una copia de vez en
cuando: es un único archivo con la base de datos y los ajustes. Guárdala en un
lugar seguro (PC viejo, nube).

## Configuración

| Variable | Obligatoria | Descripción |
|---|---|---|
| `PB_ADMIN_EMAIL` | ✅ | Superusuario de PocketBase (panel admin), creado/actualizado en cada arranque. |
| `PB_ADMIN_PASSWORD` | ✅ | Contraseña del superusuario. |
| `FAMILY_EMAIL_1` / `FAMILY_PASSWORD_1` / `FAMILY_NAME_1` | ✅ | Primera cuenta adulta (registro público cerrado: las cuentas las crea el bootstrap). |
| `FAMILY_EMAIL_2` / `FAMILY_PASSWORD_2` / `FAMILY_NAME_2` | — | Segunda cuenta adulta. |
| `SEED_DEMO` | — | `1` añade despensa/tareas de ejemplo (solo desarrollo local, en producción `0`). |
| `APP_PORT` | — | Puerto del host para Compose en local (defecto `8080`). En Railway, `PORT` lo da la plataforma. |
| `VITE_PB_URL` | — | Solo desarrollo: URL de PocketBase con `npm run dev`. |

## Códigos de barras, nutrición y caducidades — la versión honesta

- Un **EAN/UPC identifica el producto, no el lote**: dentro no hay ninguna
  fecha, para ningún producto. El campo `expiration_date` de Open Food Facts
  es un valor histórico de un usuario (en Nutella sigue en 12-2024), así que
  Abita lo ignora deliberadamente.
- La caducidad automática real solo llega de los **códigos 2D GS1**
  (DataMatrix/QR con Application Identifier 17) cuando el envase los trae:
  `src/lib/gs1.ts` extrae GTIN y fecha y rellena el formulario.
- En el resto de casos quedan los chips rápidos (*+7 días*, *+30 días*,
  *+6 meses*, duración «típica» por grupo) para corregir con la fecha impresa.
- Los totales de kcal/proteínas son una **estimación indicativa** desde las
  etiquetas (por 100g × cantidad), no un consejo médico. A Open Food Facts
  solo llega el número del producto: ningún dato personal sale de tu servidor.
- Los datos de productos vienen de [Open Food Facts](https://openfoodfacts.org/)
  bajo licencia ODbL / CC BY-SA.

## Arquitectura

```text
Móvil / navegador de escritorio (PWA instalable)
        │  HTTPS
        ▼
┌──────────────────────────────────────────────┐
│  Un único servicio Docker (Railway / host)   │
│  PocketBase sirve:                           │
│    ├─ API REST + Realtime (SSE)              │
│    ├─ Auth (2 usuarios familiares, registro  │
│    │    cerrado)                             │
│    └─ la PWA compilada desde pb_public       │
│  Volumen /pb_data → SQLite + copias          │
└──────────────────────────────────────────────┘
        ▲
        └── API de Open Food Facts (solo búsquedas por código, desde el cliente)
```

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 4, React Router,
  TanStack Query, `vite-plugin-pwa` (caché de la app + cola offline en la
  lista), ZXing cargado solo al abrir el escáner.
- **Backend:** PocketBase 0.40.6 (versión fijada en el `Dockerfile`):
  colecciones, reglas API («solo usuarios familiares autenticados») y realtime;
  `scripts/bootstrap.mjs` crea y migra el esquema de forma idempotente.
- **Imagen:** build multietapa (Node 24 → bundle estático copiado a
  `pb_public`; runtime Alpine con el binario de PocketBase + Node para el bootstrap).

## Desarrollo

Con el backend corriendo vía Docker (`docker compose up -d`):

```bash
npm install
npm run dev        # http://localhost:5173 (.env.development apunta a :8080)
npm run lint       # oxlint
npm run build      # type-check + build de producción + service worker
node scripts/smoke-test.mjs   # pruebas e2e API + realtime (servidor activo)
```

El smoke test cubre el endpoint de salud, el bloqueo de anónimos, el login,
el CRUD de compra/despensa/tareas (incluidos los campos de barcode/nutrición)
y un viaje completo de realtime entre dos clientes. La CI ejecuta lint, build,
la imagen Docker y este smoke test en cada push y pull request.

## Hoja de ruta

- [x] Planificador semanal de comidas → ingredientes faltantes a la lista
- [x] Registro de gastos comunes con totales mensuales y saldos
- [x] Contactos y documentos (números útiles, fotos de garantías)
- [ ] Recordatorios push de tareas vencidas y productos por caducar

## Contribuir

Issues y pull requests son bienvenidas. Antes de enviar: `npm run lint`,
`npm run build` y el smoke test con el stack activo. Para cambios mayores que
un arreglo pequeño, abre primero un issue para comentar el alcance.

## Licencia

MIT — consulta [LICENSE](LICENSE). Información y fotos de productos de
[Open Food Facts](https://openfoodfacts.org/), bajo ODbL / CC BY-SA.

---

<p align="center">Hecho para las familias, autohospedado por diseño. 🏠</p>
