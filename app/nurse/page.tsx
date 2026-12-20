'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectionBadge } from '@/components/nurse/ConnectionBadge'
import { NewRequestAlert } from '@/components/nurse/NewRequestAlert'
import { PairingScreen } from '@/components/nurse/PairingScreen'
import { RequestCard } from '@/components/nurse/RequestCard'
import { playAlertSound } from '@/lib/alert-sound'
import { DevNurseInbox } from '@/lib/nurse-inbox-dev'
import { WifiNurseInbox } from '@/lib/messaging/nurse-inbox-wifi'
import type { ConnectionState, NurseInbox } from '@/lib/nurse-inbox'
import type { PatientMessage } from '@/lib/patient-events'
import { patientTilePages } from '@/lib/tiles'

type ActiveRequest = PatientMessage & { receivedAt: number }
type RecentRequest = ActiveRequest & { acknowledgedAt: number }
type NurseLanguage = 'en' | 'ms'
const LANGUAGE_KEY = 'beyond-words-nurse-language'
const tilesById = new Map(patientTilePages.flat().map((tile) => [tile.id, tile]))

function readLanguage(): NurseLanguage {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY) === 'ms' ? 'ms' : 'en'
  } catch {
    return 'en'
  }
}

export default function NursePage() {
  const [inbox, setInbox] = useState<NurseInbox | null>(null)
  const [devMode, setDevMode] = useState(false)
  const [paired, setPaired] = useState(false)
  const [code, setCode] = useState('')
  const [pairError, setPairError] = useState('')
  const [wrongAttempts, setWrongAttempts] = useState(0)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [lockedSeconds, setLockedSeconds] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('NOT_PAIRED')
  const [nurseLanguage, setNurseLanguage] = useState<NurseLanguage>('en')
  const [active, setActive] = useState<ActiveRequest[]>([])
  const [recent, setRecent] = useState<RecentRequest[]>([])
  const [recentOpen, setRecentOpen] = useState(false)
  const [alertsEnabled, setAlertsEnabled] = useState(false)
  const [newAlert, setNewAlert] = useState<ActiveRequest | null>(null)
  const [tooManyMessages, setTooManyMessages] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const seenIds = useRef(new Set<string>())
  const activeIds = useRef(new Set<string>())
  const activeRequests = useRef<ActiveRequest[]>([])
  const alertsEnabledRef = useRef(false)
  alertsEnabledRef.current = alertsEnabled
  const arrivalTimes = useRef<number[]>([])
  const requestRefs = useRef(new Map<string, HTMLElement>())

  useEffect(() => {
    const dev = new URLSearchParams(window.location.search).get('dev') === '1'
    setDevMode(dev)
    setInbox(dev ? new DevNurseInbox() : new WifiNurseInbox())
    setNurseLanguage(readLanguage())
  }, [])

  useEffect(() => {
    if (!inbox) return
    const unsubscribeConnection = inbox.onConnectionChange(setConnection)
    if (inbox.resume) void inbox.resume().then((restored) => { if (restored) setPaired(true) })
    const unsubscribeMessages = inbox.onMessage((message) => {
      if (seenIds.current.has(message.id)) return
      seenIds.current.add(message.id)
      // Keep the duplicate-check list small so a flood of messages can't fill memory.
      if (seenIds.current.size > 500) {
        const oldest = seenIds.current.values().next().value
        if (oldest) seenIds.current.delete(oldest)
      }
      const now = Date.now()
      arrivalTimes.current = arrivalTimes.current.filter((time) => now - time < 10_000)
      arrivalTimes.current.push(now)
      if (arrivalTimes.current.length > 10) {
        setTooManyMessages(true)
        return
      }

      if (activeIds.current.size >= 50) {
        setTooManyMessages(true)
        return
      }
      activeIds.current.add(message.id)
      const accepted: ActiveRequest = { ...message, receivedAt: now }
      activeRequests.current = [accepted, ...activeRequests.current]
      setActive(activeRequests.current)
      setNewAlert(accepted)
      if (alertsEnabledRef.current) void playAlertSound(message.urgent)
      try {
        if ('vibrate' in navigator) navigator.vibrate(message.urgent ? [300, 100, 300, 100, 500, 100, 300] : [200, 100, 200])
      } catch {
        // Vibration is optional on browsers and devices.
      }
    })
    const tick = window.setInterval(() => setClock(Date.now()), 1000)
    return () => {
      unsubscribeMessages()
      unsubscribeConnection()
      window.clearInterval(tick)
      inbox.disconnect()
    }
  }, [inbox])

  useEffect(() => {
    if (!newAlert) return
    const timeout = window.setTimeout(() => setNewAlert(null), 6000)
    return () => window.clearTimeout(timeout)
  }, [newAlert])

  useEffect(() => {
    if (!tooManyMessages) return
    const timeout = window.setTimeout(() => setTooManyMessages(false), 6000)
    return () => window.clearTimeout(timeout)
  }, [tooManyMessages])

  useEffect(() => {
    if (!lockedUntil) return
    const update = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000))
      setLockedSeconds(remaining)
      if (remaining === 0) {
        setLockedUntil(0)
        setWrongAttempts(0)
      }
    }
    update()
    const timer = window.setInterval(update, 250)
    return () => window.clearInterval(timer)
  }, [lockedUntil])

  const connect = async () => {
    if (!inbox || lockedSeconds > 0) return
    setPairError('')
    try {
      const accepted = await inbox.pair(code)
      if (accepted) {
        setPaired(true)
        setPairError('')
        return
      }
      const attempts = wrongAttempts + 1
      setWrongAttempts(attempts)
      setCode('')
      setPairError(attempts >= 5 ? 'Too many incorrect codes. Try again in 60 seconds.' : 'That code is not correct. Please try again.')
      if (attempts >= 5) setLockedUntil(Date.now() + 60_000)
    } catch (error) {
      setPairError(error instanceof Error ? error.message : 'Unable to connect. Please try again.')
    }
  }

  const changeLanguage = (language: NurseLanguage) => {
    setNurseLanguage(language)
    try {
      window.localStorage.setItem(LANGUAGE_KEY, language)
    } catch {
      // The language still works for this session when storage is blocked.
    }
  }

  const acknowledge = useCallback((id: string) => {
    const request = activeRequests.current.find((item) => item.id === id)
    if (!request) return
    activeIds.current.delete(id)
    activeRequests.current = activeRequests.current.filter((item) => item.id !== id)
    setActive(activeRequests.current)
    setRecent((items) => [{ ...request, acknowledgedAt: Date.now() }, ...items].slice(0, 20))
    setNewAlert((current) => current?.id === id ? null : current)
  }, [])

  const enableAlerts = async () => {
    try {
      await playAlertSound(false)
      setAlertsEnabled(true)
    } catch {
      setAlertsEnabled(true)
    }
  }

  const orderedRequests = [...active].sort((first, second) => Number(second.urgent) - Number(first.urgent) || first.time - second.time)
  const alertTile = newAlert ? tilesById.get(newAlert.tileId) : undefined

  const openAlertRequest = () => {
    if (!newAlert) return
    requestRefs.current.get(newAlert.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setNewAlert(null)
  }

  if (!inbox || !paired) {
    return <PairingScreen code={code} error={pairError} lockedSeconds={lockedSeconds} devMode={devMode} onCodeChange={setCode} onConnect={() => void connect()} />
  }

  return (
    <main className="min-h-dvh overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      {newAlert && alertTile && <NewRequestAlert
        bed={newAlert.bed}
        tile={alertTile}
        nurseLanguage={nurseLanguage}
        patientLanguage={newAlert.language}
        onOpen={openAlertRequest}
        onDismiss={() => setNewAlert(null)}
      />}

      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--background)] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3"><ConnectionBadge state={connection} />{devMode && <span className="rounded border border-[var(--signal)] px-2 py-1 font-mono text-xs font-bold text-[var(--signal)]">DEV</span>}</div>
        <div className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--line)] p-1" aria-label="Nurse display language">
          {(['en', 'ms'] as const).map((language) => (
            <button
              key={language}
              type="button"
              aria-pressed={nurseLanguage === language}
              onClick={() => changeLanguage(language)}
              className={`min-h-11 min-w-12 rounded px-3 text-sm font-bold ${nurseLanguage === language ? 'bg-[var(--signal)] text-[var(--background)]' : 'text-[var(--muted)]'}`}
            >{language === 'en' ? 'EN' : 'BM'}</button>
          ))}
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-10 pt-5 sm:px-6">
        {!alertsEnabled && <div className="flex flex-col gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4">
          <div>
            <h1 className="text-lg font-bold">Enable request alerts</h1>
            <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">Tap once to allow this browser to play alert sounds. Vibration depends on your device.</p>
          </div>
          <button type="button" onClick={() => void enableAlerts()} className="min-h-14 rounded-md bg-[var(--signal)] px-4 text-base font-bold text-[var(--background)]">Tap to enable alerts</button>
        </div>}

        {tooManyMessages && <p className="rounded-md border border-[#e1534b] bg-[#e1534b]/15 p-3 text-sm font-semibold text-[#e1534b]" role="alert">Too many messages, check the tablet</p>}

        <section aria-labelledby="active-requests-heading" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h1 id="active-requests-heading" className="text-2xl font-bold">Active requests</h1>
            <span className="font-mono text-sm text-[var(--muted)]">{active.length}</span>
          </div>
          {orderedRequests.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--line)] px-4 py-8 text-center text-sm leading-relaxed text-[var(--muted)]">No active requests. New requests from the patient tablet will appear here.</p>
          ) : orderedRequests.map((request) => {
            const tile = tilesById.get(request.tileId)
            if (!tile) return null
            return <div key={request.id} ref={(element) => {
              if (element) requestRefs.current.set(request.id, element)
              else requestRefs.current.delete(request.id)
            }}>
              <RequestCard
                id={request.id}
                bed={request.bed}
                tile={tile}
                patientLanguage={request.language}
                nurseLanguage={nurseLanguage}
                time={request.time}
                waiting={clock - request.receivedAt >= 2 * 60_000}
                onAcknowledge={acknowledge}
              />
            </div>
          })}
        </section>

        <section className="overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)]">
          <button type="button" onClick={() => setRecentOpen((open) => !open)} aria-expanded={recentOpen} className="flex min-h-14 w-full items-center justify-between gap-4 px-4 text-left">
            <span className="text-lg font-bold">Recent</span>
            <span className="text-sm text-[var(--muted)]">{recent.length} {recentOpen ? '−' : '+'}</span>
          </button>
          {recentOpen && <div className="border-t border-[var(--line)] px-4">
            {recent.length === 0 ? <p className="py-4 text-sm text-[var(--muted)]">No acknowledged requests yet.</p> : recent.map((request) => {
              const tile = tilesById.get(request.tileId)
              if (!tile) return null
              return <div key={request.id} className="flex items-start justify-between gap-3 border-b border-[var(--line)] py-3 last:border-0">
                <div>
                  <p className="font-semibold">{request.bed ? (/^bed\s*/i.test(request.bed) ? request.bed.replace(/^bed\s*/i, 'Bed ') : `Bed ${request.bed}`) : 'Unlabelled bed'} · {tile.sentence[nurseLanguage]}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">Patient language: {request.language.toUpperCase()}</p>
                </div>
                <time className="shrink-0 text-xs text-[var(--muted)]">{new Date(request.acknowledgedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
              </div>
            })}
          </div>}
        </section>

        {devMode && <p className="text-center font-mono text-xs text-[var(--muted)]">DEV ONLY · Local two-tab test · Requests clear when this page reloads</p>}
      </section>
    </main>
  )
}
