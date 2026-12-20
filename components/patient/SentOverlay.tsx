'use client'

import type { PatientLanguage, PatientTile } from '@/lib/tiles'

const sentLabels: Record<PatientLanguage, string> = {
  en: 'Message sent',
  ms: 'Mesej dihantar',
  zh: '信息已发送',
  ta: 'செய்தி அனுப்பப்பட்டது',
}

export function SentOverlay({ tile, language }: { tile: PatientTile; language: PatientLanguage }) {
  return (
    <div className={`patient-overlay patient-sent${tile.urgent ? ' patient-sent-urgent' : ''}`} role="status" aria-live="assertive">
      <div className="patient-overlay-card">
        <p className="patient-overlay-label">{sentLabels[language]}</p>
        <h1>{tile.sentence[language]}</h1>
      </div>
    </div>
  )
}
