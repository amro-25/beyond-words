import { NextRequest } from 'next/server'
import { validateIncoming } from '@/lib/nurse-inbox'
import { patientTilePages } from '@/lib/tiles'
import { canSendMessage, getSession, getTabletBed, hasMessageId, rememberMessageId, sendToTabletNurses } from '@/lib/server/store'
import { errorResponse, getSessionCookie, jsonResponse, requireOriginAndJson, RequestError } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const body = await requireOriginAndJson(request)
    const session = getSession(getSessionCookie(request, 'tablet'), 'tablet')
    const bed = session ? getTabletBed(session.tabletId) : undefined
    if (!session || bed === undefined) throw new RequestError(401)
    const tile = patientTilePages.flat().find((item) => item.id === body.tileId)
    const message = validateIncoming({ ...body, bed, urgent: tile?.urgent })
    if (!message) return jsonResponse({ error: 'Request rejected' }, 400)
    if (hasMessageId(session.tabletId, message.id)) return jsonResponse({ delivered: true, duplicate: true })
    if (!canSendMessage(session.tabletId)) return jsonResponse({ error: 'Too many attempts, try again later' }, 429)
    rememberMessageId(session.tabletId, message.id)
    sendToTabletNurses(session.tabletId, message)
    console.info(`message relayed (urgent=${message.urgent})`)
    return jsonResponse({ delivered: true })
  } catch (error) {
    return errorResponse(error)
  }
}
