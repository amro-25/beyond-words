'use client'

// Part 4 - AI personalisation panel (for the caregiver / judges, never for eye gestures).

import { useState } from 'react'
import { patientTilePages } from '@/lib/tiles'
import type { useAi } from '@/lib/ai/use-ai'
import { MIN_EVENTS } from '@/lib/ai/predictor'

const labelOf = (id: string) => patientTilePages.flat().find((tile) => tile.id === id)?.label.en ?? id

export function AiInsights({ ai }: { ai: ReturnType<typeof useAi> }) {
  const [confirm, setConfirm] = useState<'demo' | 'reset' | null>(null)
  const m = ai.metrics

  return (
    <div className="ai-insights">
      <label className="ai-row">
        <input type="checkbox" checked={ai.enabled} onChange={(event) => ai.setEnabled(event.target.checked)} />
        <span><strong>Learning {ai.enabled ? 'ON' : 'OFF'}</strong> · {ai.status === 'LEARNING' ? `Learning (${ai.events.length} of ${MIN_EVENTS} choices)` : 'Active'}</span>
      </label>

      {m.simulated && <p className="ai-simulated">SIMULATED DEMO DATA. These numbers are not real patient results.</p>}

      <div className="ai-columns">
        <div>
          <h3>Suggestions right now</h3>
          <ol>
            {ai.predictions.slice(0, 3).map((p) => (
              <li key={p.tileId}>
                <strong>{labelOf(p.tileId)}</strong> <span className="ai-score">{Math.round(p.score * 100)}%</span>
                {p.reasons.length > 0 && <small>{p.reasons.join(' · ')}</small>}
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h3>Measured results {m.simulated ? '(simulated)' : ''}</h3>
          {m.sampleSize === 0 ? <p className="ai-muted">No choices recorded yet.</p> : (
            <dl>
              <dt>Choices recorded</dt><dd>{m.sampleSize}</dd>
              <dt>#1 suggestion correct</dt><dd>{m.top1Accuracy}%</dd>
              <dt>In top 3</dt><dd>{m.top3Accuracy}%</dd>
              <dt>Eye gestures per message</dt><dd>{m.avgGesturesWithAI} with AI vs {m.avgGesturesWithoutAI} without</dd>
              <dt>Gestures saved</dt><dd>{m.gesturesSavedPercent}%</dd>
            </dl>
          )}
        </div>
      </div>

      <div className="ai-actions">
        {confirm === null && <>
          <button type="button" onClick={() => setConfirm('demo')}>Load simulated demo data</button>
          <button type="button" onClick={() => setConfirm('reset')}>Reset learning</button>
        </>}
        {confirm !== null && <>
          <span>{confirm === 'demo' ? 'Replace learning data with 7 days of SIMULATED choices?' : 'Delete all AI learning data?'}</span>
          <button type="button" onClick={() => { if (confirm === 'demo') ai.loadDemo(); else ai.reset(); setConfirm(null) }}>Yes</button>
          <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
        </>}
      </div>
      <p className="ai-muted">On-device only. Stores tile, time and gesture count. No names, no messages, nothing sent to the hub. Tile positions never move.</p>
    </div>
  )
}
