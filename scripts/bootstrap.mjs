#!/usr/bin/env node
/**
 * Bootstrap PocketBase per l'app Casa.
 * Idempotente: crea le collezioni solo se mancano, chiude la registrazione
 * pubblica, aggiunge il campo "name" agli utenti, crea i 2 account familiari
 * (da variabili d'ambiente) e i dati iniziali (reparti, prodotti abituali).
 *
 * Variabili richieste: PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD
 * Variabili opzionali: PB_URL (default http://127.0.0.1:8080),
 *   FAMILY_EMAIL_1/FAMILY_PASSWORD_1/FAMILY_NAME_1 (ripetibili per _2),
 *   SEED_DEMO=1 per dati di esempio (solo sviluppo locale!)
 */

const PB_URL = (process.env.PB_URL || 'http://127.0.0.1:8080').replace(/\/$/, '')
const AUTH_RULE = "@request.auth.id != ''"
const SEED_DEMO = process.env.SEED_DEMO === '1'

function log(...args) {
  console.log('[bootstrap]', ...args)
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${PB_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { status: res.status, ok: res.ok, data }
}

async function adminToken() {
  const email = process.env.PB_ADMIN_EMAIL
  const password = process.env.PB_ADMIN_PASSWORD
  if (!email || !password) {
    throw new Error('PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD sono obbligatorie')
  }
  const res = await api('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: email, password },
  })
  if (!res.ok || !res.data?.token) {
    throw new Error(`Login superuser fallito (${res.status}): ${JSON.stringify(res.data)}`)
  }
  return res.data.token
}

async function getCollection(token, name) {
  const res = await api(`/api/collections/${encodeURIComponent(name)}`, { token })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Lettura collezione ${name} fallita (${res.status})`)
  return res.data
}

async function listRecords(token, collection, query = 'perPage=200') {
  const res = await api(`/api/collections/${collection}/records?${query}`, { token })
  if (!res.ok) return []
  return res.data?.items ?? []
}

async function createRecord(token, collection, body) {
  const res = await api(`/api/collections/${collection}/records`, {
    method: 'POST',
    token,
    body,
  })
  if (!res.ok) {
    throw new Error(`Creazione record in ${collection} fallita (${res.status}): ${JSON.stringify(res.data)}`)
  }
  return res.data
}

const text = (name, required = false) => ({ name, type: 'text', required })
const num = (name) => ({ name, type: 'number' })
const bool = (name) => ({ name, type: 'bool' })
const date = (name) => ({ name, type: 'date' })
const rel = (name, collectionId) => ({
  name,
  type: 'relation',
  collectionId,
  maxSelect: 1,
  cascadeDelete: false,
})

async function ensureCollection(token, spec, opts = {}) {
  const existing = await getCollection(token, spec.name)
  if (existing) {
    log(`collezione ${spec.name} esiste già, la lascio com'è`)
    return existing
  }
  const res = await api('/api/collections', {
    method: 'POST',
    token,
    body: {
      name: spec.name,
      type: 'base',
      fields: spec.fields,
      ...(spec.indexes ? { indexes: spec.indexes } : {}),
      listRule: opts.publicRead ? '' : AUTH_RULE,
      viewRule: opts.publicRead ? '' : AUTH_RULE,
      createRule: AUTH_RULE,
      updateRule: AUTH_RULE,
      deleteRule: AUTH_RULE,
    },
  })
  if (!res.ok) {
    throw new Error(
      `Creazione collezione ${spec.name} fallita (${res.status}): ${JSON.stringify(res.data)}`,
    )
  }
  log(`collezione ${spec.name} creata`)
  return res.data
}

/** Aggiunge un campo a una collezione esistente (per DB già creati). */
async function ensureField(token, collectionName, field) {
  const col = await getCollection(token, collectionName)
  if (!col) return
  if ((col.fields ?? []).some((f) => f.name === field.name)) return
  const res = await api(`/api/collections/${col.id}`, {
    method: 'PATCH',
    token,
    body: { fields: [...(col.fields ?? []), field] },
  })
  if (!res.ok) {
    log(`WARN: aggiunta campo ${field.name} a ${collectionName} non riuscita (${res.status})`)
    return
  }
  log(`campo ${field.name} aggiunto a ${collectionName}`)
}

/** Crea/aggiorna una chiave in app_meta (stato pubblico letto dalla UI). */
async function upsertMeta(token, key, value) {
  const existing = await listRecords(
    token,
    'app_meta',
    `filter=${encodeURIComponent(`key = "${key}"`)}`,
  )
  if (existing.length > 0) {
    const res = await api(`/api/collections/app_meta/records/${existing[0].id}`, {
      method: 'PATCH',
      token,
      body: { value },
    })
    if (!res.ok) log(`WARN: aggiornamento app_meta ${key} fallito (${res.status})`)
    return
  }
  await createRecord(token, 'app_meta', { key, value }).catch((err) =>
    log(`WARN: creazione app_meta ${key} fallita: ${err.message}`),
  )
}

