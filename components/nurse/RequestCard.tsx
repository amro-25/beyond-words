'use client'

import { Activity, Bath, Droplet, Moon, RotateCcw, Siren, Smile, Utensils } from 'lucide-react'
import type { PatientLanguage, PatientTile } from '@/lib/tiles'

const tileIcons = {
  water: Droplet,
  food: Utensils,
  pain: Activity,
  help: Siren,
  toilet: Bath,
  rest: Moon,
  comfortable: Smile,
  reposition: RotateCcw,
}

const languageNames: Record<PatientLanguage, string> = {
  en: 'English',
  ms: 'Malay',
  zh: 'Chinese',
  ta: 'Tamil',
}

type RequestCardProps = {
  id: string
  bed: string
  tile: PatientTile
  patientLanguage: PatientLanguage
  nurseLanguage: 'en' | 'ms'
  time: number
  waiting: boolean
  onAcknowledge: (id: string) => void
}

export function RequestCard({ id, bed, tile, patientLanguage, nurseLanguage, time, waiting, onAcknowledge }: RequestCardProps) {
  const Icon = tileIcons[tile.id as keyof typeof tileIcons]
  const ago = Math.max(0, Math.floor((Date.now() - time) / 60000))
  const age = ago < 1 ? 'Just now' : `${ago} ${ago === 1 ? 'min' : 'mins'} ago`
  const bedLabel = bed ? (/^bed\s*/i.test(bed) ? bed.replace(/^bed\s*/i, 'Bed ') : `Bed ${bed}`) : 'Unlabelled bed'

  return (
    <article
      id={`request-${id}`}
      className={`flex flex-col gap-4 rounded-lg border p-4 ${tile.urgent ? 'border-[#e1534b] bg-[#e1534b]/15' : 'border-[var(--line)] bg-[var(--surface)]'} ${waiting ? 'animate-pulse' : ''}`}
      aria-label={`${tile.urgent ? 'Urgent. ' : ''}${bedLabel}. ${tile.sentence[nurseLanguage]}`}
    >
      <div className="flex items-start gap-4">
        <span className={`grid size-14 shrink-0 place-items-center rounded-md ${tile.urgent ? 'bg-[#e1534b] text-white' : 'bg-[var(--background)] text-[var(--signal)]'}`} aria-hidden="true">
          <Icon size={30} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold leading-tight">{bedLabel}</h2>
            {tile.urgent && <span className="rounded-sm bg-[#e1534b] px-2 py-1 font-mono text-xs font-bold tracking-wide text-white">URGENT</span>}
          </div>
          <p className="mt-2 text-lg font-semibold leading-relaxed">{tile.sentence[nurseLanguage]}</p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">Patient language: {languageNames[patientLanguage]}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
            <time dateTime={new Date(time).toISOString()}>{age}</time>
            {waiting && <span className="font-semibold text-[#e1534b]">Waiting 2+ min</span>}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onAcknowledge(id)}
        className="min-h-14 w-full rounded-md bg-[var(--signal)] px-5 text-lg font-bold text-[var(--background)] active:brightness-90"
        aria-label={`Acknowledge ${bed ? `Bed ${bed}` : 'unlabelled bed'} request`}
      >
        OK
      </button>
    </article>
  )
}
