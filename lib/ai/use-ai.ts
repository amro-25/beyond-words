'use client'

// Part 4 - React hook that connects the AI to a screen.
// It keeps the learning data in state, works out the suggestions, and records choices.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { addEvent, clearEvents, isLearningEnabled, loadEvents, replaceEvents, setLearningEnabled, type UsageEvent } from '@/lib/ai/usage-store'
import { aiStatus, positionOf, predict, type Prediction, type TilePosition } from '@/lib/ai/predictor'
import { computeMetrics } from '@/lib/ai/metrics'
import { generateDemoHistory } from '@/lib/ai/demo-history'

export function useAi() {
  const [events, setEvents] = useState<UsageEvent[]>([])
  const [enabled, setEnabledState] = useState(true)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    setEvents(loadEvents())
    setEnabledState(isLearningEnabled())
    // Refresh the time every minute so time-of-day suggestions stay current.
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const predictions: Prediction[] = useMemo(() => predict(events, now), [events, now])
  const metrics = useMemo(() => computeMetrics(events), [events])
  const status = aiStatus(events)

  // Where the highlight should start: the #1 suggestion, or tile 1 when learning is off.
  const startPosition = useCallback((): { position: TilePosition; startTileId: string; top3: string[] } => {
    const fresh = predict(events, new Date())
    const top3 = fresh.slice(0, 3).map((p) => p.tileId)
    if (!enabled) return { position: { page: 0, index: 0 }, startTileId: 'water', top3 }
    return { position: positionOf(top3[0]), startTileId: top3[0], top3 }
  }, [events, enabled])

  const record = useCallback((event: UsageEvent) => {
    if (!enabled) return
    setEvents(addEvent(event))
  }, [enabled])

  const setEnabled = useCallback((value: boolean) => {
    setLearningEnabled(value)
    setEnabledState(value)
  }, [])

  const loadDemo = useCallback(() => {
    setEvents(replaceEvents(generateDemoHistory(new Date())))
  }, [])

  const reset = useCallback(() => {
    clearEvents()
    setEvents([])
  }, [])

  return { events, enabled, predictions, metrics, status, startPosition, record, setEnabled, loadDemo, reset }
}
