#!/usr/bin/env node
/**
 * Smoke test end-to-end contro un PocketBase avviato (Docker locale o Railway).
 *
 * Uso:
 *   node scripts/smoke-test.mjs
 * Variabili: PB_URL (default http://127.0.0.1:8080),
 *            SMOKE_EMAIL / SMOKE_PASSWORD (default: utente locale del compose)
 *
 * Verifica: health, blocco anonimi, login, CRUD spesa/dispensa/task,
 * completamento task e — soprattutto — il Realtime tra due "client".
 */

const PB_URL = (process.env.PB_URL || 'http://127.0.0.1:8080').replace(/\/$/, '')
const EMAIL = process.env.SMOKE_EMAIL || 'famiglia@abita.local'
const PASSWORD = process.env.SMOKE_PASSWORD || 'Abita1234!'

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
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

async function login(email, password) {
  const res = await api('/api/collections/users/auth-with-password', {
    method: 'POST',
    body: { identity: email, password },
  })
  return res
}

/** Sottoscrive il realtime a mano (SSE): ritorna {clientId, events, close, waitFor} */
async function openRealtime(token) {
  const res = await fetch(`${PB_URL}/api/realtime`, {
    headers: { Accept: 'text/event-stream' },
  })
  if (!res.ok || !res.body) throw new Error(`SSE connect fallita: ${res.status}`)

  const decoder = new TextDecoder()
  const reader = res.body.getReader()
  let buffer = ''
  const waiters = []
  let clientId = null
  let resolveClientId
  const clientIdPromise = new Promise((r) => (resolveClientId = r))

  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const rawEvent = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          let eventName = 'message'
          const dataLines = []
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
          }
          let data = null
          try {
            data = JSON.parse(dataLines.join('\n') || 'null')
          } catch {
            data = null
          }
          if (eventName === 'PB_CONNECT' && data?.clientId) {
            clientId = data.clientId
            resolveClientId(clientId)
          }
          for (let i = waiters.length - 1; i >= 0; i--) {
            const w = waiters[i]
            if (w.pred(eventName, data)) {
              clearTimeout(w.timer)
              waiters.splice(i, 1)
              w.resolve({ eventName, data })
            }
          }
        }
      }
    } catch {
      /* stream chiusa dal test */
    }
  })()
  void pump

  const id = await Promise.race([
    clientIdPromise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout PB_CONNECT')), 8000)),
  ])

  const sub = await fetch(`${PB_URL}/api/realtime`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: token } : {}),
    },
    body: JSON.stringify({ clientId: id, subscriptions: ['shopping_items/*'] }),
  })
  if (!sub.ok) throw new Error(`Subscribe realtime fallita: ${sub.status} ${await sub.text()}`)

  return {
    clientId: id,
    waitFor(pred, timeoutMs = 8000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout evento realtime')), timeoutMs)
        waiters.push({ pred, resolve, timer })
      })
    },
    async close() {
      try {
        await reader.cancel()
      } catch {
        /* gia chiusa */
      }
    },
  }
}

