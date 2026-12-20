'use client'

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { EyeEngine } from '@/lib/eye-engine'
import { TileGrid } from '@/components/patient/TileGrid'
import { ConfirmOverlay } from '@/components/patient/ConfirmOverlay'
import { SentOverlay } from '@/components/patient/SentOverlay'
import { initialPatientState, patientReducer, type PatientState } from '@/lib/patient-state'
import { patientTilePages } from '@/lib/tiles'
import { primeVoices, speakMessage, stopSpeech } from '@/lib/speech'
import { RequestCard } from '@/components/nurse/RequestCard'
import { playAlertSound } from '@/lib/alert-sound'
import type { PatientTile } from '@/lib/tiles'
import { useAi } from '@/lib/ai/use-ai'
import { positionOf } from '@/lib/ai/predictor'
import { AiInsights } from '@/components/patient/AiInsights'
import type { EngineScores, EngineSettings, EngineStatus, GestureEvent, GestureType } from '@/lib/types'

const SETTINGS_KEY = 'beyond-words-eye-settings'
const DEFAULTS: EngineSettings = {
  leftMargin: 0.35,
  rightMargin: 0.35,
  upMargin: 0.3,
  blinkMargin: 0.45,
  holdMs: 400,
  neutralMs: 300,
}
const EMPTY_SCORES: EngineScores = { left: 0, right: 0, up: 0, blink: 0, fps: 0 }
const HELP: Record<EngineStatus, string> = {
  IDLE: 'Camera is off. Start it when the patient is positioned and ready.',
  LOADING: 'Loading the on-device vision model. Your camera frames stay on this tablet.',
  CALIBRATING: 'Look straight at the screen with eyes open until calibration finishes.',
  READY: 'Face detected. The engine is watching for intentional eye gestures.',
  NO_FACE: 'Face not found — move the tablet so the face is centred and well lit.',
  ERROR: 'The camera or local vision model could not start. Check permissions and local model files.',
}
const GESTURES: { key: keyof Pick<EngineScores, 'left' | 'right' | 'up' | 'blink'>; label: string; type: GestureType; margin: keyof EngineSettings }[] = [
  { key: 'left', label: 'Look left', type: 'LEFT', margin: 'leftMargin' },
  { key: 'right', label: 'Look right', type: 'RIGHT', margin: 'rightMargin' },
  { key: 'up', label: 'Look up', type: 'UP', margin: 'upMargin' },
  { key: 'blink', label: 'Deliberate blink', type: 'BLINK', margin: 'blinkMargin' },
]

