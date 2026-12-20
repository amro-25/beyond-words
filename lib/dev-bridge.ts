import { onMessageConfirmed } from './patient-events'

const CHANNEL_NAME = 'beyond-words-dev'

// DEV ONLY: This bridge sends confirmed patient messages to another tab on this computer.
export function startDevBridge(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined

  let channel: BroadcastChannel
  try {
    channel = new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return () => undefined
  }

  const unsubscribe = onMessageConfirmed((message) => {
    try {
      channel.postMessage(message)
    } catch {
      // A local test channel can disappear while a message is being sent.
    }
  })

  return () => {
    unsubscribe()
    channel.close()
  }
}