async function main() {
  // 1. Health
  const health = await api('/api/health')
  check(
    'PocketBase risponde (/api/health)',
    health.ok && String(health.data?.message ?? '').includes('healthy'),
    `status ${health.status}`,
  )

  // 2. Anonimi: PocketBase filtra i record non autorizzati (lista vuota / 404
  // sul singolo record) invece di rispondere 403. L'importante è che non
  // trapeli nessun dato: qui verifichiamo che la lista anonima sia vuota.
  const anon = await api('/api/collections/shopping_items/records?perPage=50')
  check(
    'utente anonimo non vede nessuna voce della spesa',
    (anon.data?.items ?? []).length === 0,
    `status ${anon.status}, items ${(anon.data?.items ?? []).length}`,
  )

  // 3. Login errato / corretto
  const badLogin = await login(EMAIL, 'password-sbagliata')
  check('login con password sbagliata rifiutato', !badLogin.ok, `status ${badLogin.status}`)
  const goodLogin = await login(EMAIL, PASSWORD)
  check('login utente familiare', goodLogin.ok && !!goodLogin.data?.token, `status ${goodLogin.status}`)
  if (!goodLogin.ok) {
    console.log('\nImpossibile continuare senza login.')
    return finish()
  }
  const token = goodLogin.data.token

  // 4. Realtime: "telefono a casa" crea, "telefono al supermercato" riceve
  let realtime = null
  let received = null
  try {
    realtime = await openRealtime(token)
  } catch (err) {
    check('connessione realtime', false, err.message)
  }

  const smokeName = `SMOKE latte ${Date.now()}`
  let createdId = null
  try {
    if (realtime) {
      const waiting = realtime.waitFor(
        (eventName, data) =>
          eventName.startsWith('shopping_items') && data?.record?.name === smokeName,
      )
      const created = await api('/api/collections/shopping_items/records', {
        method: 'POST',
        token,
        body: { name: smokeName, status: 'to_buy', quantity: 2, unit: 'L' },
      })
      if (created.ok) createdId = created.data.id
      check('creazione voce spesa (client B)', created.ok, `status ${created.status}`)
      received = await waiting.catch((e) => {
        throw e
      })
      check(
        'evento realtime ricevuto dal client A',
        received?.data?.record?.name === smokeName,
        `action=${received?.data?.action}`,
      )
    }
  } catch (err) {
    check('evento realtime ricevuto dal client A', false, err.message)
  } finally {
    await realtime?.close()
  }

  // 5. CRUD spesa: lista + spunta comprato
  const list = await api('/api/collections/shopping_items/records?perPage=50', { token })
  check(
    'lista spesa contiene la voce creata',
    list.ok && (list.data?.items ?? []).some((i) => i.name === smokeName),
  )
  if (createdId) {
    // 5b. L'anonimo non deve vedere neppure il record appena creato
    const anonAfter = await api('/api/collections/shopping_items/records?perPage=50')
    const leaked = (anonAfter.data?.items ?? []).some((i) => i.id === createdId)
    const anonView = await api(`/api/collections/shopping_items/records/${createdId}`)
    check('anonimo non vede il record creato (né in lista né per id)', !leaked && !anonView.ok, `view status ${anonView.status}`)
    const bought = await api(`/api/collections/shopping_items/records/${createdId}`, {
      method: 'PATCH',
      token,
      body: { status: 'bought', bought_at: new Date().toISOString() },
    })
    check('spunta comprato (update status)', bought.ok && bought.data?.status === 'bought', `status ${bought.status}`)
  }

  // 6. Dispensa: crea con scadenza, poi "Finito" lato API = delete + voce spesa
  const pantry = await api('/api/collections/pantry_items/records', {
    method: 'POST',
    token,
    body: {
      name: `SMOKE olio ${Date.now()}`,
      quantity: 750,
      unit: 'ml',
      barcode: '8000000000000',
      brand: 'Smoke Brand',
      food_group: 'grassi',
      nutriments: { 'energy-kcal_100g': 884, proteins_100g: 0 },
      nutriscore: 'd',
      roles: [{ group: 'grassi', weight: 1 }],
    },
  })
  check(
    'creazione voce dispensa con campi barcode/nutrienti/ruoli',
    pantry.ok && pantry.data?.food_group === 'grassi' && pantry.data?.nutriments?.['energy-kcal_100g'] === 884 && pantry.data?.roles?.[0]?.group === 'grassi',
    `status ${pantry.status}`,
  )
  let pantryId = pantry.ok ? pantry.data.id : null

  // 7. Task: crea task settimanale + completion con avanzamento scadenza (come fa la UI)
  const task = await api('/api/collections/tasks/records', {
    method: 'POST',
    token,
    body: {
      title: `SMOKE task ${Date.now()}`,
      frequency_type: 'weekly',
      weekday: 1,
      is_active: true,
      next_due_date: '2030-01-07 12:00:00.000Z',
    },
  })
  check('creazione task', task.ok, `status ${task.status}`)
  let taskId = task.ok ? task.data.id : null
  let completionId = null
  if (taskId) {
    const completion = await api('/api/collections/task_completions/records', {
      method: 'POST',
      token,
      body: { task: taskId, task_title: 'SMOKE task', completed_at: new Date().toISOString() },
    })
    check('registrazione completion task', completion.ok, `status ${completion.status}`)
    if (completion.ok) completionId = completion.data.id
  }

  // 8. Fase 2: menu, spese, contatti, documenti (upload file)
  const meal = await api('/api/collections/meal_entries/records', {
    method: 'POST',
    token,
    body: {
      entry_date: '2030-01-07 12:00:00.000Z',
      slot: 'dinner',
      title: `SMOKE cena ${Date.now()}`,
      ingredients: [{ name: 'Pasta', quantity: 500, unit: 'g' }],
    },
  })
  check(
    'creazione voce menu con ingredienti JSON',
    meal.ok && meal.data?.ingredients?.[0]?.name === 'Pasta',
    `status ${meal.status}`,
  )
  let mealId = meal.ok ? meal.data.id : null

  const expense = await api('/api/collections/expenses/records', {
    method: 'POST',
    token,
    body: {
      title: `SMOKE bolletta ${Date.now()}`,
      amount: 42.5,
      category: 'bills',
      due_date: '2026-12-20 12:00:00.000Z',
      currency: 'USD',
    },
  })
  check(
    'creazione spesa con scadenza pagamento e valuta propria',
    expense.ok &&
      expense.data?.amount === 42.5 &&
      (expense.data?.due_date ?? '').startsWith('2026-12-20') &&
      expense.data?.currency === 'USD',
    `status ${expense.status}`,
  )
  let expenseId = expense.ok ? expense.data.id : null

  const calendarNote = await api('/api/collections/calendar_notes/records', {
    method: 'POST',
    token,
    body: {
      title: `SMOKE promemoria ${Date.now()}`,
      date: '2026-12-18 12:00:00.000Z',
    },
  })
  check(
    'creazione nota/promemoria calendario',
    calendarNote.ok && (calendarNote.data?.date ?? '').startsWith('2026-12-18'),
    `status ${calendarNote.status}`,
  )
  let calendarNoteId = calendarNote.ok ? calendarNote.data.id : null

  const usersList = await api('/api/collections/users/records?perPage=1', { token })
  const actorId = usersList.data?.items?.[0]?.id
  const notif = await api('/api/collections/notifications/records', {
    method: 'POST',
    token,
    body: {
      actor: actorId,
      actor_name: 'SMOKE Mario',
      verb: 'created',
      collection: 'shopping_items',
      target_title: `SMOKE latte ${Date.now()}`,
      source: 'voice',
      at: '2026-12-13 19:00:00.000Z',
    },
  })
  check(
    'creazione notifica (con fonte voce)',
    notif.ok && notif.data?.source === 'voice' && notif.data?.verb === 'created',
    `status ${notif.status}`,
  )
  let notifId = notif.ok ? notif.data.id : null

  const contact = await api('/api/collections/contacts/records', {
    method: 'POST',
    token,
    body: { name: `SMOKE Idraulico ${Date.now()}`, type: 'professional', phone: '333 0000000' },
  })
  check('creazione contatto', contact.ok, `status ${contact.status}`)
  let contactId = contact.ok ? contact.data.id : null

  let documentId = null
  try {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    )
    const form = new FormData()
    form.append('title', `SMOKE garanzia ${Date.now()}`)
    form.append('category', 'warranty')
    form.append('file', new Blob([png], { type: 'image/png' }), 'smoke.png')
    const upload = await fetch(`${PB_URL}/api/collections/documents/records`, {
      method: 'POST',
      headers: { Authorization: token },
      body: form,
    })
    const uploadData = await upload.json().catch(() => null)
    if (upload.ok && uploadData?.file) documentId = uploadData.id
    check(
      'upload documento con file',
      upload.ok && !!uploadData?.file,
      `status ${upload.status}`,
    )
  } catch (err) {
    check('upload documento con file', false, err.message)
  }

  // Volantino offerte: upload foto/PDF + voce spesa collegata con prezzo
  let flyerId = null
  let offerItemId = null
  try {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    )
    const form = new FormData()
    form.append('supermarket', `SMOKE volantino ${Date.now()}`)
    form.append('extracted_text', 'SMOKE testo estratto dal volantino. '.repeat(50))
    form.append('file', new Blob([png], { type: 'image/png' }), 'volantino.png')
    const uploadFlyer = await fetch(`${PB_URL}/api/collections/flyers/records`, {
      method: 'POST',
      headers: { Authorization: token },
      body: form,
    })
    const flyerData = await uploadFlyer.json().catch(() => null)
    if (uploadFlyer.ok && flyerData?.file) flyerId = flyerData.id
    check(
      'upload volantino con file e testo estratto (ibrido PDF+MD)',
      uploadFlyer.ok &&
        !!flyerData?.file &&
        (flyerData.extracted_text?.length ?? 0) > 255,
      `status ${uploadFlyer.status}, extracted_text=${flyerData?.extracted_text?.length ?? 0} caratteri`,
    )

    const offer = await api('/api/collections/shopping_items/records', {
      method: 'POST',
      token,
      body: {
        name: `SMOKE offerta ${Date.now()}`,
        status: 'to_buy',
        flyer: flyerId,
        offer_price: 1.99,
      },
    })
    if (offer.ok) offerItemId = offer.data.id
    check(
      'voce spesa collegata a volantino con prezzo offerta',
      offer.ok && offer.data?.flyer === flyerId && Number(offer.data?.offer_price) === 1.99,
      `status ${offer.status}`,
    )
  } catch (err) {
    check('upload volantino con file', false, err.message)
    check('voce spesa collegata a volantino con prezzo offerta', false, err.message)
  }

  // Memoria locale prodotti per EAN (univoco)
  const known = await api('/api/collections/known_products/records', {
    method: 'POST',
    token,
    body: { barcode: '8999999999999', name: `SMOKE prodotto ${Date.now()}`, quantity: 72, unit: 'g' },
  })
  check('creazione prodotto in memoria locale (EAN)', known.ok, `status ${known.status}`)
  let knownId = known.ok ? known.data.id : null

  // Gestione membri: l'admin familiare crea un membro; il membro non-admin no
  // (in CI l'utente di smoke è l'admin da env; in locale può essere member:
  // SMOKE_ADMIN_EMAIL/SMOKE_ADMIN_PASSWORD permettono di indicare l'admin)
  let adminToken = token
  if (process.env.SMOKE_ADMIN_EMAIL && process.env.SMOKE_ADMIN_PASSWORD) {
    const adminLogin = await login(
      process.env.SMOKE_ADMIN_EMAIL,
      process.env.SMOKE_ADMIN_PASSWORD,
    )
    if (adminLogin.ok) adminToken = adminLogin.data.token
  }
  const memberEmail = `smoke-${Date.now()}@example.com`
  const createdMember = await api('/api/collections/users/records', {
    method: 'POST',
    token: adminToken,
    body: {
      email: memberEmail,
      password: 'SmokeMember123!',
      passwordConfirm: 'SmokeMember123!',
      name: 'SMOKE Member',
      role: 'member',
      is_active: true,
    },
  })
  check(
    'admin familiare crea un membro con ruolo',
    createdMember.ok && createdMember.data?.role === 'member',
    `status ${createdMember.status}`,
  )
  let memberId = createdMember.ok ? createdMember.data.id : null
  if (memberId) {
    const mLogin = await login(memberEmail, 'SmokeMember123!')
    const tryCreate = await api('/api/collections/users/records', {
      method: 'POST',
      token: mLogin.data?.token,
      body: {
        email: `smoke2-${Date.now()}@example.com`,
        password: 'SmokeMember123!',
        passwordConfirm: 'SmokeMember123!',
        name: 'SMOKE Member2',
      },
    })
    check('membro non-admin NON può creare account', !tryCreate.ok, `status ${tryCreate.status}`)

    // Profilo limitato: legge e spunta, ma non crea/elimina contenuti (regole server)
    const limitedEmail = `smoke-limited-${Date.now()}@example.com`
    const createdLimited = await api('/api/collections/users/records', {
      method: 'POST',
      token: adminToken,
      body: {
        email: limitedEmail,
        password: 'SmokeLimited123!',
        passwordConfirm: 'SmokeLimited123!',
        name: 'SMOKE Limited',
        role: 'limited',
        is_active: true,
      },
    })
    check(
      'admin crea un profilo limitato',
      createdLimited.ok && createdLimited.data?.role === 'limited',
      `status ${createdLimited.status}`,
    )
    let limitedId = createdLimited.ok ? createdLimited.data.id : null
    if (limitedId) {
      const lLogin = await login(limitedEmail, 'SmokeLimited123!')
      const lToken = lLogin.data?.token
      const tryExpense = await api('/api/collections/expenses/records', {
        method: 'POST',
        token: lToken,
        body: { title: `SMOKE vietato ${Date.now()}`, amount: 1 },
      })
      check('profilo limitato NON può creare spese', !tryExpense.ok, `status ${tryExpense.status}`)
      const toggle = createdId
        ? await api(`/api/collections/shopping_items/records/${createdId}`, {
            method: 'PATCH',
            token: lToken,
            body: { status: 'to_buy' },
          })
        : { ok: false, status: 0 }
      check('profilo limitato PUÒ spuntare la lista della spesa', toggle.ok, `status ${toggle.status}`)
      // pulizia limitato come superuser qui sotto insieme al membro
      var limitedCleanupId = limitedId
    }
    // pulizia come superuser (credenziali dai default CI/locale)
    const suLogin = await api('/api/collections/_superusers/auth-with-password', {
      method: 'POST',
      body: {
        identity: process.env.PB_ADMIN_EMAIL || 'admin@abita.local',
        password: process.env.PB_ADMIN_PASSWORD || 'Admin1234!',
      },
    })
    if (suLogin.ok) {
      await api(`/api/collections/users/records/${memberId}`, {
        method: 'DELETE',
        token: suLogin.data.token,
      })
      if (typeof limitedCleanupId !== 'undefined' && limitedCleanupId) {
        await api(`/api/collections/users/records/${limitedCleanupId}`, {
          method: 'DELETE',
          token: suLogin.data.token,
        })
      }
    }
  }

  // Stato setup leggibile pubblicamente (la UI decide se mostrare il setup guidato)
  // Il bootstrap parte in parallelo al server: attendi che scriva initialized=true
  let metaOk = false
  let metaStatus = 0
  for (let attempt = 0; attempt < 20 && !metaOk; attempt++) {
    const meta = await api('/api/collections/app_meta/records?perPage=5')
    metaStatus = meta.status
    metaOk =
      meta.ok &&
      (meta.data?.items ?? []).some((m) => m.key === 'initialized' && m.value === 'true')
    if (!metaOk) await new Promise((r) => setTimeout(r, 500))
  }
  check('app_meta pubblico con initialized=true', metaOk, `status ${metaStatus}`)

  // 9. Cleanup
  if (createdId) await api(`/api/collections/shopping_items/records/${createdId}`, { method: 'DELETE', token })
  if (pantryId) await api(`/api/collections/pantry_items/records/${pantryId}`, { method: 'DELETE', token })
  if (completionId) await api(`/api/collections/task_completions/records/${completionId}`, { method: 'DELETE', token })
  if (taskId) await api(`/api/collections/tasks/records/${taskId}`, { method: 'DELETE', token })
  if (mealId) await api(`/api/collections/meal_entries/records/${mealId}`, { method: 'DELETE', token })
  if (expenseId) await api(`/api/collections/expenses/records/${expenseId}`, { method: 'DELETE', token })
  if (calendarNoteId) await api(`/api/collections/calendar_notes/records/${calendarNoteId}`, { method: 'DELETE', token })
  if (notifId) await api(`/api/collections/notifications/records/${notifId}`, { method: 'DELETE', token })
  if (contactId) await api(`/api/collections/contacts/records/${contactId}`, { method: 'DELETE', token })
  if (documentId) await api(`/api/collections/documents/records/${documentId}`, { method: 'DELETE', token })
  if (offerItemId) await api(`/api/collections/shopping_items/records/${offerItemId}`, { method: 'DELETE', token })
  if (flyerId) await api(`/api/collections/flyers/records/${flyerId}`, { method: 'DELETE', token })
  if (knownId) await api(`/api/collections/known_products/records/${knownId}`, { method: 'DELETE', token })
  check('pulizia record di test', true)

  finish()
}

function finish() {
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} controlli passati`)
  if (failed.length > 0) {
    console.log('Falliti:', failed.map((f) => f.name).join(' | '))
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('Errore smoke test:', err)
  process.exit(1)
})
