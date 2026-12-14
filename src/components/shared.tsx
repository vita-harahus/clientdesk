import { useMemo } from 'react'
import { ExternalLink, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useAppData } from '@/auth/AppData'
import { api } from '@/lib/api'
import { summarize, type ClientSummary } from '@/lib/derive'
import { DOC_TYPE_LABEL } from '@/lib/permissions'
import type { DocumentRow } from '@/lib/types'
import { cn, errorText, fileSize, timeAgo } from '@/lib/utils'
import { Confidence, FileGlyph } from './bits'

/** Opens a file through the API, so every open is checked and written to the audit log. */
export async function openDocument(doc: DocumentRow) {
  try {
    const res = await api.openDocument(doc.id)
    if (res.url) {
      const tab = window.open(res.url, '_blank')
      if (!tab) toast.info('This window blocked the preview. Open ClientDesk in its own tab to view files.')
    }
    else toast.info('This is a sample file from the demo data, so there is nothing to preview. The open was still logged.')
  } catch (e) {
    toast.error(errorText(e))
  }
}

export function useSummaries(): ClientSummary[] {
  const { clients, periods, items, documents, profiles, latest } = useAppData()
  return useMemo(
    () => clients.map((c) => summarize(c, { periods, items, documents, profiles, latest })),
    [clients, periods, items, documents, profiles, latest],
  )
}

export function DocLine({ doc, showAi = false, className }: { doc: DocumentRow; showAi?: boolean; className?: string }) {
  const { byId } = useAppData()
  const who = byId.profile.get(doc.uploaded_by)?.full_name
  return (
    <div className={cn('group flex items-center gap-3', className)}>
      <FileGlyph mime={doc.mime} />
      <div className="min-w-0 flex-1 leading-tight">
        <button
          onClick={() => openDocument(doc)}
          className="flex max-w-full items-center gap-1 truncate text-left text-[13px] font-medium hover:text-brand"
        >
          <span className="truncate">{doc.file_name}</span>
          <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
        </button>
        <p className="truncate text-[12px] text-muted">
          {fileSize(doc.size)} · {who ? `${who}, ` : ''}
          {timeAgo(doc.created_at)}
        </p>
        {showAi && doc.ai_type && (
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-2">
            <Sparkles className="size-3 text-[#8A5A14]" />
            Looks like a {DOC_TYPE_LABEL[doc.ai_type].toLowerCase()}
            {doc.ai_period ? ` for ${doc.ai_period}` : ''}
            {doc.ai_confidence != null && <Confidence value={doc.ai_confidence} />}
          </p>
        )}
      </div>
    </div>
  )
}
