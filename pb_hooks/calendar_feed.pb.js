/// <reference path="../pb_data/types.d.ts" />
/**
 * Feed calendario in abbonamento (.ics): Google/Apple Calendar possono
 * sottoscrivere l'URL una sola volta e lo interrogano da soli — niente
 * riesportazioni manuali. Accesso protetto da token segreto per-istanza
 * (?k=...) conservato nella collezione app_secrets (generato dal bootstrap).
 * Aggrega gli eventi dei prossimi 180 giorni dalle collezioni familiari.
 * Nota runtime: tutto l'helper vive DENTRO l'handler (le funzioni top-level
 * del file non sono visibili nel contesto dell'handler in questo runtime).
 */
routerAdd('GET', '/api/feed.ics', (e) => {
  function pad2(n) {
    return String(n).padStart(2, '0')
  }
  function isoOf(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  }
  function addDaysISO(iso, days) {
    const parts = iso.split('-').map(Number)
    const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
    dt.setDate(dt.getDate() + days)
    return isoOf(dt)
  }
  function datePart(value) {
    if (value === null || value === undefined) return ''
    return String(value).slice(0, 10)
  }
  function fieldStr(record, name) {
    try {
      const v = record.getString(name)
      if (v) return v
    } catch (_) {
      /* fallback sotto */
    }
    const v = record.get(name)
    return v === null || v === undefined ? '' : String(v)
  }
  function fieldNum(record, name) {
    const n = Number(record.get(name))
    return Number.isFinite(n) ? n : undefined
  }
  function nextOccurrence(currentISO, task) {
    const parts = currentISO.split('-').map(Number)
    const current = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
    const freq = fieldStr(task, 'frequency_type')
    if (freq === 'days') {
      const step = Math.max(1, Math.floor(fieldNum(task, 'frequency_value') || 1))
      return addDaysISO(currentISO, step)
    }
    if (freq === 'weekly') {
      const target = fieldNum(task, 'weekday') ?? current.getDay()
      let delta = (target - current.getDay() + 7) % 7
      if (delta === 0) delta = 7
      return addDaysISO(currentISO, delta)
    }
    if (freq === 'monthly') {
      const day = Math.min(28, current.getDate())
      return isoOf(new Date(current.getFullYear(), current.getMonth() + 1, day))
    }
    return ''
  }
  function escapeIcs(text) {
    return String(text || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n')
  }
  function queryWindow(collection, field, start, end, sort) {
    try {
      return $app.findRecordsByFilter(
        collection,
        `${field} >= '${start} 00:00:00.000Z' && ${field} <= '${end} 23:59:59.999Z'`,
        sort,
        500,
        0,
      )
    } catch (_) {
      return []
    }
  }

  const info = e.requestInfo()
  const presented = (info.query && info.query.k) || ''
  let expected = ''
  try {
    const list = $app.findRecordsByFilter('app_secrets', "key = 'calendar_feed_token'", '', 1, 0)
    if (list.length > 0) expected = fieldStr(list[0], 'value')
  } catch (_) {
    expected = ''
  }
  if (!presented || !expected || presented !== expected) {
    return e.noContent(404)
  }

  const now = new Date()
  const today = isoOf(now)
  const start = addDaysISO(today, -1)
  const end = addDaysISO(today, 180)
  const events = []

  try {
    const tasks = $app.findRecordsByFilter(
      'tasks',
      `is_active = true && next_due_date <= '${end} 23:59:59.999Z'`,
      'next_due_date',
      500,
      0,
    )
    for (const task of tasks) {
      let current = datePart(fieldStr(task, 'next_due_date'))
      if (!current) continue
      for (let guard = 0; guard < 500; guard++) {
        if (current > end) break
        if (current >= start) {
          events.push({ id: `${task.id}@${current}`, date: current, title: fieldStr(task, 'title'), desc: 'Task' })
        }
        const next = nextOccurrence(current, task)
        if (!next || next <= current) break
        current = next
      }
    }
  } catch (_) {
    /* collezione non pronta: il feed si genera con le altre fonti */
  }

  for (const item of queryWindow('pantry_items', 'expiry_date', start, end, 'expiry_date')) {
    events.push({ id: item.id, date: datePart(fieldStr(item, 'expiry_date')), title: fieldStr(item, 'name'), desc: 'Dispensa' })
  }
  for (const doc of queryWindow('documents', 'expiry_date', start, end, 'expiry_date')) {
    events.push({ id: doc.id, date: datePart(fieldStr(doc, 'expiry_date')), title: fieldStr(doc, 'title'), desc: 'Documento' })
  }
  for (const expense of queryWindow('expenses', 'due_date', start, end, 'due_date')) {
    events.push({ id: `${expense.id}@due`, date: datePart(fieldStr(expense, 'due_date')), title: fieldStr(expense, 'title'), desc: 'Da pagare' })
  }
  for (const expense of queryWindow('expenses', 'paid_at', start, end, 'paid_at')) {
    const due = datePart(fieldStr(expense, 'due_date'))
    const paid = datePart(fieldStr(expense, 'paid_at'))
    if (paid && paid !== due) {
      events.push({ id: `${expense.id}@paid`, date: paid, title: fieldStr(expense, 'title'), desc: 'Pagata' })
    }
  }
  for (const flyer of queryWindow('flyers', 'valid_until', start, end, 'valid_until')) {
    events.push({ id: flyer.id, date: datePart(fieldStr(flyer, 'valid_until')), title: fieldStr(flyer, 'supermarket'), desc: 'Volantino in scadenza' })
  }
  for (const meal of queryWindow('meal_entries', 'entry_date', start, end, 'entry_date')) {
    events.push({ id: meal.id, date: datePart(fieldStr(meal, 'entry_date')), title: fieldStr(meal, 'title'), desc: `Menu ${fieldStr(meal, 'slot')}` })
  }
  for (const note of queryWindow('calendar_notes', 'date', start, end, 'date')) {
    events.push({ id: note.id, date: datePart(fieldStr(note, 'date')), title: fieldStr(note, 'title'), desc: fieldStr(note, 'note') || 'Promemoria' })
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
  const stamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Abita//Calendario//IT',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Abita',
  ]
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@abita`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${event.date.replace(/-/g, '')}`,
      `SUMMARY:${escapeIcs(event.title)}`,
      `DESCRIPTION:${escapeIcs(event.desc)}`,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return e.blob(200, 'text/calendar; charset=utf-8', lines.join('\r\n') + '\r\n')
})
