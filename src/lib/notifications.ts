import { pb, type NotificationVerb } from './pb'
import { addDaysISO, dateFieldValue, todayISO } from './utils'

export type NotifySource = 'ui' | 'voice'

interface NotifyInput {
  collection: string
  verb: NotificationVerb
  targetTitle?: string
  source?: NotifySource
}

/**
 * Registra una notifica per gli altri dispositivi (banner realtime +
 * centro notifiche). Fire-and-forget: un suo fallimento non deve mai
 * rompere l'azione che l'ha generata.
 */
export async function notifyChange(input: NotifyInput): Promise<void> {
  try {
    const me = pb.authStore.record as { id?: string; name?: string; email?: string } | null
    if (!me?.id) return
    const at = new Date().toISOString().replace('T', ' ')
    await pb.collection('notifications').create({
      actor: me.id,
      actor_name: me.name || me.email || '',
      verb: input.verb,
      collection: input.collection,
      target_title: (input.targetTitle ?? '').slice(0, 200),
      source: input.source ?? 'ui',
      at,
    })
  } catch {
    /* notifiche best-effort */
  }
}

let clientCleanupPromise: Promise<void> | null = null

/** Pulizia opportunistica delle notifiche oltre i 30 giorni (una volta per sessione). */
export function cleanupOldNotificationsClient(): Promise<void> {
  if (!clientCleanupPromise) {
    clientCleanupPromise = (async () => {
      const threshold = dateFieldValue(addDaysISO(todayISO(), -30))
      const old = await pb
        .collection('notifications')
        .getFullList({ filter: `at < "${threshold}"` })
      for (const rec of old) {
        try {
          await pb.collection('notifications').delete(rec.id as string)
        } catch {
          /* continua con le altre */
        }
      }
    })().catch(() => {
      clientCleanupPromise = null
    })
  }
  return clientCleanupPromise
}