async function ensureUserNameField(token) {
  try {
    const users = await getCollection(token, 'users')
    if (!users) return
    const hasName = (users.fields ?? []).some((f) => f.name === 'name')
    if (hasName) return
    const res = await api(`/api/collections/${users.id}`, {
      method: 'PATCH',
      token,
      body: { fields: [...(users.fields ?? []), text('name')] },
    })
    if (!res.ok) {
      log(`WARN: aggiunta campo "name" agli utenti non riuscita (${res.status}), si continua senza`)
      return
    }
    log('campo "name" aggiunto agli utenti')
  } catch (err) {
    log('WARN: verifica campo name utenti saltata:', err.message)
  }
}

async function closePublicRegistration(token) {
  const users = await getCollection(token, 'users')
  if (!users) return
  if (users.createRule === null) return
  const res = await api(`/api/collections/${users.id}`, {
    method: 'PATCH',
    token,
    body: { createRule: null, listRule: AUTH_RULE, viewRule: AUTH_RULE },
  })
  if (!res.ok) {
    log(`WARN: chiusura registrazione pubblica non riuscita (${res.status})`)
    return
  }
  log('registrazione pubblica utenti chiusa (solo superuser può creare account)')
}

async function ensureFamilyUser(token, suffix) {
  const email = process.env[`FAMILY_EMAIL_${suffix}`]
  const password = process.env[`FAMILY_PASSWORD_${suffix}`]
  const name = process.env[`FAMILY_NAME_${suffix}`] || ''
  if (!email || !password) return null
  const existing = await listRecords(
    token,
    'users',
    `filter=${encodeURIComponent(`email = "${email}"`)}`,
  )
  if (existing.length > 0) {
    log(`utente ${email} esiste già`)
    return existing[0]
  }
  const user = await createRecord(token, 'users', {
    email,
    password,
    passwordConfirm: password,
    ...(name ? { name } : {}),
  })
  log(`utente ${email} creato`)
  return user
}

