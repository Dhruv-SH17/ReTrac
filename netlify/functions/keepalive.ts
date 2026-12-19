import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'

// Daily query so the free Supabase project is not paused for inactivity.
export default async () => {
  const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!)
  const { error } = await db.rpc('keepalive')
  if (error) throw new Error(`Keep-alive failed: ${error.message}`)
}

export const config: Config = { schedule: '@daily' }
