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

import { randomBytes } from 'node:crypto'

const PB_URL = (process.env.PB_URL || 'http://127.0.0.1:8080').replace(/\/$/, '')
// Regola standard: solo utenti autenticati E attivi. Un membro disattivato
// (is_active=false) viene bloccato dal server su tutte le collezioni dati.
const AUTH_RULE = "@request.auth.id != '' && @request.auth.is_active = true"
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
  if (!col) return false
  if ((col.fields ?? []).some((f) => f.name === field.name)) return false
  const res = await api(`/api/collections/${col.id}`, {
    method: 'PATCH',
    token,
    body: { fields: [...(col.fields ?? []), field] },
  })
  if (!res.ok) {
    log(`WARN: aggiunta campo ${field.name} a ${collectionName} non riuscita (${res.status})`)
    return false
  }
  log(`campo ${field.name} aggiunto a ${collectionName}`)
  return true
}

/**
 * Pulizia volantini scaduti a ogni avvio: sgancia le voci in spesa collegate
 * (restano in lista col prezzo offerta) ed elimina i volantini con validità
 * terminata, file incluso — niente accumuli inutili nel volume.
 */
async function cleanupExpiredFlyers(token) {
  // Data odierna a Roma via formatToParts: il formato stringa di en-CA non è
  // affidabile nel Node Alpine del container (restituisce MM/DD/YYYY).
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type) => parts.find((p) => p.type === type)?.value ?? ''
  const today = `${part('year')}-${part('month')}-${part('day')}`
  const flyers = await listRecords(token, 'flyers', 'perPage=200')
  let removed = 0
  for (const flyer of flyers) {
    const until = (flyer.valid_until ?? '').slice(0, 10)
    if (!until || until >= today) continue
    const linked = await listRecords(
      token,
      'shopping_items',
      `filter=${encodeURIComponent(`flyer = "${flyer.id}"`)}&perPage=200`,
    )
    for (const item of linked) {
      await api(`/api/collections/shopping_items/records/${item.id}`, {
        method: 'PATCH',
        token,
        body: { flyer: '' },
      })
    }
    const del = await api(`/api/collections/flyers/records/${flyer.id}`, {
      method: 'DELETE',
      token,
    })
    if (del.ok) {
      removed++
      log(`volantino scaduto rimosso: ${flyer.supermarket} (valido fino al ${until})`)
    }
  }
  if (removed > 0) log(`pulizia volantini: rimossi ${removed} volantini scaduti`)
}

/** Notifiche più vecchie di 30 giorni: eliminate a ogni avvio (niente accumuli). */
async function cleanupOldNotifications(token) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type) => parts.find((p) => p.type === type)?.value ?? ''
  const today = new Date(`${part('year')}-${part('month')}-${part('day')}T12:00:00.000Z`)
  today.setDate(today.getDate() - 30)
  const threshold = today.toISOString().slice(0, 10)
  const old = await listRecords(
    token,
    'notifications',
    `filter=${encodeURIComponent(`at < "${threshold}"`)}&perPage=200`,
  )
  let removed = 0
  for (const rec of old) {
    const del = await api(`/api/collections/notifications/records/${rec.id}`, {
      method: 'DELETE',
      token,
    })
    if (del.ok) removed++
  }
  if (removed > 0) log(`pulizia notifiche: rimosse ${removed} notifiche oltre i 30 giorni`)
}

/**
 * Token del feed calendario in abbonamento (.ics): collezione non pubblica
 * in scrittura (solo superuser/bootstrap), leggibile dai familiari attivi
 * per mostrare l'URL nella pagina Calendario. Generato una volta sola.
 */
