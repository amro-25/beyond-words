import { NextRequest } from 'next/server'
import { closeNursesForTablet, getSession } from '@/lib/server/store'
import { errorResponse, getSessionCookie, jsonResponse, requireOriginAndJson, RequestError } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    await requireOriginAndJson(request)
    const session = getSession(getSessionCookie(request, 'tablet'), 'tablet')
    if (!session) throw new RequestError(401)
    closeNursesForTablet(session.tabletId)
    return jsonResponse({ unpaired: true })
  } catch (error) {
    return errorResponse(error)
  }
}
