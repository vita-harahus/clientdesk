import { useCallback, useMemo, useRef, useState, type DragEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, CloudUpload, FileQuestion, Loader2, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppData, useMe } from '@/auth/AppData'
import { api } from '@/lib/api'
import { ai, type SortSuggestion } from '@/lib/ai'
import { DOC_TYPE_LABEL } from '@/lib/permissions'
import { cn, errorText, fileSize } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/field'
import { Confidence, FileGlyph } from '@/components/bits'
import { PageHeader } from '@/components/layout/AppShell'

const MAX_BYTES = 20 * 1024 * 1024
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.heic,.webp,.csv,.xlsx,.xls,.docx,.doc,.txt'
const NOT_SURE = ''

interface Pending {
  key: string
  file: File
  status: 'thinking' | 'ready' | 'uploading' | 'done' | 'error'
  suggestion: SortSuggestion | null
  itemId: string
  error?: string
}

/** Demo only: made-up files so visitors can try the flow without their own documents. */
const SAMPLES = [
  { name: 'Chase_business_checking_Nov_2026.pdf', mime: 'application/pdf' },
  { name: 'gusto_payroll_2026-11.pdf', mime: 'application/pdf' },
  { name: 'IMG_4821.jpg', mime: 'image/jpeg' },
]

