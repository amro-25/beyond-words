import { NextRequest, NextResponse } from 'next/server'
import { consumePairCode, issueSession, pairingLocked, recordWrongPairingAttempt } from '@/lib/server/store'
import { cookieName, cookieOptions, errorResponse, getClientIp, jsonResponse, requireOriginAndJson } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const body = await requireOriginAndJson(request)
    const ip = getClientIp(request)
    if (pairingLocked(ip)) return jsonResponse({ error: 'Too many attempts, try again later' }, 429)
    const code = typeof body.code === 'string' && /^\d{6}$/.test(body.code) ? body.code : ''
    const tabletId = code ? consumePairCode(code) : null
    if (!tabletId) {
      recordWrongPairingAttempt(ip)
      return jsonResponse({ error: 'Not authorised' }, 401)
    }
    const session = issueSession('nurse', tabletId)
    const response = NextResponse.json({ paired: true }, { headers: { 'Cache-Control': 'no-store' } })
    response.cookies.set(cookieName('nurse'), session.token, cookieOptions(Math.floor(session.maxAge / 1000)))
    console.info('nurse paired')
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
