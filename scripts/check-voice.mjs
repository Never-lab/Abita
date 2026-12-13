#!/usr/bin/env node
/**
 * Controlli sul parser dei comandi vocali (src/lib/voiceCommands.ts).
 * Oggi di riferimento: domenica 13/12/2026.
 */
import { parseVoiceCommand } from '../src/lib/voiceCommands.ts'

let failed = false
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}
const TODAY = '2026-12-13'
const parse = (text, locale = 'it') => parseVoiceCommand(text, locale, TODAY)

// L'esempio esatto dell'utente: due aggiunte in un'unica frase.
const example = parse('aggiungi alla lista della spesa latte di mandorla e aggiungi alla lista della spesa uova')
check(
  'esempio utente: due aggiunte alla lista in una frase',
  example.length === 2 &&
    example.every((a) => a.kind === 'addShopping') &&
    example[0].items[0]?.name === 'Latte di mandorla' &&
    example[1].items[0]?.name === 'Uova',
  JSON.stringify(example),
)

const qtyUnit = parse('aggiungi 2 litri di latte alla spesa')
check(
  'quantità e unità: "2 litri di latte"',
  qtyUnit[0]?.kind === 'addShopping' &&
    qtyUnit[0].items[0]?.quantity === 2 &&
    qtyUnit[0].items[0]?.unit === 'litri' &&
    qtyUnit[0].items[0]?.name === 'Latte',
  JSON.stringify(qtyUnit),
)

const wordQty = parse('aggiungi tre uova alla lista')
check(
  'quantità a parole: "tre uova"',
  wordQty[0]?.items[0]?.quantity === 3 && wordQty[0].items[0]?.name === 'Uova',
  JSON.stringify(wordQty),
)

check(
  'interrogazione task di oggi',
  parse('quali task ho oggi?')[0]?.kind === 'queryTasksToday',
)
check(
  'interrogazione cosa scade',
  parse('cosa scade questa settimana')[0]?.kind === 'queryExpiring',
)
check(
  'interrogazione contenuto lista',
  parse("cosa c'è nella lista della spesa?")[0]?.kind === 'queryShoppingList',
)

const taskDomani = parse("aggiungi un task domani chiamare l'idraulico")
check(
  'task con "domani"',
  taskDomani[0]?.kind === 'addTask' &&
    taskDomani[0].date === '2026-12-14' &&
    /idraulico/i.test(taskDomani[0].title),
  JSON.stringify(taskDomani),
)

const taskWeekday = parse('crea task comprare il pane lunedì')
check(
  'task con giorno della settimana (lunedì = 14/12)',
  taskWeekday[0]?.kind === 'addTask' && taskWeekday[0].date === '2026-12-14',
  JSON.stringify(taskWeekday),
)

const taskTra = parse('aggiungi attività tra 3 giorni pulire i filtri')
check(
  'task con "tra 3 giorni"',
  taskTra[0]?.kind === 'addTask' && taskTra[0].date === '2026-12-16',
  JSON.stringify(taskTra),
)

const pantry = parse('aggiungi alla dispensa pasta integrale')
check(
  'aggiunta alla dispensa',
  pantry[0]?.kind === 'addPantry' && pantry[0].items[0]?.name === 'Pasta integrale',
  JSON.stringify(pantry),
)

const expense = parse('registra spesa bolletta luce 62,40 euro')
check(
  'spesa/bolletta con importo',
  expense[0]?.kind === 'addExpense' &&
    expense[0].amount === 62.4 &&
    /luce/i.test(expense[0].title),
  JSON.stringify(expense),
)

const nav = parse('vai al calendario')
check('navigazione per nome pagina', nav[0]?.kind === 'navigate' && nav[0].route === '/calendario')

const suffixForm = parse('latte alla lista della spesa')
check(
  'forma senza verbo: "latte alla lista della spesa"',
  suffixForm[0]?.kind === 'addShopping' && suffixForm[0].items[0]?.name === 'Latte',
  JSON.stringify(suffixForm),
)

const english = parse('add to the shopping list milk and eggs', 'en')
check(
  'inglese: add to the shopping list milk and eggs',
  english[0]?.kind === 'addShopping' && english[0].items.length === 2,
  JSON.stringify(english),
)