async function ensureFeedToken(token) {
  let col = await getCollection(token, 'app_secrets')
  if (!col) {
    const res = await api('/api/collections', {
      method: 'POST',
      token,
      body: {
        name: 'app_secrets',
        type: 'base',
        fields: [text('key', true), text('value')],
        listRule: AUTH_RULE,
        viewRule: AUTH_RULE,
        createRule: null,
        updateRule: null,
        deleteRule: null,
      },
    })
    if (!res.ok) {
      log(`WARN: creazione collezione app_secrets non riuscita (${res.status})`)
      return
    }
    col = res.data
    log('collezione app_secrets creata')
  }
  const existing = await listRecords(
    token,
    'app_secrets',
    `filter=${encodeURIComponent(`key = "calendar_feed_token"`)}`,
  )
  if (existing.length === 0) {
    await createRecord(token, 'app_secrets', {
      key: 'calendar_feed_token',
      value: randomBytes(24).toString('hex'),
    })
    log('token feed calendario generato')
  }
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

/**
 * Backfill ruoli/stato per utenti esistenti: primo utente senza ruolo marcato
 * admin (setup guidato/env), gli altri member. `is_active` è un campo custom
 * (PocketBase 0.40 non espone `active`): false blocca l'accesso via regole API
 * senza cancellare lo storico. Quando is_active è stato appena aggiunto
 * (activateAll), tutti gli utenti esistenti vengono riattivati una tantum.
 */
async function backfillUserRoles(token, activateAll = false) {
  const users = await listRecords(token, 'users')
  let hasAdmin = users.some((u) => u.role === 'admin')
  for (const u of users) {
    const patch = {}
    if (!u.role) {
      patch.role = hasAdmin ? 'member' : 'admin'
      if (!hasAdmin) hasAdmin = true
    }
    if (activateAll || u.is_active === undefined) patch.is_active = true
    if (Object.keys(patch).length > 0) {
      await api(`/api/collections/users/records/${u.id}`, {
        method: 'PATCH',
        token,
        body: patch,
      })
    }
  }
}

const ADMIN_CREATE_RULE = '@request.auth.role = "admin" && @request.auth.is_active = true'

const DATA_COLLECTIONS = [
  'categories',
  'frequent_items',
  'shopping_items',
  'pantry_items',
  'shopping_templates',
  'template_items',
  'tasks',
  'task_completions',
  'meal_entries',
  'expenses',
  'contacts',
  'documents',
  'known_products',
  'flyers',
  'calendar_notes',
  'notifications',
]

/**
 * Migra le regole delle collezioni dati esistenti alla versione con
 * is_active (le collezioni nuove nascono già con quella regola).
 * app_meta è esclusa: deve restare leggibile pubblicamente.
 */
async function applyActiveRules(token) {
  const LEGACY_AUTH_RULE = "@request.auth.id != ''"
  let updated = 0
  for (const name of DATA_COLLECTIONS) {
    const col = await getCollection(token, name)
    if (!col) continue
    const rules = [col.listRule, col.viewRule, col.createRule, col.updateRule, col.deleteRule]
    if (!rules.includes(LEGACY_AUTH_RULE)) continue
    const res = await api(`/api/collections/${col.id}`, {
      method: 'PATCH',
      token,
      body: {
        listRule: AUTH_RULE,
        viewRule: AUTH_RULE,
        createRule: AUTH_RULE,
        updateRule: AUTH_RULE,
        deleteRule: AUTH_RULE,
      },
    })
    if (res.ok) updated++
    else log(`WARN: migrazione regole ${name} fallita (${res.status})`)
  }
  if (updated > 0) log(`regole di accesso aggiornate (is_active) su ${updated} collezioni`)
}

const WRITE_RULE =
  "@request.auth.id != '' && @request.auth.is_active = true && @request.auth.role != 'limited'"

/**
 * Profili limitati ("sola lettura/spunta", es. ragazzi): lettura per tutti
 * gli attivi; scritture complete solo ad admin/member. Eccezioni per le
 * spunte quotidiane: aggiornamento voci spesa (comprato/in lista),
 * completamento task, passo quantità in dispensa (update pantry/shopping),
 * memoria prodotti e notifiche (generate anche dalle spunte).
 * Idempotente: riapplicata a ogni avvio.
 */
async function applyLimitedRules(token) {
  // Il ruolo "limited" deve esistere tra i valori consentiti del campo role.
  const usersCol = await getCollection(token, 'users')
  if (usersCol) {
    const fields = (usersCol.fields ?? []).map((f) =>
      f.name === 'role' && Array.isArray(f.values) && !f.values.includes('limited')
        ? { ...f, values: [...f.values, 'limited'] }
        : f,
    )
    await api(`/api/collections/${usersCol.id}`, { method: 'PATCH', token, body: { fields } })
  }

  const perCollection = {
    shopping_items: { createRule: WRITE_RULE, updateRule: AUTH_RULE, deleteRule: WRITE_RULE },
    pantry_items: { createRule: WRITE_RULE, updateRule: AUTH_RULE, deleteRule: WRITE_RULE },
    task_completions: { createRule: AUTH_RULE, updateRule: WRITE_RULE, deleteRule: WRITE_RULE },
    known_products: { createRule: AUTH_RULE, updateRule: AUTH_RULE, deleteRule: WRITE_RULE },
    notifications: { createRule: AUTH_RULE, updateRule: WRITE_RULE, deleteRule: WRITE_RULE },
  }
  for (const name of DATA_COLLECTIONS) {
    const col = await getCollection(token, name)
    if (!col) continue
    const specific = perCollection[name] ?? {
      createRule: WRITE_RULE,
      updateRule: WRITE_RULE,
      deleteRule: WRITE_RULE,
    }
    const res = await api(`/api/collections/${col.id}`, {
      method: 'PATCH',
      token,
      body: { listRule: AUTH_RULE, viewRule: AUTH_RULE, ...specific },
    })
    if (!res.ok) log(`WARN: regole profilo limitato su ${name} fallite (${res.status})`)
  }
  log('regole profilo limitato applicate alle collezioni dati')
}

/**
 * Registrazione pubblica chiusa: crea account solo un utente con ruolo
 * admin (o un superuser). La modifica dei profili è riservata agli admin.
 */
async function restrictUserCreationToAdmins(token) {
  const users = await getCollection(token, 'users')
  if (!users) return
  if (users.createRule === ADMIN_CREATE_RULE && users.updateRule === ADMIN_CREATE_RULE) return
  const res = await api(`/api/collections/${users.id}`, {
    method: 'PATCH',
    token,
    body: {
      createRule: ADMIN_CREATE_RULE,
      updateRule: ADMIN_CREATE_RULE,
      listRule: AUTH_RULE,
      viewRule: AUTH_RULE,
    },
  })
  if (!res.ok) {
    log(`WARN: restrizione creazione account non riuscita (${res.status})`)
    return
  }
  log('creazione account riservata agli admin familiari (superuser incluso)')
}

async function ensureFamilyUser(token, suffix) {
  const email = process.env[`FAMILY_EMAIL_${suffix}`]
  const password = process.env[`FAMILY_PASSWORD_${suffix}`]
  // In demo (SEED_DEMO=1) i due utenti familiari hanno nomi propri di
  // default, così i dati di esempio mostrano persone invece di ruoli.
  const demoName = suffix === '1' ? 'Mario' : suffix === '2' ? 'Nicholas' : ''
  const name = process.env[`FAMILY_NAME_${suffix}`] || (SEED_DEMO ? demoName : '')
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
    role: suffix === '1' ? 'admin' : 'member',
    is_active: true,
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
  const isoDaysAgo = (days) => {
    const d = new Date()
    d.setDate(d.getDate() - days)
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00:00.000Z`
  }
  const demoUsers = ids.familyUsers ?? []
  const demoUser1 = demoUsers[0]?.id || ''
  const demoUser2 = demoUsers[1]?.id || demoUser1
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
      category: catByCode.get('dairy') || '',
      expiry_date: inDays(2),
    })
    await createRecord(token, 'pantry_items', {
      name: 'Latte intero',
      quantity: 1,
      unit: 'L',
      category: catByCode.get('dairy') || '',
      expiry_date: inDays(9),
    })
    await createRecord(token, 'pantry_items', {
      name: 'Olio extravergine',
      quantity: 1,
      unit: 'bottiglia',
      category: catByCode.get('pantry') || '',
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

  // Storico spesa demo: alimenta abitudini e suggerimenti (Home/Spesa)
  const shoppingDemo = await listRecords(token, 'shopping_items')
  if (shoppingDemo.length === 0) {
    const bought = (name, quantity, unit, catCode, daysAgo) => ({
      name,
      quantity,
      ...(unit ? { unit } : {}),
      status: 'bought',
      bought_at: isoDaysAgo(daysAgo),
      category: catByCode.get(catCode) || '',
      ...(demoUser1 ? { added_by: demoUser1 } : {}),
    })
    const rows = [
      bought('Latte intero', 1, 'L', 'dairy', 2),
      bought('Latte intero', 1, 'L', 'dairy', 9),
      bought('Latte intero', 1, 'L', 'dairy', 16),
      bought('Pasta', 500, 'g', 'pantry', 3),
      bought('Pasta', 500, 'g', 'pantry', 10),
      bought('Pasta', 500, 'g', 'pantry', 17),
      bought('Pasta', 500, 'g', 'pantry', 24),
      bought('Pomodori pelati', 2, 'scatole', 'pantry', 5),
      bought('Pomodori pelati', 2, 'scatole', 'pantry', 19),
      bought('Uova', 6, 'pz', 'dairy', 4),
      bought('Uova', 6, 'pz', 'dairy', 18),
      bought('Pane', 1, '', 'bakery', 1),
      bought('Pane', 1, '', 'bakery', 8),
      bought('Pane', 1, '', 'bakery', 15),
    ]
    for (const row of rows) await createRecord(token, 'shopping_items', row)
    await createRecord(token, 'shopping_items', {
      name: 'Latte intero',
      quantity: 1,
      unit: 'L',
      status: 'to_buy',
      category: catByCode.get('dairy') || '',
      ...(demoUser1 ? { added_by: demoUser1 } : {}),
    })
    log('storico spesa demo creato (SEED_DEMO)')
  }

  // Menu storico demo: alimenta chip piatti e ingredienti suggeriti nel planning
  const mealsDemo = await listRecords(token, 'meal_entries')
  if (mealsDemo.length === 0) {
    const meal = (title, daysAgo, slot, ingredients) => ({
      title,
      slot,
      entry_date: isoDaysAgo(daysAgo),
      ingredients,
      ...(demoUser1 ? { created_by: demoUser1 } : {}),
    })
    await createRecord(token, 'meal_entries', meal('Pasta al pomodoro', 4, 'lunch', [
      { name: 'Pasta', quantity: 500, unit: 'g' },
      { name: 'Pomodoro', quantity: 400, unit: 'g' },
    ]))
    await createRecord(token, 'meal_entries', meal('Pasta al pomodoro', 18, 'lunch', [
      { name: 'Pasta', quantity: 500, unit: 'g' },
      { name: 'Pomodoro', quantity: 400, unit: 'g' },
    ]))
    await createRecord(token, 'meal_entries', meal('Pollo al forno', 7, 'dinner', [
      { name: 'Pollo', quantity: 800, unit: 'g' },
      { name: 'Patate', quantity: 600, unit: 'g' },
    ]))
    await createRecord(token, 'meal_entries', meal('Insalata di riso', 12, 'lunch', [
      { name: 'Riso', quantity: 300, unit: 'g' },
      { name: 'Tonno', quantity: 160, unit: 'g' },
    ]))
    log('menu demo creato (SEED_DEMO)')
  }

  // Spese demo del mese corrente
  const expensesDemo = await listRecords(token, 'expenses')
  if (expensesDemo.length === 0 && demoUser1) {
    await createRecord(token, 'expenses', {
      title: 'Bolletta luce',
      amount: 84.5,
      category: 'bills',
      paid_by: demoUser1,
      paid_at: isoDaysAgo(3),
    })
    await createRecord(token, 'expenses', {
      title: 'Spesa settimanale',
      amount: 62.3,
      category: 'shopping',
      paid_by: demoUser2,
      paid_at: isoDaysAgo(6),
    })
    await createRecord(token, 'expenses', {
      title: 'Detersivo lavatrice',
      amount: 12.99,
      category: 'home',
      paid_by: demoUser1,
      paid_at: isoDaysAgo(10),
    })
    log('spese demo create (SEED_DEMO)')
  }

  // Contatti demo
  const contactsDemo = await listRecords(token, 'contacts')
  if (contactsDemo.length === 0) {
    await createRecord(token, 'contacts', { name: 'Idraulico Mario', type: 'professional', phone: '333 000 0000', notes: 'Demo' })
    await createRecord(token, 'contacts', { name: 'Pediatra', type: 'professional', phone: '333 000 0001', notes: 'Demo' })
    await createRecord(token, 'contacts', { name: 'Nonna', type: 'personal', phone: '333 000 0002', notes: 'Demo' })
    log('contatti demo creati (SEED_DEMO)')
  }

  // Prodotto noto demo: il caso reale delle barrette (EAN sul fronte)
  const knownDemo = await listRecords(token, 'known_products')
  if (knownDemo.length === 0) {
    await createRecord(token, 'known_products', {
      barcode: '8003170104297',
      name: 'Barretta Di Riso E Frumento Integrale Ai Frutti Rossi',
      brand: 'Piacersi CONAD',
      quantity: 129,
      unit: 'g',
      category: catByCode.get('pantry') || '',
      food_group: 'dolci',
      nutriments: { 'energy-kcal_100g': 400 },
    })
    log('prodotto noto demo creato (SEED_DEMO)')
  }

  // Documento demo con upload minimo
  const docsDemo = await listRecords(token, 'documents')
  if (docsDemo.length === 0) {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    )
    const form = new FormData()
    form.append('title', 'Garanzia lavatrice (demo)')
    form.append('category', 'warranty')
    const d = new Date()
    d.setDate(d.getDate() + 180)
    const p = (n) => String(n).padStart(2, '0')
    form.append('expiry_date', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00:00.000Z`)
    if (demoUser1) form.append('added_by', demoUser1)
    form.append('file', new Blob([png], { type: 'image/png' }), 'garanzia-demo.png')
    const res = await fetch(`${PB_URL}/api/collections/documents/records`, {
      method: 'POST',
      headers: { Authorization: token },
      body: form,
    })
    if (res.ok) log('documento demo creato (SEED_DEMO)')
    else log(`WARN: documento demo fallito (${res.status})`)
  }
}

