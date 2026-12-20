import { randomSetupCode, hashToken, randomToken, safeEqual, randomDigits, rateLimiter } from './security'

export type SessionRole = 'tablet' | 'nurse'
type Session = { role: SessionRole; expiresAt: number; tabletId: string }
type PairCode = { hash: string; tabletId: string; expiresAt: number }
type Stream = { controller: ReadableStreamDefaultController<Uint8Array>; sessionHash: string; close: () => void }
type WardStore = {
  initialized: boolean
  setupCodeHash: string
  setupExpiresAt: number
  setupConsumed: boolean
  sessions: Map<string, Session>
  pairCodes: Map<string, PairCode>
  bedByTablet: Map<string, string>
  duplicateIds: Map<string, string[]>
  messageTimes: Map<string, number[]>
  wrongAttempts: Map<string, number[]>
  lockedIps: Map<string, number>
  globalWrongAttempts: number[]
  globalLockedUntil: number
  streams: Set<Stream>
  activeCodeHashes: Set<string>
}

type GlobalStore = typeof globalThis & { __beyondWordsWardStore?: WardStore }
const globalStore = globalThis as GlobalStore
const store: WardStore = globalStore.__beyondWordsWardStore ??= {
  initialized: false,
  setupCodeHash: '',
  setupExpiresAt: 0,
  setupConsumed: false,
  sessions: new Map(),
  pairCodes: new Map(),
  bedByTablet: new Map(),
  duplicateIds: new Map(),
  messageTimes: new Map(),
  wrongAttempts: new Map(),
  lockedIps: new Map(),
  globalWrongAttempts: [],
  globalLockedUntil: 0,
  streams: new Set(),
  activeCodeHashes: new Set(),
}

const wrongAttemptLimiter = rateLimiter()
const SETUP_LIFETIME_MS = 30 * 60 * 1000
const NURSE_LIFETIME_MS = 12 * 60 * 60 * 1000
const TABLET_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
const PAIR_CODE_LIFETIME_MS = 2 * 60 * 1000
const encoder = new TextEncoder()

function cleanExpired(now = Date.now()): void {
  for (const [key, session] of store.sessions) {
    if (session.expiresAt <= now) {
      store.sessions.delete(key)
      closeStreamsForSession(key)
    }
  }
  for (const [hash, code] of store.pairCodes) {
    if (code.expiresAt <= now) {
      store.pairCodes.delete(hash)
      store.activeCodeHashes.delete(hash)
    }
  }
  for (const [ip, until] of store.lockedIps) if (until <= now) store.lockedIps.delete(ip)
  store.globalWrongAttempts = store.globalWrongAttempts.filter((time) => now - time < 60_000)
}

function initSetupCode(): void {
  if (store.initialized) return
  const code = randomSetupCode()
  store.setupCodeHash = hashToken(code)
  store.setupExpiresAt = Date.now() + SETUP_LIFETIME_MS
  store.setupConsumed = false
  store.initialized = true
  console.info(`Tablet setup code: ${code}, valid 30 min, one use`)
}

initSetupCode()

export function issueSession(role: SessionRole, tabletId = randomToken()): { token: string; hash: string; tabletId: string; maxAge: number } {
  cleanExpired()
  const token = randomToken()
  const hash = hashToken(token)
  const maxAge = role === 'tablet' ? TABLET_LIFETIME_MS : NURSE_LIFETIME_MS
  store.sessions.set(hash, { role, expiresAt: Date.now() + maxAge, tabletId })
  if (role === 'tablet') store.bedByTablet.set(tabletId, '')
  return { token, hash, tabletId, maxAge }
}

export function getSession(token: string | null, role?: SessionRole): { hash: string; role: SessionRole; tabletId: string } | null {
  cleanExpired()
  if (!token) return null
  const suppliedHash = hashToken(token)
  for (const [storedHash, session] of store.sessions) {
    if (!safeEqual(storedHash, suppliedHash)) continue
    if (role && session.role !== role) return null
    return { hash: storedHash, role: session.role, tabletId: session.tabletId }
  }
  return null
}

export function removeSession(hash: string): void {
  store.sessions.delete(hash)
  closeStreamsForSession(hash)
}

export function setTabletBed(tabletId: string, bed: string): void {
  store.bedByTablet.set(tabletId, bed)
}

export function getTabletBed(tabletId: string): string | undefined {
  return store.bedByTablet.get(tabletId)
}

export function createPairCode(tabletId: string): { code: string; expiresAt: number } | null {
  cleanExpired()
  const nurseCount = [...store.sessions.values()].filter((session) => session.role === 'nurse' && session.tabletId === tabletId).length
  if (nurseCount >= 5) return null
  const code = randomDigits(6)
  const hash = hashToken(code)
  store.pairCodes.set(hash, { hash, tabletId, expiresAt: Date.now() + PAIR_CODE_LIFETIME_MS })
  store.activeCodeHashes.add(hash)
  return { code, expiresAt: Date.now() + PAIR_CODE_LIFETIME_MS }
}

