'use client'

import type { PatientMessage } from '@/lib/patient-events'
import { onMessageConfirmed } from '@/lib/patient-events'

export type TabletMessagingStatus = 'NOT_SET_UP' | 'ONLINE' | 'OFFLINE' | 'SENDING' | 'FAILED'
type PairCodeResponse = { code: string; expiresAt: number }
type StatusListener = (status: TabletMessagingStatus) => void

let status: TabletMessagingStatus = 'NOT_SET_UP'
const listeners = new Set<StatusListener>()
let setupComplete = false
let sessionStatusPromise: Promise<void> | null = null
let sendQueue: Promise<void> = Promise.resolve()

function setStatus(next: TabletMessagingStatus): void {
  status = next
  listeners.forEach((listener) => listener(next))
}

export function getTabletMessagingStatus(): TabletMessagingStatus {
  return status
}

export function onTabletMessagingStatus(listener: StatusListener): () => void {
  listeners.add(listener)
  listener(status)
  return () => listeners.delete(listener)
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!response.ok) {
    if (response.status === 401) {
      setupComplete = false
      setStatus('NOT_SET_UP')
    }
    if (response.status === 429) throw new Error('Too many attempts. Try again later.')
    throw new Error(response.status === 401 ? 'Set up this tablet first.' : 'The ward hub could not complete the request.')
  }
  return response.json() as Promise<T>
}

export async function setupTablet(setupCode: string, bed: string): Promise<void> {
  await postJson('/api/tablet/setup', { setupCode, bed })
  setupComplete = true
  setStatus('ONLINE')
}

export async function requestPairCode(): Promise<PairCodeResponse> {
  try {
    const pair = await postJson<PairCodeResponse>('/api/tablet/pair-code', {})
    setupComplete = true
    setStatus('ONLINE')
    return pair
  } catch (error) {
    throw error
  }
}

export async function unpairAll(): Promise<void> {
  await postJson('/api/tablet/unpair-all', {})
  setStatus('ONLINE')
}

async function deliverMessage(message: PatientMessage): Promise<boolean> {
  if (sessionStatusPromise) await sessionStatusPromise
  if (!setupComplete) {
    setStatus('NOT_SET_UP')
    return false
  }
  setStatus('SENDING')
  const backoffMs = [1000, 3000, 8000]
  for (let attempt = 0; attempt <= backoffMs.length; attempt += 1) {
    try {
      await postJson('/api/tablet/message', message)
      setupComplete = true
      setStatus('ONLINE')
      return true
    } catch (error) {
      if (error instanceof Error && error.message === 'Set up this tablet first.') return false
      if (attempt === backoffMs.length) break
      setStatus('OFFLINE')
      await new Promise((resolve) => window.setTimeout(resolve, backoffMs[attempt]))
      setStatus('SENDING')
    }
  }
  setStatus('FAILED')
  return false
}

export function sendMessage(message: PatientMessage): Promise<boolean> {
  const delivery = sendQueue.then(() => deliverMessage(message))
  sendQueue = delivery.then(() => undefined, () => undefined)
  return delivery
}

export function startTabletBridge(): () => void {
  let active = true
  sessionStatusPromise = fetch('/api/tablet/session', { credentials: 'same-origin', cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('Not paired')
      const result = await response.json() as { paired: boolean }
      if (!active) return
      setupComplete = result.paired
      setStatus(result.paired ? 'ONLINE' : 'NOT_SET_UP')
    })
    .catch(() => {
      if (active) setStatus(setupComplete ? 'OFFLINE' : 'NOT_SET_UP')
    })
  const unsubscribe = onMessageConfirmed((message) => { void sendMessage(message) })
  return () => {
    active = false
    unsubscribe()
  }
}
