import type { PatientLanguage } from './tiles'

export type PatientMessage = {
  id: string
  tileId: string
  urgent: boolean
  bed: string
  language: PatientLanguage
  text: string
  time: number
}

const listeners = new Set<(msg: PatientMessage) => void>()

export function onMessageConfirmed(cb: (msg: PatientMessage) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function emitMessageConfirmed(msg: PatientMessage): void {
  listeners.forEach((listener) => listener(msg))
}