export function consumePairCode(code: string): string | null {
  cleanExpired()
  const candidate = hashToken(code)
  for (const [hash, value] of store.pairCodes) {
    if (safeEqual(hash, candidate)) {
      store.pairCodes.delete(hash)
      store.activeCodeHashes.delete(hash)
      const count = [...store.sessions.values()].filter((session) => session.role === 'nurse' && session.tabletId === value.tabletId).length
      return count < 5 ? value.tabletId : null
    }
  }
  return null
}

export function consumeSetupCode(code: string): boolean {
  cleanExpired()
  if (store.setupConsumed || store.setupExpiresAt <= Date.now()) return false
  const valid = safeEqual(store.setupCodeHash, hashToken(code.trim().toUpperCase()))
  if (valid) store.setupConsumed = true
  return valid
}

export function pairingLocked(ip: string): boolean {
  cleanExpired()
  return store.globalLockedUntil > Date.now() || (store.lockedIps.get(ip) ?? 0) > Date.now()
}

export function recordWrongPairingAttempt(ip: string): void {
  const now = Date.now()
  const attempts = (store.wrongAttempts.get(ip) ?? []).filter((time) => now - time < 60_000)
  attempts.push(now)
  store.wrongAttempts.set(ip, attempts)
  store.globalWrongAttempts = store.globalWrongAttempts.filter((time) => now - time < 60_000)
  store.globalWrongAttempts.push(now)
  wrongAttemptLimiter(`ip:${ip}`, 5, 60_000, now)
  if (attempts.length >= 5) store.lockedIps.set(ip, now + 60_000)
  // Global guard (cannot be bypassed by faking IPs): 10 wrong codes per minute
  // from ALL devices locks pairing for 60 s. With a 6-digit code that lives 2 min,
  // an attacker gets ~20 guesses per code = about a 1 in 50,000 chance.
  if (store.globalWrongAttempts.length >= 10) store.globalLockedUntil = now + 60_000
}

export function canSendMessage(tabletId: string): boolean {
  const now = Date.now()
  const times = (store.messageTimes.get(tabletId) ?? []).filter((time) => now - time < 60_000)
  if (times.length >= 10) {
    store.messageTimes.set(tabletId, times)
    return false
  }
  times.push(now)
  store.messageTimes.set(tabletId, times)
  return true
}

export function hasMessageId(tabletId: string, id: string): boolean {
  return (store.duplicateIds.get(tabletId) ?? []).includes(id)
}

export function rememberMessageId(tabletId: string, id: string): void {
  const ids = store.duplicateIds.get(tabletId) ?? []
  ids.push(id)
  if (ids.length > 500) ids.splice(0, ids.length - 500)
  store.duplicateIds.set(tabletId, ids)
}

export function addStream(sessionHash: string, controller: ReadableStreamDefaultController<Uint8Array>, close: () => void): boolean {
  cleanExpired()
  const open = [...store.streams].filter((stream) => stream.sessionHash === sessionHash).length
  if (open >= 5) return false
  store.streams.add({ sessionHash, controller, close })
  return true
}

export function removeStream(controller: ReadableStreamDefaultController<Uint8Array>): void {
  for (const stream of store.streams) {
    if (stream.controller === controller) store.streams.delete(stream)
  }
}

export function closeStreamsForSession(sessionHash: string): void {
  for (const stream of store.streams) {
    if (stream.sessionHash !== sessionHash) continue
    stream.close()
  }
}

export function closeNursesForTablet(tabletId: string): void {
  for (const [hash, session] of store.sessions) {
    if (session.role === 'nurse' && session.tabletId === tabletId) removeSession(hash)
  }
  for (const [hash, pairCode] of store.pairCodes) {
    if (pairCode.tabletId === tabletId) {
      store.pairCodes.delete(hash)
      store.activeCodeHashes.delete(hash)
    }
  }
}

export function sendToTabletNurses(tabletId: string, message: unknown): void {
  const line = `data: ${JSON.stringify(message)}\n\n`
  const bytes = encoder.encode(line)
  for (const stream of [...store.streams]) {
    const session = store.sessions.get(stream.sessionHash)
    if (!session || session.role !== 'nurse' || session.tabletId !== tabletId) continue
    try {
      stream.controller.enqueue(bytes)
    } catch {
      removeStream(stream.controller)
    }
  }
}

export function hasTabletSession(tabletId: string): boolean {
  return [...store.sessions.values()].some((session) => session.role === 'tablet' && session.tabletId === tabletId)
}
