import type { PatientMessage } from './patient-events'
import { patientTilePages, type PatientLanguage } from './tiles'

export type ConnectionState = 'NOT_PAIRED' | 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED'

export interface NurseInbox {
  pair(code: string): Promise<boolean>
  resume?(): Promise<boolean>
  onMessage(cb: (msg: PatientMessage) => void): () => void
  onConnectionChange(cb: (state: ConnectionState) => void): () => void
  disconnect(): void
}

const validTiles = new Map(patientTilePages.flat().map((tile) => [tile.id, tile]))
const expectedKeys = ['bed', 'id', 'language', 'text', 'tileId', 'time', 'urgent']
const languages = new Set<PatientLanguage>(['en', 'ms', 'zh', 'ta'])
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Validate every field before the nurse screen uses an incoming message.
export function validateIncoming(raw: unknown): PatientMessage | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  const keys = Reflect.ownKeys(value)
  if (keys.some((key) => typeof key !== 'string')) return null
  keys.sort()
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) return null

  const tile = typeof value.tileId === 'string' ? validTiles.get(value.tileId) : undefined
  if (!tile) return null
  if (typeof value.id !== 'string' || !uuidPattern.test(value.id)) return null
  if (typeof value.urgent !== 'boolean' || value.urgent !== tile.urgent) return null
  if (typeof value.bed !== 'string' || !/^[A-Za-z0-9 ]{0,10}$/.test(value.bed)) return null
  if (typeof value.language !== 'string' || !languages.has(value.language as PatientLanguage)) return null
  if (typeof value.time !== 'number' || !Number.isFinite(value.time) || Math.abs(Date.now() - value.time) > 10 * 60 * 1000) return null
  if (typeof value.text !== 'string' || value.text.length > 200) return null

  return {
    id: value.id as string,
    tileId: value.tileId as string,
    urgent: tile.urgent,
    bed: value.bed as string,
    language: value.language as PatientLanguage,
    text: value.text as string,
    time: value.time as number,
  }
}
