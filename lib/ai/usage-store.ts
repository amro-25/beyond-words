// Part 4 - AI personalisation: the local learning data.
//
// What we store: only WHICH tile was chosen, WHEN, and how many eye gestures it took.
// What we never store: names, bed labels, language, message text, camera images.
// Everything stays in this browser (localStorage) and is never sent anywhere.

import { patientTilePages } from '@/lib/tiles'

export type UsageEvent = {
  tileId: string
  time: number // when the message was sent (milliseconds since 1970)
  gesturesUsed: number // LEFT/RIGHT/UP gestures from the start position to the chosen tile
  startTileId: string // where the highlight started (the AI's #1 suggestion, or the default)
  predictedTop3: string[] // the AI's top 3 guesses at that moment (used to measure accuracy)
  simulated?: boolean // true only for "demo data"; always labelled in the UI
}

const STORAGE_KEY = 'beyond-words-ai-usage'
const ENABLED_KEY = 'beyond-words-ai-enabled'
const MAX_EVENTS = 1000
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

export const knownTileIds: string[] = patientTilePages.flat().map((tile) => tile.id)

// Treat stored data as untrusted: anything that does not match exactly is dropped.
function isValidEvent(value: unknown, now: number): value is UsageEvent {
  if (!value || typeof value !== 'object') return false
  const e = value as Record<string, unknown>
  const allowed = new Set(['tileId', 'time', 'gesturesUsed', 'startTileId', 'predictedTop3', 'simulated'])
  if (Object.keys(e).some((key) => !allowed.has(key))) return false
  if (typeof e.tileId !== 'string' || !knownTileIds.includes(e.tileId)) return false
  if (typeof e.startTileId !== 'string' || !knownTileIds.includes(e.startTileId)) return false
  if (typeof e.time !== 'number' || !Number.isFinite(e.time) || e.time > now + 60_000 || now - e.time > MAX_AGE_MS) return false
  if (!Number.isInteger(e.gesturesUsed) || (e.gesturesUsed as number) < 0 || (e.gesturesUsed as number) > 50) return false
  if (!Array.isArray(e.predictedTop3) || e.predictedTop3.length > 3) return false
  if (!e.predictedTop3.every((id) => typeof id === 'string' && knownTileIds.includes(id))) return false
  if (e.simulated !== undefined && typeof e.simulated !== 'boolean') return false
  return true
}

export function cleanEvents(raw: unknown, now = Date.now()): UsageEvent[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((event) => isValidEvent(event, now)).slice(-MAX_EVENTS)
}

export function loadEvents(): UsageEvent[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? cleanEvents(JSON.parse(raw)) : []
  } catch {
    return [] // storage blocked or corrupted: no personalisation, never crash
  }
}

function saveEvents(events: UsageEvent[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-MAX_EVENTS)))
  } catch {
    // Storage full or blocked: learning simply pauses.
  }
}

export function addEvent(event: UsageEvent): UsageEvent[] {
  const events = cleanEvents([...loadEvents(), event])
  saveEvents(events)
  return events
}

export function replaceEvents(events: UsageEvent[]): UsageEvent[] {
  const cleaned = cleanEvents(events)
  saveEvents(cleaned)
  return cleaned
}

export function clearEvents(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // nothing to clear
  }
}

export function isLearningEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== 'false'
  } catch {
    return true
  }
}

export function setLearningEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ENABLED_KEY, enabled ? 'true' : 'false')
  } catch {
    // ignore
  }
}
