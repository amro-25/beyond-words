import type { PatientMessage } from './patient-events'
import { validateIncoming, type ConnectionState, type NurseInbox } from './nurse-inbox'

const CHANNEL_NAME = 'beyond-words-dev'

// DEV ONLY: BroadcastChannel works between tabs on this computer, not over Wi-Fi.
export class DevNurseInbox implements NurseInbox {
  private channel: BroadcastChannel | null = null
  private readonly messageCallbacks = new Set<(message: PatientMessage) => void>()
  private readonly connectionCallbacks = new Set<(state: ConnectionState) => void>()
  private state: ConnectionState = 'NOT_PAIRED'

  async pair(code: string): Promise<boolean> {
    if (code !== '000000') return false
    if (typeof BroadcastChannel === 'undefined') {
      this.setConnection('DISCONNECTED')
      throw new Error('This browser does not support local test messaging.')
    }

    this.setConnection('CONNECTING')
    try {
      this.channel?.close()
      this.channel = new BroadcastChannel(CHANNEL_NAME)
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        const message = validateIncoming(event.data)
        if (!message) return
        this.messageCallbacks.forEach((callback) => callback(message))
      }
      this.setConnection('CONNECTED')
      return true
    } catch {
      this.setConnection('DISCONNECTED')
      throw new Error('Could not connect to the local test channel. Try again.')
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
    this.channel?.close()
    this.channel = null
    this.setConnection('DISCONNECTED')
  }

  private setConnection(state: ConnectionState): void {
    this.state = state
    this.connectionCallbacks.forEach((callback) => callback(state))
  }
}
