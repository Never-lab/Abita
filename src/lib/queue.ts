import { pb } from './pb'
import { notifyChange } from './notifications'

/**
 * Coda offline minima per le mutazioni della lista della spesa:
 * se la rete cade (es. al supermercato), le operazioni fatte offline
 * vengono salvate in localStorage e inviate alla riconnessione.
 * Conflitti: last-write-wins (accettabile per una lista della spesa).
 */

export interface QueuedOp {
  id: string
  kind: 'create' | 'update' | 'delete'
  collection: string
  recordId?: string
  payload?: Record<string, unknown>
  queuedAt: string
}

const KEY = 'casa-offline-queue-v1'

export function loadQueue(): QueuedOp[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveQueue(queue: QueuedOp[]): void {
  try {
    if (queue.length === 0) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(queue))
  } catch {
    // storage pieno o non disponibile: la coda è solo un extra, non deve rompere l'app
  }
}

export function enqueue(op: Omit<QueuedOp, 'id' | 'queuedAt'>): QueuedOp {
  const entry: QueuedOp = {
    ...op,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
  }
  const queue = loadQueue()
  queue.push(entry)
  saveQueue(queue)
  return entry
}

export function isNetworkError(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | null
  if (!e) return false
  if (e.status === 0) return true
  const msg = (e.message ?? '').toLowerCase()
  return msg.includes('failed to fetch') || msg.includes('network')
}

/** Prova a inviare tutte le operazioni in coda. Ritorna quante ne ha inviate. */
export async function flushQueue(): Promise<number> {
  let queue = loadQueue()
  if (queue.length === 0) return 0
  let sent = 0
  while (queue.length > 0) {
    const op = queue[0]
    try {
      if (op.kind === 'create') {
        await pb.collection(op.collection).create(op.payload ?? {})
      } else if (op.kind === 'update' && op.recordId) {
        await pb.collection(op.collection).update(op.recordId, op.payload ?? {})
      } else if (op.kind === 'delete' && op.recordId) {
        await pb.collection(op.collection).delete(op.recordId)
      }
      queue = queue.slice(1)
      saveQueue(queue)
      sent++
      if (op.collection !== 'notifications') {
        const title =
          typeof op.payload?.name === 'string'
            ? op.payload.name
            : typeof op.payload?.title === 'string'
              ? op.payload.title
              : ''
        if (title) {
          void notifyChange({
            collection: op.collection,
            verb:
              op.kind === 'create'
                ? 'created'
                : op.payload?.status === 'bought'
                  ? 'bought'
                  : 'updated',
            targetTitle: title,
          })
        }
      }
    } catch (err) {
      if (isNetworkError(err)) break
      // errore non di rete (es. validazione): scarta l'operazione per non bloccare la coda
      console.warn('[queue] operazione scartata', op, err)
      queue = queue.slice(1)
      saveQueue(queue)
    }
  }
  return sent
}

/**
 * Esegue una mutazione; se la rete manca, la mette in coda e ritorna false.
 * Ritorna true se la mutazione è andata a buon fine subito.
 */
export async function mutateOrQueue(
  op: Omit<QueuedOp, 'id' | 'queuedAt'>,
  run: () => Promise<unknown>,
): Promise<boolean> {
  try {
    await run()
    return true
  } catch (err) {
    if (isNetworkError(err)) {
      enqueue(op)
      return false
    }
    throw err
  }
}
