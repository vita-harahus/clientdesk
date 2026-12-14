import { useMemo } from 'react'
import { useAppData } from '@/auth/AppData'
import { summarize, type ClientSummary } from '@/lib/derive'

/** One summary per client, recomputed only when the underlying data changes. */
export function useSummaries(): ClientSummary[] {
  const { clients, periods, items, documents, profiles, latest } = useAppData()
  return useMemo(
    () => clients.map((c) => summarize(c, { periods, items, documents, profiles, latest })),
    [clients, periods, items, documents, profiles, latest],
  )
}
