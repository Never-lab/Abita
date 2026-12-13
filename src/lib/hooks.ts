import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { pb, type BaseRecord } from './pb'
import { flushQueue, isNetworkError } from './queue'

export const COLLECTIONS = [
  'shopping_items',
  'pantry_items',
  'tasks',
  'task_completions',
  'categories',
  'frequent_items',
  'shopping_templates',
  'template_items',
  'users',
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

/** Si iscrive agli eventi realtime di tutte le collezioni e invalida le query. */
export function useRealtimeSync() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const unsubscribes: Array<() => void> = []
    let cancelled = false
    for (const name of COLLECTIONS) {
      const maybePromise = pb
        .collection(name)
        .subscribe('*', () => {
          queryClient.invalidateQueries({ queryKey: [name] })
        })
        .then((unsub) => {
          if (cancelled) {
            if (typeof unsub === 'function') unsub()
            return
          }
          if (typeof unsub === 'function') unsubscribes.push(unsub as () => void)
        })
        .catch((err) => {
          console.warn(`[realtime] subscribe ${name} fallita`, err)
        })
      void maybePromise
    }
    return () => {
      cancelled = true
      for (const unsub of unsubscribes) {
        try {
          unsub()
        } catch {
          /* gia chiusa */
        }
      }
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

export async function createRecord(collection: string, payload: Record<string, unknown>) {
  return pb.collection(collection).create(payload)
}

export async function updateRecord(
  collection: string,
  id: string,
  payload: Record<string, unknown>,
) {
  return pb.collection(collection).update(id, payload)
}

export async function deleteRecord(collection: string, id: string) {
  return pb.collection(collection).delete(id)
}

export { isNetworkError }
