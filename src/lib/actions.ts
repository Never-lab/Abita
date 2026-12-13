import type { QueryClient } from '@tanstack/react-query'
import type { PantryItem, ShoppingItem, Task, TemplateItem } from './pb'
import { createRecord, updateRecord, deleteRecord } from './hooks'
import { mutateOrQueue } from './queue'
import { computeNextDue, dateFieldValue, normalizeName, todayISO } from './utils'

export function invalidate(queryClient: QueryClient, collection: string) {
  queryClient.invalidateQueries({ queryKey: [collection] })
}

export interface ShoppingPayload {
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  added_by?: string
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

  const sentNow = await mutateOrQueue(
    { kind: 'create', collection: 'shopping_items', payload: body },
    () => createRecord('shopping_items', body),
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