async function seed(token, ids) {
  // Reparti supermercato: nel DB vivono codice stabile + nome inglese
  // (manutenzione internazionale); la UI mostra l'etichetta tradotta per codice.
  let categories = await listRecords(token, 'categories', 'sort=sort_order')
  const CATEGORY_DEFS = [
    { code: 'produce', name: 'Produce', icon: '🥕' },
    { code: 'dairy', name: 'Dairy & Eggs', icon: '🥛' },
    { code: 'meat', name: 'Meat & Fish', icon: '🥩' },
    { code: 'bakery', name: 'Bakery', icon: '🍞' },
    { code: 'pantry', name: 'Pantry', icon: '🥫' },
    { code: 'frozen', name: 'Frozen', icon: '❄️' },
    { code: 'drinks', name: 'Drinks', icon: '🧃' },
    { code: 'cleaning', name: 'Household Cleaning', icon: '🧹' },
    { code: 'personal', name: 'Personal Care', icon: '🧴' },
  ]
  if (categories.length === 0) {
    for (let i = 0; i < CATEGORY_DEFS.length; i++) {
      const def = CATEGORY_DEFS[i]
      await createRecord(token, 'categories', {
        code: def.code,
        name: def.name,
        icon: def.icon,
        sort_order: i + 1,
      })
    }
    log('reparti iniziali creati')
    categories = await listRecords(token, 'categories', 'sort=sort_order')
  }
  // Migrazione DB esistenti: categorie seminate in italiano -> codice + nome EN
  const LEGACY_IT_NAMES = {
    Ortofrutta: 'produce',
    'Latticini e uova': 'dairy',
    'Carne e pesce': 'meat',
    Panetteria: 'bakery',
    Dispensa: 'pantry',
    Surgelati: 'frozen',
    Bevande: 'drinks',
    'Pulizia casa': 'cleaning',
    'Cura persona': 'personal',
  }
  for (const cat of categories) {
    const code = cat.code || LEGACY_IT_NAMES[cat.name]
    const def = CATEGORY_DEFS.find((d) => d.code === code)
    if (def && (cat.code !== def.code || cat.name !== def.name)) {
      const res = await api(`/api/collections/categories/records/${cat.id}`, {
        method: 'PATCH',
        token,
        body: {
          code: def.code,
          name: def.name,
          icon: def.icon,
          sort_order: cat.sort_order ?? CATEGORY_DEFS.indexOf(def) + 1,
        },
      })
      if (res.ok) {
        cat.code = def.code
        cat.name = def.name
        cat.icon = def.icon
        log(`categoria migrata: ${def.code}`)
      } else {
        log(`WARN: migrazione categoria ${cat.name} fallita (${res.status})`)
      }
    }
  }
  const catByCode = new Map(
    categories.filter((c) => c.code).map((c) => [c.code, c.id]),
  )

  // Prodotti abituali
  const frequents = await listRecords(token, 'frequent_items')
  if (frequents.length === 0) {
    const seedFrequents = [
      ['Latte intero', 'dairy', 1, 'L'],
      ['Uova', 'dairy', 6, 'pz'],
      ['Pane', 'bakery', 1, ''],
      ['Pasta', 'pantry', 1, ''],
      ['Olio extravergine', 'pantry', 1, 'bt'],
      ['Yogurt', 'dairy', 4, 'pz'],
      ['Pomodori pelati', 'pantry', 2, 'scatole'],
      ['Carta igienica', 'cleaning', 1, ''],
      ['Detersivo lavatrice', 'cleaning', 1, ''],
    ]
    for (const [name, catCode, qty, unit] of seedFrequents) {
      await createRecord(token, 'frequent_items', {
        name,
        category: catByCode.get(catCode) || '',
        default_quantity: qty,
        ...(unit ? { unit } : {}),
        is_favorite: true,
      })
    }
    log('prodotti abituali iniziali creati')
  }

  if (!SEED_DEMO) return

  // Dati demo solo per lo sviluppo locale (SEED_DEMO=1)
  const pantry = await listRecords(token, 'pantry_items')
  if (pantry.length === 0) {
    const inDays = (days) => {
      const d = new Date()
      d.setDate(d.getDate() + days)
      const p = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00:00.000Z`
    }
    await createRecord(token, 'pantry_items', {
      name: 'Yogurt greco',
      quantity: 2,
      unit: 'vasetti',
      category: catByName.get('Latticini e uova') || '',
      expiry_date: inDays(2),
    })
    await createRecord(token, 'pantry_items', {
      name: 'Latte intero',
      quantity: 1,
      unit: 'L',
      category: catByName.get('Latticini e uova') || '',
      expiry_date: inDays(9),
    })
    await createRecord(token, 'pantry_items', {
      name: 'Olio extravergine',
      quantity: 1,
      unit: 'bottiglia',
      category: catByName.get('Dispensa') || '',
    })
    log('dispensa demo creata (SEED_DEMO)')
  }

  const tasks = await listRecords(token, 'tasks')
  if (tasks.length === 0) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    await createRecord(token, 'tasks', {
      title: 'Controllare il filtro dell’acqua',
      frequency_type: 'monthly',
      frequency_value: 1,
      is_active: true,
      next_due_date: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')} 12:00:00.000Z`,
      note: 'Demo: si ripete ogni mese dal completamento',
    })
    log('task demo creato (SEED_DEMO)')
  }
  void ids
}

