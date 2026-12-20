import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'

// Tablet and nurse use DIFFERENT cookie names, so testing both screens in one
// browser (two tabs on one laptop) can't make one log the other out.
export const TABLET_COOKIE = 'bw_tablet_session'
export const NURSE_COOKIE = 'bw_nurse_session'
export function cookieName(role: 'tablet' | 'nurse'): string {
  return role === 'tablet' ? TABLET_COOKIE : NURSE_COOKIE
}
export const MAX_BODY_BYTES = 2 * 1024

export class RequestError extends Error {
  constructor(public readonly status: number, message = 'Request rejected') {
    super(message)
  }
}

export function randomToken(): string {
  return randomBytes(32).toString('base64url')
}

export function randomDigits(length: number): string {
  const max = 10 ** length
  return randomInt(0, max).toString().padStart(length, '0')
}

export function randomSetupCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const part = () => Array.from({ length: 4 }, () => alphabet[randomInt(0, alphabet.length)]).join('')
  return `${part()}-${part()}`
}

export function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function safeEqual(first: string, second: string): boolean {
  const a = Buffer.from(first)
  const b = Buffer.from(second)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function getClientIp(request: Request): string {
  // NOTE: X-Forwarded-For can be faked by any device on the Wi-Fi, so this is
  // best-effort only. The GLOBAL limit in store.ts is the real brute-force guard.
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown'
}

// CSRF guard: the browser's Origin header must match the address the device
// actually used to reach the hub (the Host header, e.g. 192.168.1.20:3000).
// We compare against Host, not request.url, because when the hub listens on
// 0.0.0.0 Next.js builds request.url from the bind address, which never
// matches the LAN address the tablet and phone use.
export function checkOrigin(request: Request): void {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host) throw new RequestError(403, 'Request rejected')
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    throw new RequestError(403, 'Request rejected')
  }
  const okProtocol = parsed.protocol === 'https:' || parsed.protocol === 'http:'
  if (!okProtocol || parsed.host.toLowerCase() !== host.toLowerCase()) {
    throw new RequestError(403, 'Request rejected')
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Request rejected')
  }
  const contentLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) throw new RequestError(413, 'Request rejected')
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.byteLength > MAX_BODY_BYTES) throw new RequestError(413, 'Request rejected')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new RequestError(400, 'Request rejected')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new RequestError(400, 'Request rejected')
  return value as Record<string, unknown>
}

export function rateLimiter() {
  const buckets = new Map<string, number[]>()
  return (key: string, limit: number, windowMs: number, now = Date.now()): boolean => {
    const active = (buckets.get(key) ?? []).filter((time) => now - time < windowMs)
    if (active.length >= limit) {
      buckets.set(key, active)
      return false
    }
    active.push(now)
    buckets.set(key, active)
    if (buckets.size > 2000) {
      for (const [bucketKey, times] of buckets) {
        if (!times.some((time) => now - time < windowMs)) buckets.delete(bucketKey)
      }
    }
    return true
  }
}

export function jsonResponse(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...Object.fromEntries(new Headers(headers).entries()) },
  })
}

export function errorResponse(error: unknown): Response {
  if (error instanceof RequestError) {
    const message = error.status === 401 ? 'Not authorised' : error.status === 429 ? 'Too many attempts, try again later' : 'Request rejected'
    return jsonResponse({ error: message }, error.status)
  }
  return jsonResponse({ error: 'Request rejected' }, 400)
}

export function requireOriginAndJson(request: Request): Promise<Record<string, unknown>> {
  checkOrigin(request)
  return readJsonBody(request)
}

export function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: true, sameSite: 'strict' as const, path: '/api', maxAge }
}

export function getSessionCookie(request: NextRequest, role: 'tablet' | 'nurse'): string | null {
  return request.cookies.get(cookieName(role))?.value ?? null
}
