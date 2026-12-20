'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, Bath, Droplet, Moon, RotateCcw, Siren, Smile, Utensils } from 'lucide-react'
import type { PatientLanguage, PatientTile } from '@/lib/tiles'

type TileGridProps = {
  tiles: PatientTile[]
  selectedIndex: number
  language: PatientLanguage
  suggestedIndex?: number // Part 4: the AI's top suggestion on this page (badge only)
}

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

const suggestedText: Record<PatientLanguage, string> = { en: 'Suggested', ms: 'Cadangan', zh: '推荐', ta: 'பரிந்துரை' }

export function TileGrid({ tiles, selectedIndex, language, suggestedIndex }: TileGridProps) {
  return (
    <div className="patient-tile-grid" aria-label="Communication choices">
      {tiles.map((tile, index) => (
        <PatientTileCard
          key={tile.id}
          tile={tile}
          language={language}
          selected={index === selectedIndex}
          suggested={index === suggestedIndex}
        />
      ))}
    </div>
  )
}

function PatientTileCard({ tile, language, selected, suggested }: { tile: PatientTile; language: PatientLanguage; selected: boolean; suggested?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const Icon = tileIcons[tile.id as keyof typeof tileIcons]

  useEffect(() => {
    // A local 404 can happen before React hydrates, so check the loaded image too.
    if (imageRef.current?.complete && imageRef.current.naturalWidth === 0) setImageFailed(true)
  }, [tile.image])

  return (
    <div
      className={`patient-tile${selected ? ' patient-tile-selected' : ''}`}
      aria-current={selected ? 'true' : undefined}
      aria-label={tile.label[language]}
    >
      <div className="patient-tile-image">
        {!imageFailed ? (
          // Tile photos are supplied locally by the care team; missing files use an offline icon.
          <img ref={imageRef} src={tile.image} alt="" onError={() => setImageFailed(true)} />
        ) : (
          <Icon aria-hidden="true" strokeWidth={1.8} />
        )}
      </div>
      <span className="patient-tile-label">{tile.label[language]}</span>
      {suggested && <span className="patient-tile-suggested">{suggestedText[language]}</span>}
    </div>
  )
}
