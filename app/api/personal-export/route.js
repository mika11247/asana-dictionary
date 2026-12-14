import { createClient } from '@supabase/supabase-js'
import { ASANA_TYPES, TYPE_LABELS, CHAKRAS, CHAKRA_LABELS, PILATES_APPARATUS_LABELS } from '@/lib/categories'
import { handleExport } from '@/lib/export-handler.mjs'

export const runtime = 'nodejs'
export const maxDuration = 300

const categories = {
  main: { yoga:'アーサナ', pilates:'ピラティス', training:'種目（トレーニング）' },
  tag_field: 'types', types: ASANA_TYPES, type_labels: TYPE_LABELS,
  chakras: CHAKRAS, chakra_labels: CHAKRA_LABELS, apparatus: PILATES_APPARATUS_LABELS,
}

export function POST(request) {
  return handleExport(request, (token) => createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        headers: { Authorization: 'Bearer ' + token },
        fetch: (url, init) => fetch(url, {
          ...init, cache:'no-store', redirect:'error',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000), ...(init?.signal ? [init.signal] : [])]),
        }),
      },
    }
  ), categories)
}
