'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Settings } from 'lucide-react'
import { CaregiverSettings } from '@/components/patient/CaregiverSettings'
import { ConfirmOverlay } from '@/components/patient/ConfirmOverlay'
import { SentOverlay } from '@/components/patient/SentOverlay'
import { TileGrid } from '@/components/patient/TileGrid'
import { EyeEngine } from '@/lib/eye-engine'
import { emitMessageConfirmed } from '@/lib/patient-events'
import { useAi } from '@/lib/ai/use-ai'
import { positionOf } from '@/lib/ai/predictor'
import { startDevBridge } from '@/lib/dev-bridge'
import { getTabletMessagingStatus, onTabletMessagingStatus, startTabletBridge, type TabletMessagingStatus } from '@/lib/messaging/tablet-sender'
import { initialPatientState, patientReducer, type PatientGesture, type PatientState } from '@/lib/patient-state'
import { primeVoices, speakMessage, stopSpeech } from '@/lib/speech'
import { languageNames, patientTilePages, type PatientLanguage } from '@/lib/tiles'
import type { EngineStatus } from '@/lib/types'

const SETTINGS_KEY = 'beyond-words-patient-settings'
const EYE_SETTINGS_KEY = 'beyond-words-eye-settings'

type PatientSettings = { language: PatientLanguage; bed: string; speechEnabled: boolean }
const defaultSettings: PatientSettings = { language: 'en', bed: '', speechEnabled: true }

function readPatientSettings(): PatientSettings {
  if (typeof window === 'undefined') return defaultSettings
  try {
    const saved = window.localStorage.getItem(SETTINGS_KEY)
    if (!saved) return defaultSettings
    const parsed = JSON.parse(saved) as Partial<PatientSettings>
    const language = ['en', 'ms', 'zh', 'ta'].includes(parsed.language ?? '') ? parsed.language as PatientLanguage : 'en'
    const bed = typeof parsed.bed === 'string' ? parsed.bed.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 10) : ''
    return { language, bed, speechEnabled: typeof parsed.speechEnabled === 'boolean' ? parsed.speechEnabled : true }
  } catch {
    return defaultSettings
  }
}

const engineStatusLabels: Record<EngineStatus, string> = {
  IDLE: 'IDLE', LOADING: 'LOADING', CALIBRATING: 'CALIBRATING', READY: 'READY', NO_FACE: 'NO FACE', ERROR: 'ERROR',
}

