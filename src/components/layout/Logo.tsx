export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-brand-600" />
      <path d="M9 10.5h10.5l3.5 3.5v8.5H9z" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      <path
        d="M12.5 17.5l2.3 2.3 4.4-4.6"
        fill="none"
        className="stroke-accent"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark />
      <span className={`text-[16px] font-semibold tracking-[-0.02em] ${light ? 'text-sidebar-ink' : 'text-ink'}`}>
        ClientDesk
      </span>
    </span>
  )
}
