import { NextRequest, NextResponse } from 'next/server'
import { getSession, removeSession } from '@/lib/server/store'
import { cookieName, cookieOptions, errorResponse, getSessionCookie, jsonResponse, requireOriginAndJson, RequestError } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    await requireOriginAndJson(request)
    const session = getSession(getSessionCookie(request, 'nurse'), 'nurse')
    if (!session) throw new RequestError(401)
    removeSession(session.hash)
    const response = NextResponse.json({ loggedOut: true }, { headers: { 'Cache-Control': 'no-store' } })
    response.cookies.set(cookieName('nurse'), '', cookieOptions(0))
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
