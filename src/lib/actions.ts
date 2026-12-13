import type { QueryClient } from '@tanstack/react-query'
import { pb, type Flyer, type KnownProduct, type PantryItem, type ShoppingItem, type Task, type TemplateItem } from './pb'
import { canonicalBarcode } from './barcode'
import { createRecord, updateRecord, deleteRecord } from './hooks'
import { mutateOrQueue } from './queue'
import { computeNextDue, dateFieldValue, dateFromField, normalizeName, todayISO } from './utils'

/** Cerca un prodotto nella memoria locale per codice a barre. */
export async function findKnownProduct(barcode: string): Promise<KnownProduct | null> {
  const code = canonicalBarcode(barcode)
  if (code.length < 8) return null
  try {
    const res = await pb.collection('known_products').getList(1, 1, {
      filter: `barcode = "${code}"`,
    })
    const hit = res.items[0] as KnownProduct | undefined
    if (hit) return hit
    // Fallback: record salvato prima della canonicalizzazione in forma GTIN-14
    if (code.length === 13) {
      const res14 = await pb.collection('known_products').getList(1, 1, {
        filter: `barcode = "0${code}"`,
      })
      return (res14.items[0] as KnownProduct | undefined) ?? null
    }
    return null
  } catch {
    return null
  }
}

export interface RememberProductInput {
  barcode: string
  name: string
  brand?: string
  quantity?: number
  unit?: string
  category?: string
  foodGroup?: string
  imageUrl?: string
  nutriments?: Record<string, number>
  nutriscore?: string
  novaGroup?: number
  roles?: Array<{ group: string; weight: number }>
  categoriesTags?: string[]
  pnns1?: string
  pnns2?: string
}

/** Salva/aggiorna un prodotto nella memoria locale (upsert per barcode). */
export async function rememberProduct(input: RememberProductInput): Promise<void> {
  const code = canonicalBarcode(input.barcode)
  const name = input.name.trim()
  if (code.length < 8 || !name) return
  const payload: Record<string, unknown> = { barcode: code, name }
  if (input.brand) payload.brand = input.brand
  if (input.quantity !== undefined && !Number.isNaN(input.quantity)) {
    payload.quantity = input.quantity
  }
  if (input.unit) payload.unit = input.unit
  if (input.category) payload.category = input.category
  if (input.foodGroup) payload.food_group = input.foodGroup
  if (input.imageUrl) payload.image_url = input.imageUrl
  if (input.nutriments && Object.keys(input.nutriments).length > 0) {
    payload.nutriments = input.nutriments
  }
  if (input.nutriscore) payload.nutriscore = input.nutriscore
  if (input.novaGroup) payload.nova_group = input.novaGroup
  if (input.roles && input.roles.length > 0) payload.roles = input.roles
  if (input.categoriesTags && input.categoriesTags.length > 0) {
    payload.categories_tags = input.categoriesTags
  }
  if (input.pnns1) payload.pnns1 = input.pnns1
  if (input.pnns2) payload.pnns2 = input.pnns2
  const existing = await findKnownProduct(code)
  if (existing) {
    await pb.collection('known_products').update(existing.id, payload)
  } else {
    await pb.collection('known_products').create(payload)
  }
}

export function invalidate(queryClient: QueryClient, collection: string) {
  queryClient.invalidateQueries({ queryKey: [collection] })
}

let flyerCleanupPromise: Promise<void> | null = null

/**
 * Pulizia volantini scaduti: una volta per sessione, alla prima apertura di
 * Home/Spesa. Le voci in lista collegate restano (col prezzo offerta) ma
 * vengono sganciate dal volantino eliminato. Se fallisce (offline), si
 * riprova alla prossima sessione. Il bootstrap a ogni avvio del container
 * fa la stessa pulizia lato server.
 */
export function cleanupExpiredFlyers(queryClient: QueryClient): Promise<void> {
  if (!flyerCleanupPromise) {
    flyerCleanupPromise = (async () => {
      const today = todayISO()
      const flyers = (await pb.collection('flyers').getFullList({
        filter: `valid_until != "" && valid_until < "${today}"`,
      })) as Flyer[]
      const expired = flyers.filter((f) => {
        const until = dateFromField(f.valid_until)
        return until !== '' && until < today
      })
      for (const flyer of expired) {
        const linked = (await pb
          .collection('shopping_items')
          .getFullList({ filter: `flyer = "${flyer.id}"` })) as ShoppingItem[]
        for (const item of linked) {
          await pb.collection('shopping_items').update(item.id, { flyer: '' })
        }
        await pb.collection('flyers').delete(flyer.id)
      }
      if (expired.length > 0) {
        invalidate(queryClient, 'flyers')
        invalidate(queryClient, 'shopping_items')
      }
    })().catch(() => {
      flyerCleanupPromise = null
    })
  }
  return flyerCleanupPromise
}

export interface ShoppingPayload {
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  added_by?: string
  flyer?: string
  offer_price?: number
  /** Fonte dell'azione per le notifiche agli altri dispositivi. */
  source?: 'ui' | 'voice'
}

