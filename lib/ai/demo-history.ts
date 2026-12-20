// Part 4 - AI personalisation: SIMULATED demo data.
// Creates 7 days of realistic, made-up choices so the AI can be shown live at the hackathon.
// Every event is marked simulated: true and the UI always labels it "Simulated demo data".
// Results from this data must never be presented as real measured results.

import type { UsageEvent } from '@/lib/ai/usage-store'
import { gesturesNeeded, positionOf, predict } from '@/lib/ai/predictor'

// A small deterministic random generator, so the demo looks the same every time.
function makeRandom(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

// Typical day for one simulated patient: [hour, tileId]
const DAY_PATTERN: [number, string][] = [
  [7.5, 'water'], [8.2, 'food'], [9.5, 'reposition'], [10.5, 'water'],
  [12.4, 'food'], [13.6, 'water'], [14.5, 'toilet'], [15.5, 'reposition'],
  [16.5, 'water'], [18.6, 'food'], [20.0, 'comfortable'], [21.5, 'rest'], [22.5, 'rest'],
]

export function generateDemoHistory(now = new Date()): UsageEvent[] {
  const random = makeRandom(42)
  const events: UsageEvent[] = []
  for (let day = 7; day >= 1; day -= 1) {
    for (const [hour, tileId] of DAY_PATTERN) {
      if (random() < 0.15) continue // skip some, real days are not perfect
      const when = new Date(now)
      when.setDate(when.getDate() - day)
      when.setHours(0, 0, 0, 0)
      const jitter = (random() - 0.5) * 0.8 // +/- 24 minutes
      const time = when.getTime() + (hour + jitter) * 3600 * 1000
      // Occasionally pain or help (rare, unpredictable).
      const chosen = random() < 0.05 ? (random() < 0.5 ? 'pain' : 'help') : tileId
      const top3 = predict(events, new Date(time)).slice(0, 3).map((p) => p.tileId)
      const start = positionOf(top3[0])
      events.push({
        tileId: chosen,
        time,
        gesturesUsed: gesturesNeeded(start, positionOf(chosen)),
        startTileId: top3[0],
        predictedTop3: top3,
        simulated: true,
      })
    }
  }
  return events
}
