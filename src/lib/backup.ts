import { pb } from './pb'

/**
 * Export/import JSON di tutti i dati familiari (portabilità e backup lato
 * utente). Ordine di importazione: prima le collezioni "genitore" (reparti,
 * modelli), poi quelle che le referenziano. Le foto allegate (documenti,
 * volantini) NON viaggiano nel JSON: resta il backup del volume PocketBase.
 * Gli account utente non vengono esportati (password/credenziali mai nel file).
 */
const EXPORT_ORDER = [
  'categories',
  'shopping_templates',
  'template_items',
  'shopping_items',
  'pantry_items',
  'frequent_items',
  'tasks',
  'task_completions',
  'meal_entries',
  'expenses',
  'contacts',
  'documents',
  'calendar_notes',
  'flyers',
  'known_products',
] as const

const FILE_COLLECTIONS = new Set(['documents', 'flyers'])
const MAX_RECORDS_PER_COLLECTION = 5000

type RawRecord = Record<string, unknown>

function cleanRecord(record: RawRecord, collection: string): RawRecord {
  const { expand: _expand, collectionId: _cid, collectionName: _cname, ...rest } = record
  if (FILE_COLLECTIONS.has(collection)) delete rest.file
  return rest
}

export interface BackupPayload {
  app: 'abita'
  version: 1
  exportedAt: string
  collections: Record<string, RawRecord[]>
}

export async function exportAllData(): Promise<{ json: string; totalRecords: number }> {
  const collections: Record<string, RawRecord[]> = {}
  let totalRecords = 0
  for (const name of EXPORT_ORDER) {
    const records = (await pb.collection(name).getFullList()) as unknown as RawRecord[]
    collections[name] = records.map((r) => cleanRecord(r, name))
    totalRecords += records.length
  }
  const payload: BackupPayload = {
    app: 'abita',
    version: 1,
    exportedAt: new Date().toISOString(),
    collections,
  }
  return { json: JSON.stringify(payload, null, 2), totalRecords }
}

export interface ImportResult {
  created: number
  updated: number
  failed: number
}

function parseBackup(jsonText: string): Record<string, RawRecord[]> {
  const data = JSON.parse(jsonText) as { app?: unknown; collections?: Record<string, unknown> }
  if (!data || typeof data !== 'object' || !data.collections || typeof data.collections !== 'object') {
    throw new Error('Formato backup non valido')
  }
  if (data.app !== undefined && data.app !== 'abita') {
    throw new Error('File di un\'altra app: importazione annullata')
  }
  const out: Record<string, RawRecord[]> = {}
  for (const [name, value] of Object.entries(data.collections)) {
    if (!(EXPORT_ORDER as readonly string[]).includes(name)) continue
    if (!Array.isArray(value)) continue
    out[name] = value.filter(
      (r): r is RawRecord => !!r && typeof r === 'object' && !Array.isArray(r),
    )
  }
  return out
}

const VALID_ID = /^[a-z0-9]{15}$/

async function upsertRecord(collection: string, raw: RawRecord): Promise<'created' | 'updated'> {
  const data = cleanRecord({ ...raw }, collection)
  const id = typeof data.id === 'string' && VALID_ID.test(data.id) ? data.id : undefined
  if (!id) delete data.id
  if (id) {
    try {
      await pb.collection(collection).getOne(id)
      await pb.collection(collection).update(id, data)
      return 'updated'
    } catch {
      // Non esiste (o non leggibile): prova a crearlo con lo stesso id.
    }
  }
  await pb.collection(collection).create(data)
  return 'created'
}

export async function importAllData(jsonText: string): Promise<ImportResult> {
  const collections = parseBackup(jsonText)
  const result: ImportResult = { created: 0, updated: 0, failed: 0 }
  for (const name of EXPORT_ORDER) {
    const records = (collections[name] ?? []).slice(0, MAX_RECORDS_PER_COLLECTION)
    for (const record of records) {
      try {
        const outcome = await upsertRecord(name, record)
        result[outcome]++
      } catch {
        result.failed++
      }
    }
  }
  return result
}
