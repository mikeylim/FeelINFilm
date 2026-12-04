const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const accountsConfigured = Boolean(url && key)
let connection

export function connectSupabase() {
  connection ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(url, key))
  return connection
}