export default function UploadPage() {
  const me = useMe()
  const clientId = me.client_id ?? ''
  const { periods, items, refresh } = useAppData()
  const [params] = useSearchParams()
  const preset = params.get('item')
  const [queue, setQueue] = useState<Pending[]>([])
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const open = useMemo(() => {
    const live = periods.filter((p) => p.client_id === clientId && p.status !== 'filed')
    return live.flatMap((p) =>
      items
        .filter((i) => i.period_id === p.id)
        .sort((a, b) => a.sort - b.sort)
        .map((i) => ({ ...i, period_label: p.label })),
    )
  }, [periods, items, clientId])

  const patch = (key: string, change: Partial<Pending>) =>
    setQueue((q) => q.map((p) => (p.key === key ? { ...p, ...change } : p)))

  const add = useCallback(
    (files: File[]) => {
      for (const file of files) {
        if (file.size > MAX_BYTES) {
          toast.error(`${file.name} is over 20 MB`)
          continue
        }
        const key = crypto.randomUUID()
        setQueue((q) => [...q, { key, file, status: 'thinking', suggestion: null, itemId: preset ?? NOT_SURE }])
        ai.sortDocument({
          file,
          file_name: file.name,
          mime: file.type || 'application/octet-stream',
          client_id: clientId,
          items: open.map((i) => ({ id: i.id, title: i.title, doc_type: i.doc_type, period_label: i.period_label })),
        })
          .then((s) =>
            setQueue((q) =>
              q.map((p) =>
                p.key === key ? { ...p, status: 'ready', suggestion: s, itemId: preset ?? s.item_id ?? NOT_SURE } : p,
              ),
            ),
          )
          .catch(() => patch(key, { status: 'ready' }))
      }
    },
    [clientId, open, preset],
  )

  const send = async (p: Pending) => {
    patch(p.key, { status: 'uploading' })
    try {
      const s = p.suggestion
      await api.uploadDocument({
        client_id: clientId,
        item_id: p.itemId || null,
        file: p.file,
        file_name: p.file.name,
        mime: p.file.type || 'application/octet-stream',
        ai: s
          ? {
              ai_type: s.doc_type,
              ai_period: s.period_label,
              ai_confidence: s.confidence,
              ai_item_id: s.item_id,
              ai_reason: s.reason,
            }
          : null,
      })
      patch(p.key, { status: 'done' })
      await refresh()
    } catch (e) {
      patch(p.key, { status: 'error', error: errorText(e) })
    }
  }

  const ready = queue.filter((p) => p.status === 'ready')
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    add([...e.dataTransfer.files])
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Upload documents"
        description="Drop files in. We suggest where each one belongs, and you confirm before it's filed."
      />

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors',
          drag ? 'border-brand bg-brand-50' : 'border-line bg-surface hover:border-brand-100 hover:bg-brand-50/40',
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand">
          <CloudUpload className="size-6" />
        </span>
        <p className="mt-3 font-medium">Drag files here, or tap to choose</p>
        <p className="mt-1 text-[12.5px] text-muted">
          PDF, photos, spreadsheets · up to 20 MB each · phone photos of receipts are fine
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            add([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </div>

      {api.mode === 'demo' && !queue.length && (
        <p className="mt-3 text-center text-[12.5px] text-muted">
          No files at hand? Try a sample:{' '}
          {SAMPLES.map((s, i) => (
            <span key={s.name}>
              {i > 0 && ' · '}
              <button
                className="font-medium text-brand hover:underline"
                onClick={() => add([new File([`Sample file: ${s.name}`], s.name, { type: s.mime })])}
              >
                {s.name}
              </button>
            </span>
          ))}
        </p>
      )}

      {queue.length > 0 && (
        <div className="mt-6 space-y-3">
          {queue.map((p) => (
            <Card key={p.key} className="p-4">
              <div className="flex items-start gap-3">
                <FileGlyph mime={p.file.type} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium">{p.file.name}</p>
                  <p className="text-[12px] text-muted">{fileSize(p.file.size)}</p>
                </div>
                {p.status !== 'uploading' && p.status !== 'done' && (
                  <button
                    onClick={() => setQueue((q) => q.filter((x) => x.key !== p.key))}
                    className="rounded-md p-1 text-faint hover:bg-line-2 hover:text-ink"
                    aria-label="Remove"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>

              {p.status === 'thinking' && (
                <p className="mt-3 flex items-center gap-2 text-[13px] text-muted">
                  <Loader2 className="size-4 animate-spin" /> Reading the file…
                </p>
              )}

              {(p.status === 'ready' || p.status === 'error') && (
                <div className="mt-3 space-y-3">
                  {p.suggestion && (
                    <div className="rounded-xl bg-accent-50 px-3.5 py-2.5 text-[13px]">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                        <Sparkles className="size-3.5 text-[#8A5A14]" />
                        Looks like a {DOC_TYPE_LABEL[p.suggestion.doc_type].toLowerCase()}
                        {p.suggestion.period_label ? ` for ${p.suggestion.period_label}` : ''}
                        <Confidence value={p.suggestion.confidence} />
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-ink-2">{p.suggestion.reason}</p>
                      {!p.suggestion.item_id && !preset && (
                        <p className="mt-1 text-[12.5px] text-ink-2">
                          Not sure enough to choose for you. Pick an item, or leave it for your accountant.
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select
                      value={p.itemId}
                      onChange={(e) => patch(p.key, { itemId: e.target.value })}
                      aria-label="Checklist item"
                      className="flex-1"
                    >
                      <option value={NOT_SURE}>Not sure: let my accountant sort it</option>
                      {open.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title} · {i.period_label}
                        </option>
                      ))}
                    </Select>
                    <Button onClick={() => send(p)}>{p.itemId ? 'File it here' : 'Send unsorted'}</Button>
                  </div>
                  {p.error && <p className="text-[12.5px] text-danger">{p.error}</p>}
                </div>
              )}

              {p.status === 'uploading' && (
                <p className="mt-3 flex items-center gap-2 text-[13px] text-muted">
                  <Loader2 className="size-4 animate-spin" /> Uploading securely…
                </p>
              )}
              {p.status === 'done' && (
                <p className="mt-3 flex items-center gap-2 text-[13px] text-ok">
                  <CheckCircle2 className="size-4" />
                  {p.itemId
                    ? `Filed under ${open.find((i) => i.id === p.itemId)?.title}`
                    : 'Sent to your accountant to sort'}
                </p>
              )}
            </Card>
          ))}
          {ready.length > 1 && (
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => ready.forEach(send)}>
                Send all {ready.length}
              </Button>
            </div>
          )}
        </div>
      )}

      {!open.length && (
        <p className="mt-6 flex items-center gap-2 text-[13px] text-muted">
          <FileQuestion className="size-4" /> No open month right now. Files you send go to your accountant to sort.
        </p>
      )}
    </div>
  )
}