check('frase senza intento -> unknown', parse('xyz abc def')[0]?.kind === 'unknown')
check('testo vuoto -> unknown', parse('   ')[0]?.kind === 'unknown')

const mixed = parse('aggiungi alla lista uova e quali task ho oggi')
check(
  'comando misto: aggiunta + interrogazione nella stessa frase',
  mixed.length === 2 && mixed[0].kind === 'addShopping' && mixed[1].kind === 'queryTasksToday',
  JSON.stringify(mixed),
)

const eventDomani = parse("aggiungi un evento domani alle 10 chiamare l'idraulico")
check(
  'evento domani alle 10',
  eventDomani[0]?.kind === 'addEvent' &&
    eventDomani[0].date === '2026-12-14' &&
    eventDomani[0].time === '10:00' &&
    /idraulico/i.test(eventDomani[0].title),
  JSON.stringify(eventDomani),
)

const promemoria = parse('segna un promemoria il 20 dicembre comprare il regalo')
check(
  'promemoria con data testuale esplicita',
  promemoria[0]?.kind === 'addEvent' && promemoria[0].date === '2026-12-20',
  JSON.stringify(promemoria),
)

const bill = parse('nuova bolletta luce 62 euro da pagare entro venerdì')
check(
  'nuova bolletta con scadenza a giorno della settimana (venerdì 18/12)',
  bill[0]?.kind === 'addExpense' &&
    bill[0].amount === 62 &&
    bill[0].dueDate === '2026-12-18' &&
    /luce/i.test(bill[0].title),
  JSON.stringify(bill),
)

const spentWords = parse('ho speso cinquanta euro per la benzina')
check(
  'spesa a parole: "ho speso cinquanta euro per la benzina"',
  spentWords[0]?.kind === 'addExpense' &&
    spentWords[0].amount === 50 &&
    /benzina/i.test(spentWords[0].title),
  JSON.stringify(spentWords),
)

const compound = parse('ho speso sessantadue euro di benzina')
check(
  'importo composto: "sessantadue euro" = 62',
  compound[0]?.kind === 'addExpense' && compound[0].amount === 62,
  JSON.stringify(compound),
)

const synonyms = parse('compra il pane e prendi il latte')
check(
  'sinonimi compra/prendi: due voci in lista',
  synonyms.length === 2 &&
    synonyms.every((a) => a.kind === 'addShopping') &&
    synonyms[0].items[0]?.name === 'Pane' &&
    synonyms[1].items[0]?.name === 'Latte',
  JSON.stringify(synonyms),
)

const manca = parse('mi manca il latte')
check(
  '"mi manca il latte" -> aggiunta in lista',
  manca[0]?.kind === 'addShopping' && manca[0].items[0]?.name === 'Latte',
  JSON.stringify(manca),
)

const ricorda = parse('ricordami di chiamare il dentista')
check(
  '"ricordami di…" -> task di oggi',
  ricorda[0]?.kind === 'addTask' && ricorda[0].date === TODAY && /dentista/i.test(ricorda[0].title),
  JSON.stringify(ricorda),
)

check(
  'interrogazione agenda di oggi',
  parse('cosa ho in programma oggi?')[0]?.kind === 'queryAgendaToday',
)
check(
  'interrogazione totale del mese (nessuna azione spuria da "speso")',
  parse('quanto ho speso questo mese?').length === 1 &&
    parse('quanto ho speso questo mese?')[0]?.kind === 'queryMonthTotal',
  JSON.stringify(parse('quanto ho speso questo mese?')),
)
check(
  'interrogazione task aperti',
  parse('quanti task aperti ho?')[0]?.kind === 'queryOpenTasks',
)
check(
  'navigazione "vai alla lista" -> /spesa',
  parse('vai alla lista')[0]?.kind === 'navigate' && parse('vai alla lista')[0].route === '/spesa',
)

const eventNumeric = parse('aggiungi un evento il 24/12/2026 pranzo in famiglia')
check(
  'evento con data numerica esplicita',
  eventNumeric[0]?.kind === 'addEvent' && eventNumeric[0].date === '2026-12-24',
  JSON.stringify(eventNumeric),
)

process.exit(failed ? 1 : 0)
