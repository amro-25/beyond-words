import type { ConnectionState } from '@/lib/nurse-inbox'

type ConnectionBadgeProps = { state: ConnectionState }

const stateDetails: Record<ConnectionState, { label: string; color: string }> = {
  NOT_PAIRED: { label: 'Not paired', color: 'bg-[var(--muted)]' },
  CONNECTING: { label: 'Connecting', color: 'bg-amber-400' },
  CONNECTED: { label: 'Connected', color: 'bg-[var(--signal)]' },
  DISCONNECTED: { label: 'Disconnected', color: 'bg-[#e1534b]' },
}

export function ConnectionBadge({ state }: ConnectionBadgeProps) {
  const details = stateDetails[state]
  return (
    <div className="flex flex-col gap-1" role="status" aria-live="polite">
      <span className="inline-flex items-center gap-2 text-sm font-bold">
        <span className={`size-2.5 rounded-full ${details.color}`} aria-hidden="true" />
        {details.label}
      </span>
      {state === 'DISCONNECTED' && <span className="text-xs leading-relaxed text-[var(--muted)]">Messages may not arrive, check the tablet</span>}
    </div>
  )
}
