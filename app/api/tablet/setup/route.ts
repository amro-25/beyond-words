import { NextRequest, NextResponse } from 'next/server'
import { consumeSetupCode, issueSession, setTabletBed, pairingLocked, recordWrongPairingAttempt } from '@/lib/server/store'
import { cookieName, cookieOptions, errorResponse, getClientIp, jsonResponse, requireOriginAndJson } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const body = await requireOriginAndJson(request)
    const ip = getClientIp(request)
    if (pairingLocked(ip)) return jsonResponse({ error: 'Too many attempts, try again later' }, 429)
    const setupCode = typeof body.setupCode === 'string' ? body.setupCode : ''
    const bed = typeof body.bed === 'string' ? body.bed.trim() : ''
    if (!/^[A-Za-z0-9 ]{1,10}$/.test(bed)) return jsonResponse({ error: 'Request rejected' }, 400)
    if (!consumeSetupCode(setupCode)) {
      recordWrongPairingAttempt(ip)
      return jsonResponse({ error: 'Not authorised' }, 401)
    }
    const session = issueSession('tablet')
    setTabletBed(session.tabletId, bed)
    const response = NextResponse.json({ paired: true }, { headers: { 'Cache-Control': 'no-store' } })
    response.cookies.set(cookieName('tablet'), session.token, cookieOptions(Math.floor(session.maxAge / 1000)))
    console.info('tablet paired')
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
