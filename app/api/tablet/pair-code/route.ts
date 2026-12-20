import { NextRequest, NextResponse } from 'next/server'
import { createPairCode, getSession, getTabletBed } from '@/lib/server/store'
import { errorResponse, getSessionCookie, jsonResponse, requireOriginAndJson, RequestError } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    await requireOriginAndJson(request)
    const session = getSession(getSessionCookie(request, 'tablet'), 'tablet')
    if (!session || getTabletBed(session.tabletId) === undefined) throw new RequestError(401)
    const pair = createPairCode(session.tabletId)
    if (!pair) return jsonResponse({ error: 'Maximum nurse phones reached' }, 429)
    return jsonResponse(pair)
  } catch (error) {
    return errorResponse(error)
  }
}