export default function PatientPage() {
  const [patient, dispatch] = useReducer(patientReducer, initialPatientState)
  const stateRef = useRef<PatientState>(initialPatientState)
  const [settings, setSettings] = useState<PatientSettings>(defaultSettings)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [devMode, setDevMode] = useState(false)
  // Demo view: small camera window + last gesture, so judges see the eyes and the tiles together.
  const [showCamera, setShowCamera] = useState(true)
  const [lastGesture, setLastGesture] = useState<PatientGesture | null>(null)
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('IDLE')
  const [cameraError, setCameraError] = useState('')
  const [messagingStatus, setMessagingStatus] = useState<TabletMessagingStatus>(getTabletMessagingStatus())
  const [calibrationProgress, setCalibrationProgress] = useState<number | null>(null)
  const [confirmRemaining, setConfirmRemaining] = useState(8)
  const videoRef = useRef<HTMLVideoElement>(null)
  const engineRef = useRef<EyeEngine | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const gearHoldRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const speechTokenRef = useRef(0)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const currentTile = patientTilePages[patient.page][patient.selectedIndex]
  const visibleTiles = useMemo(() => patientTilePages[patient.page], [patient.page])

  const applyAction = useCallback((action: Parameters<typeof patientReducer>[1]) => {
    const next = patientReducer(stateRef.current, action)
    stateRef.current = next
    dispatch(action)
    // Part 4: whenever the screen returns to browsing after a message, start on the AI's suggestion.
    if (action.type === 'SENT_FINISHED') placeHighlightRef.current()
    return next
  }, [])

  // ---- Part 4: AI personalisation ----
  const ai = useAi()
  const aiRef = useRef(ai)
  aiRef.current = ai
  const gestureCountRef = useRef(0)
  const aiStartRef = useRef<{ startTileId: string; top3: string[] }>({ startTileId: 'water', top3: [] })
  const placeHighlightRef = useRef<() => void>(() => undefined)
  placeHighlightRef.current = () => {
    const { position, startTileId, top3 } = aiRef.current.startPosition()
    aiStartRef.current = { startTileId, top3 }
    gestureCountRef.current = 0
    applyAction({ type: 'SET_HIGHLIGHT', page: position.page, index: position.index })
  }
  useEffect(() => {
    if (stateRef.current.phase === 'BROWSING') placeHighlightRef.current()
  }, [ai.events, ai.enabled])
  // After 30 s with no gesture, go back to the suggested start position.
  useEffect(() => {
    if (patient.phase !== 'BROWSING') return
    const idle = window.setTimeout(() => placeHighlightRef.current(), 30000)
    return () => window.clearTimeout(idle)
  }, [patient])

  const stopCamera = useCallback(() => {
    engineRef.current?.stop()
    const stream = streamRef.current
    stream?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCalibrationProgress(null)
  }, [])

  const handleGesture = useCallback((gesture: PatientGesture) => {
    const before = stateRef.current
    const chosenTile = patientTilePages[before.page][before.selectedIndex]
    const next = applyAction({ type: 'GESTURE', gesture, time: Date.now() })
    if (before.phase === 'BROWSING' && gesture !== 'BLINK') gestureCountRef.current += 1

    if (before.phase !== 'SENT' && next.phase === 'SENT') {
      aiRef.current.record({ tileId: chosenTile.id, time: Date.now(), gesturesUsed: Math.min(50, gestureCountRef.current), startTileId: aiStartRef.current.startTileId, predictedTop3: aiStartRef.current.top3 })
      const { language, bed, speechEnabled } = settingsRef.current
      emitMessageConfirmed({
        id: crypto.randomUUID(),
        tileId: chosenTile.id,
        urgent: chosenTile.urgent,
        bed,
        language,
        text: chosenTile.sentence[language],
        time: Date.now(),
      })
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current)
      sentTimerRef.current = setTimeout(() => {
        applyAction({ type: 'SENT_FINISHED' })
      }, 4000)
      if (speechEnabled) {
        // Each message gets a token. If old speech is cancelled by a newer
        // message, its "ended" callback must not close the newer message.
        const token = ++speechTokenRef.current
        speakMessage(chosenTile.sentence[language], language, chosenTile.urgent, () => {
          if (token !== speechTokenRef.current) return
          if (sentTimerRef.current) clearTimeout(sentTimerRef.current)
          sentTimerRef.current = null
          applyAction({ type: 'SENT_FINISHED' })
        }, chosenTile.sentence.en)
      }
    }
  }, [applyAction])

  useEffect(() => {
    setSettings(readPatientSettings())
    setSettingsLoaded(true)
    const engine = new EyeEngine()
    engineRef.current = engine

    try {
      const savedEyeSettings = window.localStorage.getItem(EYE_SETTINGS_KEY)
      if (savedEyeSettings) engine.setSettings(JSON.parse(savedEyeSettings))
    } catch {
      // Invalid or blocked browser storage simply leaves the safe engine defaults in place.
    }

    const unsubscribeGesture = engine.on('gesture', ({ type }) => {
      setLastGesture(type)
      handleGesture(type)
    })
    const unsubscribeStatus = engine.on('status', setEngineStatus)
    return () => {
      unsubscribeGesture()
      unsubscribeStatus()
      engine.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      stopSpeech()
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current)
      if (gearHoldRef.current) clearTimeout(gearHoldRef.current)
    }
  }, [handleGesture])

  useEffect(() => {
    if (!settingsLoaded) return
    const unsubscribeStatus = onTabletMessagingStatus(setMessagingStatus)
    const stopBridge = startTabletBridge()
    return () => {
      unsubscribeStatus()
      stopBridge()
    }
  }, [settingsLoaded])

  useEffect(() => {
    if (!settingsLoaded) return
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        language: settings.language,
        bed: settings.bed,
        speechEnabled: settings.speechEnabled,
      }))
    } catch {
      // Communication stays usable when storage is unavailable.
    }
  }, [settings, settingsLoaded])

  useEffect(() => {
    if (patient.phase !== 'CONFIRMING') {
      setConfirmRemaining(8)
      return
    }
    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, 8 - Math.floor((Date.now() - startedAt) / 1000))
      setConfirmRemaining(remaining)
    }, 250)
    const timeout = window.setTimeout(() => applyAction({ type: 'CONFIRM_TIMEOUT' }), 8000)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timeout)
    }
  }, [patient.phase, applyAction])

  // Load speech voices early so the first message uses the right language.
  useEffect(() => {
    primeVoices()
  }, [])

  // If the engine fails while running, release the camera so it is never left on.
  useEffect(() => {
    if (engineStatus === 'ERROR' && streamRef.current) stopCamera()
  }, [engineStatus, stopCamera])

  useEffect(() => {
    const releaseWhenHidden = () => {
      if (document.visibilityState === 'hidden') stopCamera()
    }
    document.addEventListener('visibilitychange', releaseWhenHidden)
    window.addEventListener('pagehide', stopCamera)
    return () => {
      document.removeEventListener('visibilitychange', releaseWhenHidden)
      window.removeEventListener('pagehide', stopCamera)
    }
  }, [stopCamera])

  useEffect(() => {
    if (!devMode) return
    return startDevBridge()
  }, [devMode])

  useEffect(() => {
    if (!devMode) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      const keyMap: Record<string, PatientGesture> = {
        ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ' ': 'BLINK',
      }
      const gesture = keyMap[event.key]
      if (!gesture) return
      event.preventDefault()
      if (!event.repeat) handleGesture(gesture)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [devMode, handleGesture])

  const startCamera = async () => {
    setCameraError('')
    if (streamRef.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable. Use Chrome on HTTPS or localhost.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      streamRef.current = stream
      if (!videoRef.current) throw new Error('The camera preview is not ready.')
      videoRef.current.srcObject = stream
      await videoRef.current.play()
      await engineRef.current?.start(videoRef.current)
    } catch (error) {
      stopCamera()
      setCameraError(error instanceof Error ? error.message : 'Unable to start the camera. Check camera permission and try again.')
      setEngineStatus('ERROR')
    }
  }

  const calibrate = async () => {
    setCameraError('')
    setCalibrationProgress(0)
    const startedAt = Date.now()
    const progressTimer = window.setInterval(() => {
      setCalibrationProgress(Math.min(100, ((Date.now() - startedAt) / 5000) * 100))
    }, 100)
    try {
      await engineRef.current?.calibrate(5000)
      setCalibrationProgress(100)
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : 'Calibration failed. Please try again.')
      setCalibrationProgress(null)
    } finally {
      window.clearInterval(progressTimer)
      window.setTimeout(() => setCalibrationProgress(null), 500)
    }
  }

  const beginGearHold = () => {
    if (gearHoldRef.current) clearTimeout(gearHoldRef.current)
    gearHoldRef.current = setTimeout(() => setSettingsOpen(true), 2000)
  }
  const cancelGearHold = () => {
    if (gearHoldRef.current) clearTimeout(gearHoldRef.current)
    gearHoldRef.current = null
  }

  return (
    <main className="patient-screen">
      <video ref={videoRef} className={showCamera ? 'patient-camera patient-camera-visible' : 'patient-camera'} autoPlay muted playsInline aria-hidden="true" />
      {showCamera && lastGesture && <span className="patient-last-gesture" key={Date.now()}>{lastGesture}</span>}
      <header className="patient-statusbar">
        <div className="patient-status-left">
          <span className={`patient-status-dot patient-status-${engineStatus.toLowerCase()}`} aria-hidden="true" />
          <span className="patient-engine-status" role="status">{engineStatusLabels[engineStatus]}</span>
          {cameraError && <span className="patient-camera-message" role="alert">{cameraError}</span>}
          <span className="patient-messaging-status" role="status">Nurse link: {messagingStatus}</span>
        </div>
        <div className="patient-status-right">
          <span>Page {patient.page + 1} of 2</span>
          <span className="patient-status-divider" aria-hidden="true">·</span>
          <span>{languageNames[settings.language]}</span>
          {settings.bed && <span className="patient-bed-label">{settings.bed}</span>}
          <button
            className="patient-settings-trigger"
            type="button"
            aria-label="Hold for caregiver settings"
            title="Hold for 2 seconds to open caregiver settings"
            onPointerDown={beginGearHold}
            onPointerUp={cancelGearHold}
            onPointerLeave={cancelGearHold}
            onPointerCancel={cancelGearHold}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') beginGearHold() }}
            onKeyUp={cancelGearHold}
          >
            <Settings aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="patient-main" aria-label="Patient communication choices">
        {patient.phase === 'BROWSING' ? (
          <TileGrid tiles={visibleTiles} selectedIndex={patient.selectedIndex} language={settings.language} suggestedIndex={ai.enabled && ai.predictions[0] && positionOf(ai.predictions[0].tileId).page === patient.page ? positionOf(ai.predictions[0].tileId).index : undefined} />
        ) : patient.phase === 'CONFIRMING' ? (
          <ConfirmOverlay tile={currentTile} language={settings.language} />
        ) : (
          <SentOverlay tile={currentTile} language={settings.language} />
        )}
      </section>
      {patient.phase === 'CONFIRMING' && <span className="patient-confirm-timer" aria-live="off">{confirmRemaining}</span>}
      {messagingStatus === 'FAILED' && <p className="patient-delivery-warning" role="alert">Message not delivered, nurse not notified</p>}

      {settingsOpen && (
        <CaregiverSettings
          language={settings.language}
          bed={settings.bed}
          speechEnabled={settings.speechEnabled}
          devMode={devMode}
          cameraStatus={engineStatus}
          cameraError={cameraError}
          messagingStatus={messagingStatus}
          calibrationProgress={calibrationProgress}
          onLanguageChange={(language) => setSettings((current) => ({ ...current, language }))}
          onBedChange={(bed) => setSettings((current) => ({ ...current, bed }))}
          onSpeechChange={(speechEnabled) => setSettings((current) => ({ ...current, speechEnabled }))}
          onDevModeChange={setDevMode}
          showCamera={showCamera}
          onShowCameraChange={setShowCamera}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onCalibrate={calibrate}
          ai={ai}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  )
}
