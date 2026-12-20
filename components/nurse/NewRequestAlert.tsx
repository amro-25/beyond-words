'use client'

import type { PatientLanguage, PatientTile } from '@/lib/tiles'

type NewRequestAlertProps = {
  bed: string
  tile: PatientTile
  nurseLanguage: 'en' | 'ms'
  patientLanguage: PatientLanguage
  onOpen: () => void
  onDismiss: () => void
}

export function NewRequestAlert({ bed, tile, nurseLanguage, patientLanguage, onOpen, onDismiss }: NewRequestAlertProps) {
  const bedLabel = bed ? (/^bed\s*/i.test(bed) ? bed.replace(/^bed\s*/i, 'Bed ') : `Bed ${bed}`) : 'Unlabelled bed'
  return (
    <aside className="fixed inset-x-3 top-3 z-20 mx-auto max-w-xl" aria-live="assertive" aria-label="New patient request">
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-h-20 w-full items-center justify-between gap-4 rounded-lg border-2 px-4 py-3 text-left shadow-lg ${tile.urgent ? 'border-[#e1534b] bg-[#e1534b] text-white' : 'border-[var(--signal)] bg-[var(--surface)] text-[var(--foreground)]'}`}
      >
        <span className="min-w-0">
          <span className="block font-mono text-xs font-bold uppercase tracking-wider">{tile.urgent ? 'Urgent request' : 'New request'} · {bedLabel}</span>
          <span className="mt-1 block text-base font-semibold leading-snug">{tile.sentence[nurseLanguage]}</span>
          <span className={`mt-1 block text-xs ${tile.urgent ? 'text-white/80' : 'text-[var(--muted)]'}`}>Patient language: {patientLanguage.toUpperCase()}</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-sm font-bold">View</span>
      </button>
      <button type="button" onClick={onDismiss} className="sr-only">Dismiss new request alert</button>
    </aside>
  )
}
