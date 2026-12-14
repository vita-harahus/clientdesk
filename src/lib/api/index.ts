import { createDemoApi } from './demo'
import { createSupabaseApi } from './supabase'
import type { DataApi } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Supabase when both env vars are set, otherwise the in-browser demo backend. */
export const api: DataApi = url && key ? createSupabaseApi(url, key) : createDemoApi()

export * from './types'
