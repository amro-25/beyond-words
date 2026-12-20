// Part 4 - AI personalisation: measured results (testing evidence for the judges).
// Every number here is MEASURED from recorded choices, never estimated.

import type { UsageEvent } from '@/lib/ai/usage-store'
import { gesturesNeeded, positionOf } from '@/lib/ai/predictor'

export type AiMetrics = {
  sampleSize: number
  top1Accuracy: number // % of choices where the chosen tile was the AI's #1 suggestion
  top3Accuracy: number // % where it was in the AI's top 3
  avgGesturesWithAI: number // average eye gestures actually used
  avgGesturesWithoutAI: number // what it would have cost from the fixed default start (page 1, tile 1)
  gesturesSavedPercent: number
  simulated: boolean // true if any demo data is included -> must be labelled "simulated"
}

const round1 = (value: number) => Math.round(value * 10) / 10

export function computeMetrics(events: UsageEvent[]): AiMetrics {
  const n = events.length
  if (n === 0) {
    return { sampleSize: 0, top1Accuracy: 0, top3Accuracy: 0, avgGesturesWithAI: 0, avgGesturesWithoutAI: 0, gesturesSavedPercent: 0, simulated: false }
  }
  let top1 = 0
  let top3 = 0
  let withAI = 0
  let withoutAI = 0
  for (const event of events) {
    if (event.predictedTop3[0] === event.tileId) top1 += 1
    if (event.predictedTop3.includes(event.tileId)) top3 += 1
    withAI += event.gesturesUsed
    withoutAI += gesturesNeeded({ page: 0, index: 0 }, positionOf(event.tileId))
  }
  const avgWith = withAI / n
  const avgWithout = withoutAI / n
  return {
    sampleSize: n,
    top1Accuracy: round1((top1 / n) * 100),
    top3Accuracy: round1((top3 / n) * 100),
    avgGesturesWithAI: round1(avgWith),
    avgGesturesWithoutAI: round1(avgWithout),
    gesturesSavedPercent: avgWithout > 0 ? round1(((avgWithout - avgWith) / avgWithout) * 100) : 0,
    simulated: events.some((event) => event.simulated === true),
  }
}
