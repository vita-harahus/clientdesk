import * as T from '@radix-ui/react-tabs'
import { cn } from '@/lib/utils'

export const Tabs = T.Root
export const TabsContent = T.Content

export function TabsList({ className, ...p }: T.TabsListProps) {
  return <T.List className={cn('inline-flex rounded-lg bg-line-2 p-1', className)} {...p} />
}

export function TabsTrigger({ className, ...p }: T.TabsTriggerProps) {
  return (
    <T.Trigger
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-muted transition-colors data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-card [&_svg]:size-4',
        className,
      )}
      {...p}
    />
  )
}
