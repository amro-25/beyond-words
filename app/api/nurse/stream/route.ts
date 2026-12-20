import { NextRequest } from 'next/server'
import { addStream, getSession, removeStream } from '@/lib/server/store'
import { errorResponse, getSessionCookie, jsonResponse, RequestError } from '@/lib/server/security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const session = getSession(getSessionCookie(request, 'nurse'), 'nurse')
    if (!session) throw new RequestError(401)
    let heartbeat: ReturnType<typeof setInterval> | null = null
    let closed = false
    let close = () => undefined
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        close = () => {
          if (closed) return
          closed = true
          if (heartbeat) clearInterval(heartbeat)
          removeStream(controller)
          try {
            controller.close()
          } catch {
            // The browser may already have closed this stream.
          }
        }
        if (!addStream(session.hash, controller, close)) {
          closed = true
          controller.error(new Error('Stream limit reached'))
          return
        }
        controller.enqueue(new TextEncoder().encode(': connected\n\n'))
        heartbeat = setInterval(() => {
          try {
            controller.enqueue(new TextEncoder().encode(': heartbeat\n\n'))
          } catch {
            close()
          }
        }, 15_000)
      },
      cancel() {
        close()
      },
    })
    request.signal.addEventListener('abort', close, { once: true })
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (error) {
    return error instanceof RequestError ? jsonResponse({ error: 'Not authorised' }, 401) : errorResponse(error)
  }
}
