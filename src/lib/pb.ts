import PocketBase from 'pocketbase'

const url =
  (import.meta.env.VITE_PB_URL as string | undefined) ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8090')

export const pb = new PocketBase(url)
pb.autoCancellation(false)

export interface BaseRecord {
  id: string
  // PocketBase 0.40 non restituisce created/updated nelle risposte API:
  // vanno trattati come opzionali (per ordinare usare l'id, che è crescente).
  created?: string
  updated?: string
  collectionId?: string
  collectionName?: string
}

export interface AppUser extends BaseRecord {
  email: string
  name?: string
  role?: 'admin' | 'member' | string
  is_active?: boolean
}

export interface Category extends BaseRecord {
  name: string
  code?: string
  icon?: string
  sort_order?: number
}

export interface FrequentItem extends BaseRecord {
  name: string
  category?: string
  default_quantity?: number
  unit?: string
  note?: string
  is_favorite?: boolean
  last_used_at?: string
  expand?: { category?: Category }
}

export type ShoppingStatus = 'to_buy' | 'bought'

export interface ShoppingItem extends BaseRecord {
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  status: ShoppingStatus
  added_by?: string
  bought_at?: string
  sort_order?: number
  flyer?: string
  offer_price?: number
  expand?: { category?: Category; added_by?: AppUser; flyer?: Flyer }
}

export interface Flyer extends BaseRecord {
  supermarket: string
  file?: string
  valid_from?: string
  valid_until?: string
  note?: string
  /** Testo estratto dal PDF all'upload (pochi KB), per rileggere le info senza riaprire il file. */
  extracted_text?: string
  added_by?: string
}

export interface ProductRole {
  group: string
  weight: number
}

export interface PantryItem extends BaseRecord {
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  expiry_date?: string
  added_by?: string
  barcode?: string
  brand?: string
  food_group?: string
  image_url?: string
  nutriments?: Record<string, number>
  nutriscore?: string
  nova_group?: number
  roles?: ProductRole[]
  expand?: { category?: Category }
}

export type FrequencyType = 'once' | 'days' | 'weekly' | 'monthly'

export interface Task extends BaseRecord {
  title: string
  note?: string
  frequency_type: FrequencyType
  frequency_value?: number
  weekday?: number
  next_due_date?: string
  assigned_to?: string
  is_active?: boolean
  expand?: { assigned_to?: AppUser }
}

export interface TaskCompletion extends BaseRecord {
  task: string
  task_title?: string
  completed_by?: string
  completed_at?: string
  note?: string
  expand?: { task?: Task; completed_by?: AppUser }
}

export interface ShoppingTemplate extends BaseRecord {
  name: string
}

export interface MealIngredient {
  name: string
  quantity?: number
  unit?: string
}

export type MealSlot = 'lunch' | 'dinner'

export interface MealEntry extends BaseRecord {
  entry_date?: string
  slot: MealSlot
  title: string
  notes?: string
  ingredients?: MealIngredient[]
  created_by?: string
}

export type ExpenseCategory =
  | 'shopping'
  | 'bills'
  | 'home'
  | 'health'
  | 'leisure'
  | 'other'

export interface Expense extends BaseRecord {
  title: string
  amount?: number
  paid_by?: string
  paid_at?: string
  /** Scadenza pagamento (bollette): vuota = nessun promemoria. */
  due_date?: string
  /** Valuta dell'importo (ISO 4217); assente nei record storici → valuta del dispositivo. */
  currency?: string
  /** Documento/scontrino collegato (anteprima in-app). */
  receipt?: string
  category?: ExpenseCategory | string
  note?: string
  expand?: { paid_by?: AppUser; receipt?: HouseholdDocument }
}

export type NotificationVerb = 'created' | 'updated' | 'deleted' | 'bought'

export interface AppNotification extends BaseRecord {
  actor?: string
  actor_name?: string
  verb?: NotificationVerb | string
  collection?: string
  target_title?: string
  source?: 'ui' | 'voice' | string
  at?: string
  expand?: { actor?: AppUser }
}

export interface AppSecret extends BaseRecord {
  key: string
  value?: string
}

export interface AppMeta extends BaseRecord {
  key: string
  value?: string
}

export interface CalendarNote extends BaseRecord {
  title: string
  note?: string
  date?: string
  added_by?: string
}

export type ContactType = 'emergency' | 'professional' | 'personal' | 'other'

export interface Contact extends BaseRecord {
  name: string
  type?: ContactType | string
  phone?: string
  email?: string
  notes?: string
}

export type DocumentCategory = 'warranty' | 'receipt' | 'contract' | 'other'

export interface HouseholdDocument extends BaseRecord {
  title: string
  category?: DocumentCategory | string
  expiry_date?: string
  file?: string
  note?: string
  added_by?: string
}

export interface KnownProduct extends BaseRecord {
  barcode: string
  name: string
  brand?: string
  quantity?: number
  unit?: string
  category?: string
  food_group?: string
  image_url?: string
  nutriments?: Record<string, number>
  nutriscore?: string
  nova_group?: number
  roles?: ProductRole[]
  categories_tags?: string[]
  pnns1?: string
  pnns2?: string
}

export interface TemplateItem extends BaseRecord {
  template: string
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  expand?: { category?: Category }
}
