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
}

export interface Category extends BaseRecord {
  name: string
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
  expand?: { category?: Category; added_by?: AppUser }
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

export interface TemplateItem extends BaseRecord {
  template: string
  name: string
  quantity?: number
  unit?: string
  note?: string
  category?: string
  expand?: { category?: Category }
}
