import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { pb, type BaseRecord } from './pb'
import { flushQueue, isNetworkError } from './queue'
import { notifyChange, type NotifySource } from './notifications'

export const COLLECTIONS = [
  'shopping_items',
  'flyers',
  'pantry_items',
  'tasks',
  'task_completions',
  'categories',
  'frequent_items',
  'shopping_templates',
  'template_items',
  'users',
  'expenses',
  'meal_entries',
  'contacts',
  'documents',
  'known_products',
  'calendar_notes',
  'notifications',
] as const

interface ListOptions {
  filter?: string
  sort?: string
  expand?: string
  pageSize?: number
}

export function useCollection<T extends BaseRecord>(collection: string, opts: ListOptions = {}) {
  const { filter, sort, expand, pageSize = 200 } = opts
  return useQuery<T[]>({
    queryKey: [collection, filter ?? '', sort ?? '', expand ?? ''],
    queryFn: async () => {
      const res = await pb.collection(collection).getList(1, pageSize, {
        filter,
        sort,
        expand,
      })
      return res.items as T[]
    },
    staleTime: 30_000,
  })
}

/**
 * Si iscrive agli eventi realtime di tutte le collezioni e invalida le query.
 * Con scheda/app in background le sottoscrizioni vengono chiuse (SSE aperta =
 * radio sveglia su telefono) e riaperte al ritorno in primo piano: i dati
 * vengono comunque riallineati dalle query allo sblocco.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient()
  useEffect(() => {
    let cancelled = false
    let unsubscribes: Array<() => void> = []

    const closeAll = () => {
      for (const unsub of unsubscribes) {
        try {
          unsub()
        } catch {
          /* gia chiusa */
        }
      }
      unsubscribes = []
    }

    const subscribeAll = () => {
      for (const name of COLLECTIONS) {
        pb.collection(name)
          .subscribe('*', () => {
            queryClient.invalidateQueries({ queryKey: [name] })
          })
          .then((unsub) => {
            if (cancelled || document.hidden) {
              if (typeof unsub === 'function') unsub()
              return
            }
            if (typeof unsub === 'function') unsubscribes.push(unsub as () => void)
          })
          .catch((err) => {
            console.warn(`[realtime] subscribe ${name} fallita`, err)
          })
      }
    }

    subscribeAll()
    const onVisibility = () => {
      if (document.hidden) closeAll()
      else subscribeAll()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      closeAll()
    }
  }, [queryClient])
}

/**
 * Al ritorno della rete invia la coda offline e aggiorna i dati mostrati.
 */
export function useOfflineFlush() {
  const queryClient = useQueryClient()
  useEffect(() => {
    let mounted = true
    const flush = async () => {
      const sent = await flushQueue()
      if (mounted && sent > 0) {
        await queryClient.invalidateQueries()
      }
    }
    void flush()
    window.addEventListener('online', flush)
    return () => {
      mounted = false
      window.removeEventListener('online', flush)
    }
  }, [queryClient])
}

export interface RecordOpts {
  source?: NotifySource
  notify?: boolean
}

function titleFromPayload(payload: Record<string, unknown>): string {
  const value = payload.name ?? payload.title ?? payload.supermarket
  return typeof value === 'string' ? value : ''
}

async function existingTitle(collection: string, id: string): Promise<string> {
  try {
    const rec = (await pb.collection(collection).getOne(id)) as Record<string, unknown>
    return titleFromPayload(rec)
  } catch {
    return ''
  }
}

export async function createRecord(
  collection: string,
  payload: Record<string, unknown>,
  opts?: RecordOpts,
) {
  const result = await pb.collection(collection).create(payload)
  if (collection !== 'notifications' && opts?.notify !== false) {
    void notifyChange({
      collection,
      verb: 'created',
      targetTitle:
        titleFromPayload(payload) ||
        titleFromPayload(result as unknown as Record<string, unknown>),
      source: opts?.source,
    })
  }
  return result
}

export async function updateRecord(
  collection: string,
  id: string,
  payload: Record<string, unknown>,
  opts?: RecordOpts,
) {
  const keys = Object.keys(payload)
  const trivialOnly = keys.length > 0 && keys.every((k) => k === 'quantity' || k === 'sort_order')
  const titleHint = titleFromPayload(payload)
  const beforeTitle =
    collection !== 'notifications' && opts?.notify !== false && !titleHint && !trivialOnly
      ? await existingTitle(collection, id)
      : ''
  const result = await pb.collection(collection).update(id, payload)
  if (collection !== 'notifications' && opts?.notify !== false && !trivialOnly) {
    void notifyChange({
      collection,
      verb: payload.status === 'bought' ? 'bought' : 'updated',
      targetTitle: titleHint || beforeTitle,
      source: opts?.source,
    })
  }
  return result
}

export async function deleteRecord(collection: string, id: string, opts?: RecordOpts) {
  const beforeTitle =
    collection !== 'notifications' && opts?.notify !== false
      ? await existingTitle(collection, id)
      : ''
  const result = await pb.collection(collection).delete(id)
  if (collection !== 'notifications' && opts?.notify !== false) {
    void notifyChange({
      collection,
      verb: 'deleted',
      targetTitle: beforeTitle,
      source: opts?.source,
    })
  }
  return result
}

export { isNetworkError }
