#!/usr/bin/env node
/**
 * Controlli sull'aggregazione del calendario (src/lib/calendar.ts):
 * ricorrenze task, mapping delle fonti, prossime scadenze ed export .ics.
 * Date fisse: la finestra è sempre dicembre 2026, oggi 13/12/2026.
 */
import { buildCalendarEvents, eventsToIcs, groupEventsByDate, nearestUpcoming } from '../src/lib/calendar.ts'

let failed = false
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}

const events = buildCalendarEvents(
  {
    tasks: [
      { id: 't-weekly', title: 'Settimanale', next_due_date: '2026-12-07 12:00:00.000Z', frequency_type: 'weekly', weekday: 1, is_active: true },
      { id: 't-days', title: 'Ogni10', next_due_date: '2026-12-05', frequency_type: 'days', frequency_value: 10, is_active: true },
      { id: 't-once', title: 'Una tantum', next_due_date: '2026-12-03', frequency_type: 'once', is_active: true },
      { id: 't-monthly', title: 'Mensile', next_due_date: '2026-12-10', frequency_type: 'monthly', is_active: true },
      { id: 't-off', title: 'Disattivo', next_due_date: '2026-12-04', frequency_type: 'once', is_active: false },
    ],
    pantryItems: [
      { id: 'p1', name: 'Latte', expiry_date: '2026-12-20 12:00:00.000Z', quantity: 2, unit: 'pz' },
      { id: 'p2', name: 'Fuori finestra', expiry_date: '2027-01-05' },
    ],
    documents: [{ id: 'd1', title: 'Garanzia lavatrice', expiry_date: '2026-12-24', category: 'warranty' }],
    expenses: [
      { id: 'e-due', title: 'Bolletta, luce', amount: 50, due_date: '2026-12-15' },
      { id: 'e-paid-same', title: 'Bolletta gas pagata', amount: 40, due_date: '2026-12-02', paid_at: '2026-12-02 12:00:00.000Z' },
      { id: 'e-paid', title: 'Spesa supermercato', amount: 30, paid_at: '2026-12-05 12:00:00.000Z' },
    ],
    flyers: [{ id: 'f1', supermarket: 'Conad', valid_until: '2026-12-31' }],
    meals: [{ id: 'm1', title: 'Lasagna', entry_date: '2026-12-25', slot: 'dinner' }],
    notes: [
      { id: 'n1', title: 'Chiamare idraulico', note: 'per il bagno', date: '2026-12-18' },
      { id: 'n-bad', title: 'Data invalida', date: '2026-12-32' },
    ],
  },
  '2026-12-01',
  '2026-12-31',
  { formatAmount: (n) => `${n} EUR` },
)
const byType = (type) => events.filter((e) => e.type === type)
const datesOf = (list) => list.map((e) => e.date).join(',')

check(
  'task settimanale espanso nel mese (lun 7/14/21/28)',
  datesOf(byType('task').filter((e) => e.title === 'Settimanale')) === '2026-12-07,2026-12-14,2026-12-21,2026-12-28',
  datesOf(byType('task').filter((e) => e.title === 'Settimanale')),
)
check(
  'task ogni 10 giorni espanso (5/15/25)',
  datesOf(byType('task').filter((e) => e.title === 'Ogni10')) === '2026-12-05,2026-12-15,2026-12-25',
)
check(
  'task una tantum singolo, mensile una volta nel mese, disattivo escluso',
  byType('task').filter((e) => e.title === 'Una tantum').length === 1 &&
    byType('task').filter((e) => e.title === 'Mensile').length === 1 &&
    byType('task').every((e) => e.title !== 'Disattivo'),
)
check(
  'dispensa: solo in finestra, con quantità come sottotitolo',
  byType('pantry').length === 1 && byType('pantry')[0].subtitle === '2 pz',
  JSON.stringify(byType('pantry')),
)
check(
  'documento in scadenza mappato',
  byType('document').length === 1 && byType('document')[0].date === '2026-12-24',
)
const dueEvent = byType('expense').find((e) => e.title === 'Bolletta, luce')
check(
  'bolletta da pagare alla due_date (non pagata, importo formattato)',
  dueEvent?.date === '2026-12-15' && dueEvent?.paid === false && dueEvent?.subtitle === '50 EUR',
  JSON.stringify(dueEvent),
)
check(
  'spesa pagata in giornata: un solo evento segnato pagato',
  byType('expense').filter((e) => e.title === 'Bolletta gas pagata').length === 1 &&
    byType('expense').find((e) => e.title === 'Bolletta gas pagata')?.paid === true &&
    byType('expense').find((e) => e.title === 'Spesa supermercato')?.paid === true,
)
check(
  'date impossibili (32 dicembre) escluse, non spostate ad altra data',
  byType('note').every((e) => e.title !== 'Data invalida'),
)
check(
  'volantino alla valid_until, pasto alla entry_date, nota con testo',
  byType('flyer')[0]?.date === '2026-12-31' &&
    byType('meal')[0]?.date === '2026-12-25' &&
    byType('note')[0]?.subtitle === 'per il bagno',
)
check(
  'eventi ordinati per data',
  events.every((e, i) => i === 0 || events[i - 1].date <= e.date),
)
const grouped = groupEventsByDate(events)
check('raggruppamento per giorno', (grouped.get('2026-12-25') ?? []).some((e) => e.type === 'meal'))

const nearest = nearestUpcoming(events, '2026-12-13', 3)
check(
  'prossime scadenze da oggi, limite rispettato',
  nearest.length === 3 && nearest[0].date === '2026-12-14' && nearest.every((e) => e.date >= '2026-12-13'),
  nearest.map((e) => `${e.date}:${e.title}`).join(' | '),
)

const ics = eventsToIcs(events, new Date('2026-12-13T10:00:00Z'))
check(
  'export ICS: struttura e date',
  ics.includes('BEGIN:VCALENDAR') &&
    ics.includes('DTSTART;VALUE=DATE:20261215') &&
    ics.includes('END:VCALENDAR'),
)
check('export ICS: escape delle virgole nei titoli', ics.includes('SUMMARY:Bolletta\\, luce'))

process.exit(failed ? 1 : 0)