async function main() {
  const token = await adminToken()
  log(`connesso a PocketBase in ${PB_URL}`)

  await ensureUserNameField(token)
  await closePublicRegistration(token)

  const usersCol = await getCollection(token, 'users')
  const usersId = usersCol?.id
  if (!usersId) throw new Error('Collezione users non trovata')

  const familyUser1 = await ensureFamilyUser(token, '1')
  await ensureFamilyUser(token, '2')

  const categories = await ensureCollection(token, {
    name: 'categories',
    fields: [text('name', true), text('code'), text('icon'), num('sort_order')],
  })
  await ensureField(token, 'categories', text('code'))

  await ensureCollection(token, {
    name: 'frequent_items',
    fields: [
      text('name', true),
      rel('category', categories.id),
      num('default_quantity'),
      text('unit'),
      text('note'),
      bool('is_favorite'),
      date('last_used_at'),
    ],
  })

  await ensureCollection(token, {
    name: 'shopping_items',
    fields: [
      text('name', true),
      num('quantity'),
      text('unit'),
      text('note'),
      rel('category', categories.id),
      {
        name: 'status',
        type: 'select',
        values: ['to_buy', 'bought'],
        maxSelect: 1,
        required: true,
      },
      rel('added_by', usersId),
      date('bought_at'),
      num('sort_order'),
    ],
  })

  await ensureCollection(token, {
    name: 'pantry_items',
    fields: [
      text('name', true),
      num('quantity'),
      text('unit'),
      text('note'),
      rel('category', categories.id),
      date('expiry_date'),
      rel('added_by', usersId),
      text('barcode'),
      text('brand'),
      text('food_group'),
      text('image_url'),
      { name: 'nutriments', type: 'json' },
    ],
  })
  // DB creati prima della scansione barcode: aggiungi i campi commerciali/alimentari.
  await ensureField(token, 'pantry_items', text('barcode'))
  await ensureField(token, 'pantry_items', text('brand'))
  await ensureField(token, 'pantry_items', text('food_group'))
  await ensureField(token, 'pantry_items', text('image_url'))
  await ensureField(token, 'pantry_items', { name: 'nutriments', type: 'json' })

  const templates = await ensureCollection(token, {
    name: 'shopping_templates',
    fields: [text('name', true)],
  })

  await ensureCollection(token, {
    name: 'template_items',
    fields: [
      rel('template', templates.id),
      text('name', true),
      num('quantity'),
      text('unit'),
      text('note'),
      rel('category', categories.id),
    ],
  })

  const tasksCol = await ensureCollection(token, {
    name: 'tasks',
    fields: [
      text('title', true),
      text('note'),
      {
        name: 'frequency_type',
        type: 'select',
        values: ['once', 'days', 'weekly', 'monthly'],
        maxSelect: 1,
        required: true,
      },
      num('frequency_value'),
      num('weekday'),
      date('next_due_date'),
      rel('assigned_to', usersId),
      bool('is_active'),
    ],
  })

  await ensureCollection(token, {
    name: 'task_completions',
    fields: [
      rel('task', tasksCol.id),
      text('task_title'),
      rel('completed_by', usersId),
      date('completed_at'),
      text('note'),
    ],
  })
  // DB creati prima dell'introduzione di task_title: aggiungi il campo ora.
  // Serve a mostrare il titolo nello storico anche se il task viene eliminato.
  await ensureField(token, 'task_completions', text('task_title'))

  // --- Fase 2 ---
  await ensureCollection(token, {
    name: 'meal_entries',
    fields: [
      date('entry_date'),
      {
        name: 'slot',
        type: 'select',
        values: ['lunch', 'dinner'],
        maxSelect: 1,
        required: true,
      },
      text('title', true),
      text('notes'),
      { name: 'ingredients', type: 'json' },
      rel('created_by', usersId),
    ],
  })

  await ensureCollection(token, {
    name: 'expenses',
    fields: [
      text('title', true),
      num('amount'),
      rel('paid_by', usersId),
      date('paid_at'),
      {
        name: 'category',
        type: 'select',
        values: ['shopping', 'bills', 'home', 'health', 'leisure', 'other'],
        maxSelect: 1,
      },
      text('note'),
    ],
  })

  await ensureCollection(token, {
    name: 'contacts',
    fields: [
      text('name', true),
      {
        name: 'type',
        type: 'select',
        values: ['emergency', 'professional', 'personal', 'other'],
        maxSelect: 1,
      },
      text('phone'),
      text('email'),
      text('notes'),
    ],
  })

  await ensureCollection(token, {
    name: 'documents',
    fields: [
      text('title', true),
      {
        name: 'category',
        type: 'select',
        values: ['warranty', 'receipt', 'contract', 'other'],
        maxSelect: 1,
      },
      date('expiry_date'),
      {
        name: 'file',
        type: 'file',
        maxSelect: 1,
        maxSize: 10485760,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      },
      text('note'),
      rel('added_by', usersId),
    ],
  })

  // Memoria locale dei prodotti scansionati: se un EAN non è su Open Food
  // Facts, i dati inseriti a mano vengono salvati qui e ritrovati alla
  // prossima scansione dello stesso articolo.
  await ensureCollection(token, {
    name: 'known_products',
    fields: [
      text('barcode', true),
      text('name', true),
      text('brand'),
      num('quantity'),
      text('unit'),
      rel('category', categories.id),
      text('food_group'),
      text('image_url'),
      { name: 'nutriments', type: 'json' },
    ],
    // Niente indice univoco via API (formato rifiutato da PB 0.40):
    // l'unicità per barcode è garantita dall'upsert applicativo (rememberProduct).
  })

  // Stato di setup letto pubblicamente dalla UI (login → pulsante setup).
  // initialized=true solo se esiste almeno un account familiare.
  await ensureCollection(
    token,
    {
      name: 'app_meta',
      fields: [text('key', true), text('value')],
    },
    { publicRead: true },
  )

  await seed(token, { usersId })

  const allUsers = await listRecords(token, 'users')
  await upsertMeta(token, 'initialized', allUsers.length > 0 ? 'true' : 'no-users')
  log(`bootstrap completato${familyUser1 ? ` — primo utente: ${familyUser1.email}` : ''}`)
}

main().catch((err) => {
  console.error('[bootstrap] ERRORE:', err.message)
  process.exit(1)
})
