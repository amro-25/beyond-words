'use client'

import type { PatientLanguage, PatientTile } from '@/lib/tiles'

const confirmationCopy: Record<PatientLanguage, { question: string; yes: string; no: string }> = {
  en: { question: 'Send this?', yes: 'Blink = YES', no: 'Look up = NO' },
  ms: { question: 'Hantar ini?', yes: 'Kelip = YA', no: 'Pandang atas = TIDAK' },
  zh: { question: '发送这条信息？', yes: '眨眼 = 是', no: '向上看 = 否' },
  ta: { question: 'இதை அனுப்பவா?', yes: 'கண் சிமிட்டவும் = ஆம்', no: 'மேலே பார்க்கவும் = இல்லை' },
}

export function ConfirmOverlay({ tile, language }: { tile: PatientTile; language: PatientLanguage }) {
  const copy = confirmationCopy[language]
  return (
    <div className="patient-overlay" role="alertdialog" aria-modal="true" aria-labelledby="confirm-question">
      <div className="patient-overlay-card">
        <p className="patient-overlay-label">{tile.label[language]}</p>
        <h1 id="confirm-question">{copy.question}</h1>
        <p className="patient-overlay-hint">{copy.yes}<span aria-hidden="true"> · </span>{copy.no}</p>
      </div>
    </div>
  )
}
