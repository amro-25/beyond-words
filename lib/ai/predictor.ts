// Part 4 - AI personalisation: the prediction model.
//
// HOW IT WORKS (simple English, for the pitch):
// For every tile we compute three numbers and mix them:
//   1. "Time of day" (60%): how often this patient chose this tile at a similar hour.
//      A choice 1 hour away counts a lot, 3 hours away a little, 6+ hours away almost nothing.
//   2. "Recently used" (25%): how often they chose it lately. Choices fade over time:
//      a choice 3 days ago counts half as much as one today (half-life = 3 days).
//   3. "Hospital routine" (15%): common sense that applies to everyone,
//      e.g. food around meal times, rest at night.
// With fewer than 10 recorded choices we only use the routine (status "LEARNING").
// The tile with the highest score is suggested and the highlight starts there,
// so the patient needs fewer tiring eye movements.
//
// SAFETY: the model only chooses where the highlight STARTS. Tile positions never move,
// nothing is sent automatically, and Pain/Help are always on page 1 and always visible.

import { patientTilePages } from '@/lib/tiles'
import type { UsageEvent } from '@/lib/ai/usage-store'

export type Prediction = { tileId: string; score: number; reasons: string[] }
export type AiStatus = 'LEARNING' | 'ACTIVE'

export const MIN_EVENTS = 10
const DAY_MS = 24 * 60 * 60 * 1000
const HALF_LIFE_DAYS = 3
const HOUR_SPREAD = 1.5
const WEIGHTS = { hourly: 0.6, recent: 0.25, prior: 0.15 }

const tileIds = patientTilePages.flat().map((tile) => tile.id)

function inRange(hour: number, from: number, to: number): boolean {
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to
}

function isMealTime(hour: number): boolean {
  return inRange(hour, 7, 9) || inRange(hour, 12, 14) || inRange(hour, 18, 20)
}

// The routine prior (same for every patient).
export function routinePrior(tileId: string, hour: number): number {
  switch (tileId) {
    case 'food': return isMealTime(hour) ? 1.0 : 0.1
    case 'rest': return inRange(hour, 21, 6) ? 1.0 : 0.2
    case 'water': return 0.4
    case 'reposition': return 0.3
    case 'toilet': return 0.3
    default: return 0.2 // comfortable, pain, help
  }
}

// Distance between two hours on a clock (0-12). 23:00 and 01:00 are 2 hours apart.
export function hourDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 24
  return Math.min(d, 24 - d)
}

function hourOf(time: number): number {
  const date = new Date(time)
  return date.getHours() + date.getMinutes() / 60
}

function normalise(values: Record<string, number>): Record<string, number> {
  const total = Object.values(values).reduce((sum, v) => sum + v, 0)
  const out: Record<string, number> = {}
  for (const id of tileIds) out[id] = total > 0 ? values[id] / total : 1 / tileIds.length
  return out
}

// Shows the time rounded down to the half hour, e.g. 12:40 -> "12:30".
function formatHour(hour: number): string {
  const halfHours = Math.floor(hour * 2) % 48
  return `${String(Math.floor(halfHours / 2)).padStart(2, '0')}:${halfHours % 2 ? '30' : '00'}`
}

export function aiStatus(events: UsageEvent[]): AiStatus {
  return events.length >= MIN_EVENTS ? 'ACTIVE' : 'LEARNING'
}

export function predict(events: UsageEvent[], now: Date): Prediction[] {
  const nowMs = now.getTime()
  const nowHour = now.getHours() + now.getMinutes() / 60
  const hourly: Record<string, number> = {}
  const recent: Record<string, number> = {}
  const prior: Record<string, number> = {}
  const recentCount: Record<string, number> = {}
  const nearHourCount: Record<string, number> = {}
  for (const id of tileIds) {
    hourly[id] = 0; recent[id] = 0; recentCount[id] = 0; nearHourCount[id] = 0
    prior[id] = routinePrior(id, nowHour)
  }

  for (const event of events) {
    if (!(event.tileId in hourly)) continue
    const ageDays = Math.max(0, (nowMs - event.time) / DAY_MS)
    const w = Math.pow(0.5, ageDays / HALF_LIFE_DAYS)
    const d = hourDistance(hourOf(event.time), nowHour)
    const k = Math.exp(-(d * d) / (2 * HOUR_SPREAD * HOUR_SPREAD))
    hourly[event.tileId] += w * k
    recent[event.tileId] += w
    if (ageDays <= 3) recentCount[event.tileId] += 1
    if (d <= 1.5) nearHourCount[event.tileId] += 1
  }

  const learning = events.length < MIN_EVENTS
  const nH = normalise(hourly)
  const nR = normalise(recent)
  const nP = normalise(prior)

  const predictions = tileIds.map((tileId) => {
    const score = learning
      ? nP[tileId]
      : WEIGHTS.hourly * nH[tileId] + WEIGHTS.recent * nR[tileId] + WEIGHTS.prior * nP[tileId]
    const reasons: string[] = []
    if (!learning && nearHourCount[tileId] >= 2) reasons.push(`Often chosen around ${formatHour(nowHour)}`)
    if (!learning && recentCount[tileId] >= 2) reasons.push(`Chosen ${recentCount[tileId]} times in the last 3 days`)
    if (tileId === 'food' && isMealTime(nowHour)) reasons.push('Usual meal time')
    if (tileId === 'rest' && inRange(nowHour, 21, 6)) reasons.push('Night time')
    return { tileId, score, reasons: reasons.slice(0, 2) }
  })

  return predictions.sort((a, b) => b.score - a.score || tileIds.indexOf(a.tileId) - tileIds.indexOf(b.tileId))
}

export type TilePosition = { page: 0 | 1; index: number }

export function positionOf(tileId: string): TilePosition {
  for (let page = 0; page < patientTilePages.length; page += 1) {
    const index = patientTilePages[page].findIndex((tile) => tile.id === tileId)
    if (index >= 0) return { page: page as 0 | 1, index }
  }
  return { page: 0, index: 0 }
}

// Minimum LEFT/RIGHT/UP gestures to move the highlight from one tile to another,
// using the real rules: LEFT/RIGHT wrap within 4 tiles, UP switches page and resets to tile 1.
export function gesturesNeeded(from: TilePosition, to: TilePosition): number {
  const ring = (a: number, b: number) => Math.min((b - a + 4) % 4, (a - b + 4) % 4)
  if (from.page === to.page) return ring(from.index, to.index)
  return 1 + ring(0, to.index)
}
