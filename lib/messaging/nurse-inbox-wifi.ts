'use client'

import type { PatientMessage } from '@/lib/patient-events'
import { validateIncoming, type ConnectionState, type NurseInbox } from '@/lib/nurse-inbox'

export class WifiNurseInbox implements NurseInbox {
  private source: EventSource | null = null
  private readonly messageCallbacks = new Set<(message: PatientMessage) => void>()
  private readonly connectionCallbacks = new Set<(state: ConnectionState) => void>()
  private state: ConnectionState = 'NOT_PAIRED'

  async pair(code: string): Promise<boolean> {
    const response = await fetch('/api/nurse/pair', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
    })
    if (!response.ok) {
      if (response.status === 429) throw new Error('Too many attempts, try again later.')
      if (response.status === 401) return false
      throw new Error('Unable to connect. Please try again.')
    }
    this.openStream()
    return true
  }

  async resume(): Promise<boolean> {
    try {
      const response = await fetch('/api/nurse/session', { credentials: 'same-origin', cache: 'no-store' })
      const result = await response.json() as { paired: boolean }
      if (!response.ok || !result.paired) {
        this.setConnection('NOT_PAIRED')
        return false
      }
      this.openStream()
      return true
    } catch {
      this.setConnection('DISCONNECTED')
      return false
    }
  }

  private openStream(): void {
    this.source?.close()
    this.setConnection('CONNECTING')
    const source = new EventSource('/api/nurse/stream', { withCredentials: true })
    this.source = source
    source.onopen = () => this.setConnection('CONNECTED')
    source.onerror = () => this.setConnection('DISCONNECTED')
    source.onmessage = (event) => {
      let raw: unknown
      try {
        raw = JSON.parse(event.data)
      } catch {
        return
      }
      const message = validateIncoming(raw)
      if (!message) return
      this.messageCallbacks.forEach((callback) => callback(message))
    }
  }

  onMessage(callback: (message: PatientMessage) => void): () => void {
    this.messageCallbacks.add(callback)
    return () => this.messageCallbacks.delete(callback)
  }

  onConnectionChange(callback: (state: ConnectionState) => void): () => void {
    this.connectionCallbacks.add(callback)
    callback(this.state)
    return () => this.connectionCallbacks.delete(callback)
  }

  disconnect(): void {
    this.source?.close()
    this.source = null
    this.setConnection('DISCONNECTED')
  }

  private setConnection(state: ConnectionState): void {
    this.state = state
    this.connectionCallbacks.forEach((callback) => callback(state))
  }
}
