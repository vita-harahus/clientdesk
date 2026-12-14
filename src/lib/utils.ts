import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { differenceInCalendarDays, format, formatDistanceToNowStrict, parseISO } from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const todayISO = () => format(new Date(), 'yyyy-MM-dd')
export const formatDate = (iso: string) => format(parseISO(iso), 'MMM d, yyyy')
export const formatShortDate = (iso: string) => format(parseISO(iso), 'MMM d')
export const formatDateTime = (iso: string) => format(parseISO(iso), 'MMM d, HH:mm')
export const timeAgo = (iso: string) => `${formatDistanceToNowStrict(parseISO(iso))} ago`

export function daysUntil(dateISO: string) {
  return differenceInCalendarDays(parseISO(dateISO), new Date())
}

export function dueLabel(dateISO: string) {
  const d = daysUntil(dateISO)
  if (d < -1) return `${-d} days overdue`
  if (d === -1) return '1 day overdue'
  if (d === 0) return 'Due today'
  if (d === 1) return 'Due tomorrow'
  return `Due in ${d} days`
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.'
}
