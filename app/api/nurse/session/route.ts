import { NextRequest } from 'next/server'
import { getSession } from '@/lib/server/store'
import { getSessionCookie, jsonResponse } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const session = getSession(getSessionCookie(request, 'nurse'), 'nurse')
  return jsonResponse({ paired: Boolean(session) })
}
