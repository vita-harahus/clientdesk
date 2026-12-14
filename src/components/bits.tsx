import { Check, FileText, Image as ImageIcon, FileSpreadsheet, File as FileIcon } from 'lucide-react'
import { ITEM_STATUS_LABEL, PERIOD_STATUS_LABEL, PERIOD_STEPS, ROLE_LABEL } from '@/lib/permissions'
import type { ItemStatus, PeriodStatus, Role } from '@/lib/types'
import { cn } from '@/lib/utils'

const PERIOD_TONE: Record<PeriodStatus, string> = {
  documents: 'bg-st-documents-bg text-st-documents',
  in_progress: 'bg-st-progress-bg text-st-progress',
  review: 'bg-st-review-bg text-st-review',
  filed: 'bg-st-filed-bg text-st-filed',
}

export function PeriodBadge({ status, className }: { status: PeriodStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium',
        PERIOD_TONE[status],
        className,
      )}
    >
      {PERIOD_STATUS_LABEL[status]}
    </span>
  )
}

const ITEM_TONE: Record<ItemStatus, string> = {
  missing: 'bg-line-2 text-muted',
  received: 'bg-brand-50 text-brand',
  verified: 'bg-ok-bg text-ok',
  needs_replacement: 'bg-danger-bg text-danger',
}

export function ItemBadge({ status, className }: { status: ItemStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium',
        ITEM_TONE[status],
        className,
      )}
    >
      {status === 'verified' && <Check className="size-3" />}
      {ITEM_STATUS_LABEL[status]}
    </span>
  )
}

const ROLE_TONE: Record<Role, string> = {
  admin: 'bg-accent-50 text-[#8A5A14]',
  accountant: 'bg-brand-50 text-brand',
  client: 'bg-line-2 text-ink-2',
}

export function RolePill({ role, className }: { role: Role; className?: string }) {
  return (
    <span
      className={cn(
        'rounded-md px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        ROLE_TONE[role],
        className,
      )}
    >
      {ROLE_LABEL[role]}
    </span>
  )
}

/** Collecting documents → In progress → Review → Filed */
export function Stepper({ status, compact = false }: { status: PeriodStatus; compact?: boolean }) {
  const at = PERIOD_STEPS.indexOf(status)
  return (
    <ol className="flex w-full items-start" aria-label={`Status: ${PERIOD_STATUS_LABEL[status]}`}>
      {PERIOD_STEPS.map((s, i) => {
        const done = i < at || status === 'filed'
        const current = i === at && status !== 'filed'
        return (
          <li key={s} className={cn('flex min-w-0 items-start', i < PERIOD_STEPS.length - 1 && 'flex-1')}>
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-semibold',
                  done && 'border-brand bg-brand text-white',
                  current && 'border-brand bg-surface text-brand ring-4 ring-brand-100',
                  !done && !current && 'border-line bg-surface text-faint',
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              {!compact && (
                <span
                  className={cn(
                    'max-w-[5.5rem] text-center text-[11.5px] font-medium leading-tight sm:max-w-none sm:whitespace-nowrap',
                    current ? 'text-ink' : 'text-muted',
                  )}
                >
                  {PERIOD_STATUS_LABEL[s]}
                </span>
              )}
            </div>
            {i < PERIOD_STEPS.length - 1 && (
              <span
                className={cn(
                  'mx-1.5 mt-[13px] h-0.5 min-w-3 flex-1 rounded-full',
                  i < at || status === 'filed' ? 'bg-brand' : 'bg-line',
                )}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-full bg-line-2', className)}>
      <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  )
}

export function FileGlyph({ mime, className }: { mime: string; className?: string }) {
  const Icon = mime.startsWith('image/')
    ? ImageIcon
    : mime === 'application/pdf'
      ? FileText
      : /sheet|excel|csv/.test(mime)
        ? FileSpreadsheet
        : FileIcon
  return (
    <span
      className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand', className)}
    >
      <Icon className="size-[18px]" strokeWidth={1.8} />
    </span>
  )
}

export function Confidence({ value }: { value: number }) {
  const tone = value >= 0.8 ? 'bg-ok' : value >= 0.6 ? 'bg-accent' : 'bg-faint'
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted" title="How sure the AI is">
      <span className="flex gap-0.5">
        {[0.35, 0.6, 0.8].map((t) => (
          <span key={t} className={cn('h-2.5 w-1 rounded-full', value >= t ? tone : 'bg-line')} />
        ))}
      </span>
      {Math.round(value * 100)}% sure
    </span>
  )
}