async function main() {
  const token = await adminToken()
  log(`connesso a PocketBase in ${PB_URL}`)

  await ensureUserNameField(token)
  const roleFieldAdded = await ensureField(token, 'users', {
    name: 'role',
    type: 'select',
    values: ['admin', 'member'],
    maxSelect: 1,
  })
  const activeFieldAdded = await ensureField(token, 'users', bool('is_active'))

  const usersCol = await getCollection(token, 'users')
  const usersId = usersCol?.id
  if (!usersId) throw new Error('Collezione users non trovata')

  const familyUser1 = await ensureFamilyUser(token, '1')
  const familyUser2 = await ensureFamilyUser(token, '2')
  await backfillUserRoles(token, roleFieldAdded || activeFieldAdded)
  await restrictUserCreationToAdmins(token)
  await applyActiveRules(token)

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
      text('nutriscore'),
      num('nova_group'),
      { name: 'roles', type: 'json' },
    ],
  })
  // DB creati prima della scansione barcode: aggiungi i campi commerciali/alimentari.
  await ensureField(token, 'pantry_items', text('barcode'))
  await ensureField(token, 'pantry_items', text('brand'))
  await ensureField(token, 'pantry_items', text('food_group'))
  await ensureField(token, 'pantry_items', text('image_url'))
  await ensureField(token, 'pantry_items', { name: 'nutriments', type: 'json' })
  await ensureField(token, 'pantry_items', text('nutriscore'))
  await ensureField(token, 'pantry_items', num('nova_group'))
  await ensureField(token, 'pantry_items', { name: 'roles', type: 'json' })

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
      // Scadenza pagamento (bollette da pagare): vuota = nessun promemoria.
      date('due_date'),
      // Valuta dell'importo (ISO 4217), scelta alla registrazione.
      text('currency'),
      {
        name: 'category',
        type: 'select',
        values: ['shopping', 'bills', 'home', 'health', 'leisure', 'other'],
        maxSelect: 1,
      },
      text('note'),
    ],
  })
  await ensureField(token, 'expenses', date('due_date'))
  await ensureField(token, 'expenses', text('currency'))

  // Note e piccoli promemoria sul calendario interno.
  await ensureCollection(token, {
    name: 'calendar_notes',
    fields: [
      text('title', true),
      text('note'),
      { name: 'date', type: 'date', required: true },
      rel('added_by', usersId),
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

  const documentsCol = await ensureCollection(token, {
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
  // Scontrino collegato alla spesa (anteprima in-app dal documento).
  await ensureField(token, 'expenses', rel('receipt', documentsCol.id))

  // Volantini offerte dei supermercati: foto/PDF caricati dalla spesa, da
  // cui si selezionano i prodotti in offerta (shopping_items.flyer).
  const flyers = await ensureCollection(token, {
    name: 'flyers',
    fields: [
      text('supermarket', true),
      {
        name: 'file',
        type: 'file',
        maxSelect: 1,
        maxSize: 10485760,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      },
      date('valid_from'),
      date('valid_until'),
      text('note'),
      // Testo/Markdown estratto dal PDF nel browser all'upload: pochi KB,
      // rileggibile in futuro senza riaprire il file originale.
      { name: 'extracted_text', type: 'text', max: 200000 },
      rel('added_by', usersId),
    ],
  })
  await ensureField(token, 'flyers', { name: 'extracted_text', type: 'text', max: 200000 })
  await ensureField(token, 'shopping_items', rel('flyer', flyers.id))
  await ensureField(token, 'shopping_items', num('offer_price'))
  await cleanupExpiredFlyers(token)

  // Notifiche in-app (centro notifiche): create dai client a ogni mutazione
  // rilevante, lette in realtime dagli altri dispositivi. Pulizia a 30 giorni.
  await ensureCollection(token, {
    name: 'notifications',
    fields: [
      rel('actor', usersId),
      text('actor_name'),
      text('verb'),
      text('collection'),
      text('target_title'),
      {
        name: 'source',
        type: 'select',
        values: ['ui', 'voice'],
        maxSelect: 1,
      },
      { name: 'at', type: 'date', required: true },
    ],
  })
  await cleanupOldNotifications(token)
  await ensureFeedToken(token)
  await applyLimitedRules(token)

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
      text('nutriscore'),
      num('nova_group'),
      { name: 'roles', type: 'json' },
      { name: 'categories_tags', type: 'json' },
      text('pnns1'),
      text('pnns2'),
    ],
    // Niente indice univoco via API (formato rifiutato da PB 0.40):
    // l'unicità per barcode è garantita dall'upsert applicativo (rememberProduct).
  })

  await ensureField(token, 'known_products', text('nutriscore'))
  await ensureField(token, 'known_products', num('nova_group'))
  await ensureField(token, 'known_products', { name: 'roles', type: 'json' })
  await ensureField(token, 'known_products', { name: 'categories_tags', type: 'json' })
  await ensureField(token, 'known_products', text('pnns1'))
  await ensureField(token, 'known_products', text('pnns2'))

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

  await seed(token, {
    usersId,
    familyUsers: [familyUser1, familyUser2].filter(Boolean),
  })

  const allUsers = await listRecords(token, 'users')
  await upsertMeta(token, 'initialized', allUsers.length > 0 ? 'true' : 'no-users')
  log(`bootstrap completato${familyUser1 ? ` — primo utente: ${familyUser1.email}` : ''}`)
}

main().catch((err) => {
  console.error('[bootstrap] ERRORE:', err.message)
  process.exit(1)
})