export default function EngineTestPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const engineRef = useRef<EyeEngine | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [status, setStatus] = useState<EngineStatus>('IDLE')
  const [cameraOn, setCameraOn] = useState(false)
  const [scores, setScores] = useState(EMPTY_SCORES)
  const [settings, setSettings] = useState(DEFAULTS)
  const [thresholds, setThresholds] = useState({ left: 0.35, right: 0.35, up: 0.3, blink: 0.45 })
  const [lastGesture, setLastGesture] = useState<GestureEvent | null>(null)
  const [log, setLog] = useState<GestureEvent[]>([])
  const [devMode, setDevMode] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [calibrationProgress, setCalibrationProgress] = useState(0)

  // ---- Patient board (Part 2) on the same page, driven by the same engine ----
  const [board, dispatchBoard] = useReducer(patientReducer, initialPatientState)
  const boardRef = useRef<PatientState>(initialPatientState)
  const boardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ---- Part 4: AI personalisation ----
  const ai = useAi()
  const aiRef = useRef(ai)
  aiRef.current = ai
  const gestureCountRef = useRef(0)
  const startRef = useRef<{ startTileId: string; top3: string[] }>({ startTileId: 'water', top3: [] })

  // Put the highlight on the AI's #1 suggestion and reset the gesture counter.
  const placeHighlight = useCallback(() => {
    const { position, startTileId, top3 } = aiRef.current.startPosition()
    startRef.current = { startTileId, top3 }
    gestureCountRef.current = 0
    const action = { type: 'SET_HIGHLIGHT' as const, page: position.page, index: position.index }
    boardRef.current = patientReducer(boardRef.current, action)
    dispatchBoard(action)
  }, [])

  // Re-place the highlight when the learning data changes (e.g. demo data loaded).
  useEffect(() => {
    if (boardRef.current.phase === 'BROWSING') placeHighlight()
  }, [ai.events, ai.enabled, placeHighlight])

  // ---- Nurse screen (Part 3a) on the same page: shows what the nurse's phone would get ----
  type NurseRequest = { id: string; tile: PatientTile; time: number }
  const [nurseRequests, setNurseRequests] = useState<NurseRequest[]>([])
  const [nurseRecent, setNurseRecent] = useState<(NurseRequest & { okAt: number })[]>([])
  const [, setClock] = useState(0)
  useEffect(() => {
    // Re-render every 15 s so "2 min ago" and "Waiting 2+ min" stay correct.
    const timer = setInterval(() => setClock((value) => value + 1), 15000)
    return () => clearInterval(timer)
  }, [])
  const acknowledgeNurse = useCallback((id: string) => {
    setNurseRequests((items) => {
      const found = items.find((item) => item.id === id)
      if (found) setNurseRecent((recent) => [{ ...found, okAt: Date.now() }, ...recent].slice(0, 20))
      return items.filter((item) => item.id !== id)
    })
  }, [])

  const boardGesture = useCallback((type: GestureType) => {
    const before = boardRef.current
    const chosen = patientTilePages[before.page][before.selectedIndex]
    const next = patientReducer(before, { type: 'GESTURE', gesture: type, time: Date.now() })
    if (before.phase === 'BROWSING' && type !== 'BLINK') gestureCountRef.current += 1
    boardRef.current = next
    dispatchBoard({ type: 'GESTURE', gesture: type, time: Date.now() })
    if (boardTimerRef.current) clearTimeout(boardTimerRef.current)
    const finish = (action: { type: 'CONFIRM_TIMEOUT' } | { type: 'SENT_FINISHED' }) => {
      boardRef.current = patientReducer(boardRef.current, action)
      dispatchBoard(action)
      if (action.type === 'SENT_FINISHED') placeHighlight()
    }
    if (next.phase === 'CONFIRMING') boardTimerRef.current = setTimeout(() => finish({ type: 'CONFIRM_TIMEOUT' }), 8000)
    if (before.phase !== 'SENT' && next.phase === 'SENT') {
      speakMessage(chosen.sentence.en, 'en', chosen.urgent)
      // Part 4: learn from this confirmed choice (only tile, time and gesture count).
      aiRef.current.record({ tileId: chosen.id, time: Date.now(), gesturesUsed: Math.min(50, gestureCountRef.current), startTileId: startRef.current.startTileId, predictedTop3: startRef.current.top3 })
      // Deliver to the nurse panel (urgent first, then oldest first), with an alert sound.
      setNurseRequests((items) => [...items, { id: crypto.randomUUID(), tile: chosen, time: Date.now() }]
        .sort((a, b) => Number(b.tile.urgent) - Number(a.tile.urgent) || a.time - b.time)
        .slice(0, 50))
      void playAlertSound(chosen.urgent)
      boardTimerRef.current = setTimeout(() => finish({ type: 'SENT_FINISHED' }), 4000)
    }
  }, [placeHighlight])

  useEffect(() => {
    primeVoices()
    return () => {
      stopSpeech()
      if (boardTimerRef.current) clearTimeout(boardTimerRef.current)
    }
  }, [])

  const engine = useCallback(() => {
    if (!engineRef.current) engineRef.current = new EyeEngine()
    return engineRef.current
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<EngineSettings>
        engine().setSettings({ ...DEFAULTS, ...parsed })
        const restored = engine().getSettings()
        setSettings(restored)
      }
    } catch {
      // Private browsing or malformed settings should not prevent use.
    }
    const current = engine()
    const unsubs = [
      current.on('status', setStatus),
      current.on('scores', setScores),
      current.on('gesture', (gesture) => {
        setLastGesture(gesture)
        setLog((items) => [gesture, ...items].slice(0, 20))
        boardGesture(gesture.type)
      }),
    ]
    const releaseCameraOnHide = () => {
      if (document.visibilityState === 'hidden') stopCamera()
    }
    document.addEventListener('visibilitychange', releaseCameraOnHide)
    return () => {
      document.removeEventListener('visibilitychange', releaseCameraOnHide)
      unsubs.forEach((unsubscribe) => unsubscribe())
      current.stop()
      releaseTracks()
    }
    // The engine instance is stable for the lifetime of this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine])

  const releaseTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }

  const stopCamera = () => {
    engineRef.current?.stop()
    releaseTracks()
    setErrorMessage('')
    setCalibrationProgress(0)
  }

  const startCamera = async () => {
    setErrorMessage('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser cannot access a camera. Use Chrome on HTTPS or localhost.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      })
      streamRef.current = stream
      if (!videoRef.current) throw new Error('Camera preview is not available.')
      videoRef.current.srcObject = stream
      await videoRef.current.play()
      setCameraOn(true)
      await engine().start(videoRef.current)
      const next = engine().getThresholds()
      setThresholds(next)
    } catch (error) {
      engineRef.current?.stop()
      releaseTracks()
      setStatus('ERROR')
      setErrorMessage(error instanceof Error ? error.message : 'Camera could not start.')
    }
  }

  const calibrate = async () => {
    setCalibrationProgress(0)
    const timer = window.setInterval(() => setCalibrationProgress((value) => Math.min(value + 2, 98)), 100)
    try {
      await engine().calibrate(5000)
      setCalibrationProgress(100)
      setThresholds(engine().getThresholds())
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Calibration failed.')
    } finally {
      window.clearInterval(timer)
      window.setTimeout(() => setCalibrationProgress(0), 900)
    }
  }

  const updateSetting = (key: keyof EngineSettings, value: number) => {
    const next = { ...settings, [key]: value }
    setSettings(next)
    engine().setSettings(next)
    setThresholds(engine().getThresholds())
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
    } catch {
      // Threshold tuning remains usable if storage is unavailable.
    }
  }

  const resetSettings = () => {
    setSettings(DEFAULTS)
    engine().setSettings(DEFAULTS)
    setThresholds(engine().getThresholds())
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(DEFAULTS))
    } catch {
      // Defaults still apply for this session.
    }
  }

  const simulate = (type: GestureType) => {
    const event = { type, time: Date.now(), strength: 1 }
    setLastGesture(event)
    setLog((items) => [event, ...items].slice(0, 20))
    boardGesture(type)
  }

  useEffect(() => {
    if (!devMode) return
    const keys: Record<string, GestureType> = { ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ' ': 'BLINK' }
  const handleKey = (event: KeyboardEvent) => {
    const target = event.target
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, button, [contenteditable="true"]'))) return
    const gesture = keys[event.key]
      if (gesture) {
        event.preventDefault()
        simulate(gesture)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [devMode])

  // If the engine fails while running, release the camera so it is never left on.
  useEffect(() => {
    if (status === 'ERROR' && streamRef.current) releaseTracks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const statusLabel = status === 'NO_FACE' ? 'NO FACE' : status.replace('_', ' ')

  return (
    <main className="engine-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Beyond Words home"><span className="brand-mark">BW</span><span>BEYOND WORDS <span className="brand-divider">/</span> EYE ENGINE</span></a>
        <div className="privacy-note"><span className="privacy-dot" /> ON-DEVICE · OFFLINE · PRIVATE</div>
      </header>

      <section className="intro-row">
        <div>
          <p className="eyebrow">PART 01 <span>·</span> PATIENT INPUT</p>
          <h1>Eye engine <span>test bench</span></h1>
          <p className="intro-copy">Tune the patient&apos;s eye gestures. Camera frames stay on this device; only numeric signals are processed.</p>
        </div>
        <div className={`status-card status-${status.toLowerCase()}`} role="status" aria-live="polite">
          <span className="status-indicator" />
          <div><strong>{statusLabel}</strong><p>{errorMessage || HELP[status]}</p></div>
        </div>
      </section>

      <div className="workspace-grid">
        <section className="panel camera-panel" aria-label="Camera preview and controls">
          <div className="panel-heading"><div><span className="eyebrow">LIVE INPUT</span><h2>Patient view</h2></div><span className={`camera-state ${cameraOn ? 'camera-active' : ''}`}><span />{cameraOn ? 'CAMERA ON' : 'CAMERA OFF'}</span></div>
          <div className="camera-stage">
            <video ref={videoRef} autoPlay playsInline muted aria-label="Mirrored camera preview" />
            {!cameraOn && <div className="camera-placeholder"><span className="camera-glyph">◉</span><strong>Camera preview</strong><span>Nothing is captured until you start the camera.</span></div>}
            {cameraOn && <div className="face-guide" aria-hidden="true"><span /></div>}
          </div>
          <div className="camera-controls">
            {!cameraOn ? <button className="button button-primary" onClick={startCamera}>Start camera</button> : <button className="button button-stop" onClick={stopCamera}>Stop camera</button>}
            <button className="button button-secondary" onClick={calibrate} disabled={!cameraOn || status === 'CALIBRATING'}>Calibrate <span>5 sec</span></button>
            <span className="control-hint">640 × 480 <span>·</span> front camera</span>
          </div>
          {calibrationProgress > 0 && <div className="calibration-track" aria-label="Calibration progress"><span style={{ width: `${calibrationProgress}%` }} /></div>}
          <p className="camera-footnote">Preview is mirrored for comfort. The frames sent to the model are never mirrored or transmitted.</p>
        </section>

        <section className="panel board-panel" aria-label="Patient board">
          <div className="panel-heading"><div><span className="eyebrow">PART 02 · PATIENT BOARD</span><h2>Patient tiles</h2></div><span className="event-count">Page {board.page + 1} of 2</span></div>
          <p className="section-intro">Right / Left move · Up changes page · Blink selects · Blink again sends (Up cancels).</p>
          <div className="patient-screen patient-embedded">
            <section className="patient-main" aria-label="Patient communication choices">
              {board.phase === 'BROWSING' ? (
                <TileGrid tiles={patientTilePages[board.page]} selectedIndex={board.selectedIndex} language="en" suggestedIndex={ai.enabled && ai.predictions[0] && positionOf(ai.predictions[0].tileId).page === board.page ? positionOf(ai.predictions[0].tileId).index : undefined} />
              ) : board.phase === 'CONFIRMING' ? (
                <ConfirmOverlay tile={patientTilePages[board.page][board.selectedIndex]} language="en" />
              ) : (
                <SentOverlay tile={patientTilePages[board.page][board.selectedIndex]} language="en" />
              )}
            </section>
          </div>
        </section>

        <section className="panel board-panel" aria-label="AI personalisation">
          <div className="panel-heading"><div><span className="eyebrow">PART 04 · ON-DEVICE AI</span><h2>AI personalisation</h2></div><span className="event-count">{ai.status}</span></div>
          <p className="section-intro">Learns which needs this patient chooses at which time of day, and starts the highlight on the most likely tile so the patient needs fewer eye movements.</p>
          <AiInsights ai={ai} />
        </section>

        <section className="panel board-panel" aria-label="Nurse screen">
          <div className="panel-heading"><div><span className="eyebrow">PART 03A · NURSE SCREEN</span><h2>Nurse requests</h2></div><span className="event-count">{nurseRequests.length} active</span></div>
          <p className="section-intro">What the nurse&apos;s phone shows. Urgent requests (Pain, Help) are red and listed first. Tap OK when handled.</p>
          <div className="nurse-embedded">
            {nurseRequests.length === 0 ? (
              <p className="empty-log">No requests yet. Select a tile above and confirm it.</p>
            ) : nurseRequests.map((request) => (
              <RequestCard
                key={request.id}
                id={request.id}
                bed="Bed 1"
                tile={request.tile}
                patientLanguage="en"
                nurseLanguage="en"
                time={request.time}
                waiting={Date.now() - request.time > 120000}
                onAcknowledge={acknowledgeNurse}
              />
            ))}
            {nurseRecent.length > 0 && (
              <details className="nurse-recent">
                <summary>Recent ({nurseRecent.length})</summary>
                {nurseRecent.map((item) => <p key={item.id}>{item.tile.label.en} · OK at {new Date(item.okAt).toLocaleTimeString()}</p>)}
              </details>
            )}
          </div>
        </section>

        <section className="panel signals-panel" aria-label="Live gesture scores">
          <div className="panel-heading"><div><span className="eyebrow">SIGNAL MONITOR</span><h2>Live signals</h2></div><div className="fps"><strong>{Math.round(scores.fps)}</strong><span>FPS</span></div></div>
          <p className="section-intro">Bars show the smoothed model confidence. Marker = trigger threshold.</p>
          <div className="signal-list">
            {GESTURES.map((gesture) => {
              const value = scores[gesture.key]
              const threshold = thresholds[gesture.key]
              return <div className="signal-row" key={gesture.key}>
                <div className="signal-meta"><span>{gesture.label}</span><span className="signal-numbers">{value.toFixed(2)} <i>/</i> {Math.min(threshold, 1).toFixed(2)}</span></div>
                <div className="signal-track" role="meter" aria-label={`${gesture.label} score`} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}>
                  <span className="signal-fill" style={{ width: `${Math.min(value * 100, 100)}%` }} />
                  <span className="threshold-marker" style={{ left: `${Math.min(threshold * 100, 100)}%` }} />
                </div>
              </div>
            })}
          </div>
          <div className={`last-gesture ${lastGesture ? 'gesture-flash' : ''}`} key={lastGesture?.time ?? 'empty'}>
            <span className="eyebrow">LAST GESTURE</span>
            <strong>{lastGesture?.type ?? '—'}</strong>
            <span>{lastGesture ? new Date(lastGesture.time).toLocaleTimeString() : 'Waiting for input'}</span>
          </div>
        </section>

        <section className="panel tuning-panel" aria-label="Gesture sensitivity settings">
          <div className="panel-heading"><div><span className="eyebrow">PATIENT TUNING</span><h2>Trigger settings</h2></div><button className="text-button" onClick={resetSettings}>Reset defaults</button></div>
          <div className="slider-grid">
            {GESTURES.map((gesture) => <label className="slider-control" key={gesture.margin}>
              <span className="slider-label">{gesture.label}<strong>{settings[gesture.margin].toFixed(2)}</strong></span>
              <input type="range" min="0.05" max="0.9" step="0.01" value={settings[gesture.margin]} onChange={(event) => updateSetting(gesture.margin, Number(event.target.value))} aria-label={`${gesture.label} margin`} />
            </label>)}
          </div>
          <label className="slider-control hold-control">
            <span className="slider-label">Gesture hold time<strong>{settings.holdMs} ms</strong></span>
            <input type="range" min="200" max="1200" step="50" value={settings.holdMs} onChange={(event) => updateSetting('holdMs', Number(event.target.value))} aria-label="Gesture hold time" />
            <span className="slider-hint">How long left, right, or up must be held before an event.</span>
          </label>
          <div className="blink-rule"><span className="rule-mark">i</span><p><strong>Blink rule</strong> 400–1500 ms is deliberate. Quick blinks and closures over 2 seconds are ignored.</p></div>
        </section>

        <section className="panel event-panel" aria-label="Gesture event log">
          <div className="panel-heading"><div><span className="eyebrow">ENGINE OUTPUT</span><h2>Event stream</h2></div><span className="event-count">{log.length} / 20</span></div>
          <div className="event-list" aria-live="polite" aria-relevant="additions">
            {log.length === 0 ? <p className="empty-log">Gesture events will appear here.</p> : log.map((event, index) => <div className="event-item" key={`${event.time}-${index}`}><span className="event-type">{event.type}</span><span>{new Date(event.time).toLocaleTimeString()}</span><span className="event-strength">{event.strength.toFixed(2)}</span></div>)}
          </div>
        </section>
      </div>

  <footer className="bottom-row">
  <label className="dev-toggle"><input type="checkbox" checked={devMode} onChange={(event) => { const enabled = event.target.checked; setDevMode(enabled); if (enabled) event.target.blur() }} /><span className="toggle-ui" /><span><strong>DEV MODE</strong><small>Keyboard simulation {devMode ? 'enabled' : 'off'}</small></span></label>
        <div className="key-guide" aria-label="Keyboard simulation controls"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>Space</kbd><span>simulates LEFT · RIGHT · UP · BLINK when DEV MODE is on</span></div>
        <span className="build-tag">LOCAL PROCESSING ONLY</span>
      </footer>
    </main>
  )
}
