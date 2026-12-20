import { NextRequest } from 'next/server'
import { getSession } from '@/lib/server/store'
import { getSessionCookie, jsonResponse } from '@/lib/server/security'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  return jsonResponse({ paired: Boolean(getSession(getSessionCookie(request, 'tablet'), 'tablet')) })
}