/**
 * Aggiunge un prodotto alla spesa. Se non c'è rete, l'operazione finisce
 * in coda offline. Ritorna false se è stata accodata (da mostrare all'utente).
 */
export async function addShoppingItem(
  queryClient: QueryClient,
  payload: ShoppingPayload,
): Promise<boolean> {
  const body: Record<string, unknown> = {
    name: payload.name.trim(),
    status: 'to_buy',
  }
  if (payload.quantity !== undefined && payload.quantity !== null && !Number.isNaN(payload.quantity)) {
    body.quantity = payload.quantity
  }
  if (payload.unit) body.unit = payload.unit
  if (payload.note) body.note = payload.note
  if (payload.category) body.category = payload.category
  if (payload.added_by) body.added_by = payload.added_by
  if (payload.flyer) body.flyer = payload.flyer
  if (
    payload.offer_price !== undefined &&
    payload.offer_price !== null &&
    !Number.isNaN(payload.offer_price) &&
    payload.offer_price > 0
  ) {
    body.offer_price = payload.offer_price
  }

  const sentNow = await mutateOrQueue(
    { kind: 'create', collection: 'shopping_items', payload: body },
    () => createRecord('shopping_items', body, { source: payload.source }),
  )
  invalidate(queryClient, 'shopping_items')
  return sentNow
}

export async function setShoppingStatus(
  queryClient: QueryClient,
  item: ShoppingItem,
  status: 'to_buy' | 'bought',
): Promise<boolean> {
  const payload: Record<string, unknown> = {
    status,
    bought_at: status === 'bought' ? new Date().toISOString() : '',
  }
  const sentNow = await mutateOrQueue(
    { kind: 'update', collection: 'shopping_items', recordId: item.id, payload },
    () => updateRecord('shopping_items', item.id, payload),
  )
  invalidate(queryClient, 'shopping_items')
  return sentNow
}

/** "Finito" dalla dispensa: crea la voce in spesa (senza duplicati) e rimuove il prodotto dalla dispensa. */
export async function finishPantryItem(
  queryClient: QueryClient,
  item: PantryItem,
  activeShopping: ShoppingItem[],
  userId?: string,
): Promise<'done' | 'duplicate' | 'queued'> {
  const exists = activeShopping.some(
    (s) => normalizeName(s.name) === normalizeName(item.name),
  )
  if (exists) return 'duplicate'

  const sentNow = await addShoppingItem(queryClient, {
    name: item.name,
    category: item.category,
    added_by: userId,
  })
  await deleteRecord('pantry_items', item.id)
  invalidate(queryClient, 'pantry_items')
  return sentNow ? 'done' : 'queued'
}

/** "+ Dispensa" dalla spesa: il prodotto comprato entra in dispensa. */
export async function moveShoppingToPantry(
  queryClient: QueryClient,
  item: ShoppingItem,
  userId?: string,
): Promise<void> {
  await createRecord('pantry_items', {
    name: item.name,
    ...(item.quantity ? { quantity: item.quantity } : {}),
    ...(item.unit ? { unit: item.unit } : {}),
    ...(item.note ? { note: item.note } : {}),
    ...(item.category ? { category: item.category } : {}),
    ...(userId ? { added_by: userId } : {}),
  })
  if (item.status !== 'bought') {
    await updateRecord('shopping_items', item.id, {
      status: 'bought',
      bought_at: new Date().toISOString(),
    })
  }
  invalidate(queryClient, 'pantry_items')
  invalidate(queryClient, 'shopping_items')
}

/** Applica un template spesa creando solo le voci non già attive. */
export async function applyTemplate(
  queryClient: QueryClient,
  items: TemplateItem[],
  activeShopping: ShoppingItem[],
  userId?: string,
): Promise<{ added: number; skipped: number }> {
  const active = new Set(activeShopping.map((s) => normalizeName(s.name)))
  let added = 0
  let skipped = 0
  for (const t of items) {
    if (active.has(normalizeName(t.name))) {
      skipped++
      continue
    }
    const ok = await addShoppingItem(queryClient, {
      name: t.name,
      quantity: t.quantity,
      unit: t.unit,
      note: t.note,
      category: t.category,
      added_by: userId,
    })
    if (ok) added++
    else added++ // accodata offline: conta comunque come aggiunta per l'utente
    active.add(normalizeName(t.name))
  }
  return { added, skipped }
}

/** Completa un task: registra chi/quando e fa avanzare la scadenza. */
export async function completeTask(
  queryClient: QueryClient,
  task: Task,
  userId: string,
): Promise<void> {
  const today = todayISO()
  await createRecord('task_completions', {
    task: task.id,
    task_title: task.title,
    completed_by: userId,
    completed_at: new Date().toISOString(),
  })
  const nextDue = computeNextDue(task, today)
  await updateRecord('tasks', task.id, {
    next_due_date: nextDue ? dateFieldValue(nextDue) : '',
    is_active: nextDue !== null,
  })
  invalidate(queryClient, 'task_completions')
  invalidate(queryClient, 'tasks')
}
