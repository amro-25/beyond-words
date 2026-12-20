'use client'

import { AiInsights } from '@/components/patient/AiInsights'
import type { useAi } from '@/lib/ai/use-ai'
import { useEffect, useState } from 'react'
import { requestPairCode, setupTablet, unpairAll, type TabletMessagingStatus } from '@/lib/messaging/tablet-sender'
import type { PatientLanguage } from '@/lib/tiles'

type CaregiverSettingsProps = {
  ai: ReturnType<typeof useAi>
  language: PatientLanguage
  bed: string
  speechEnabled: boolean
  devMode: boolean
  cameraStatus: string
  cameraError: string
  calibrationProgress: number | null
  messagingStatus: TabletMessagingStatus
  onLanguageChange: (language: PatientLanguage) => void
  onBedChange: (bed: string) => void
  onSpeechChange: (enabled: boolean) => void
  onDevModeChange: (enabled: boolean) => void
  showCamera: boolean
  onShowCameraChange: (enabled: boolean) => void
  onStartCamera: () => void
  onStopCamera: () => void
  onCalibrate: () => void
  onClose: () => void
}

export function CaregiverSettings(props: CaregiverSettingsProps) {
  const [setupCode, setSetupCode] = useState('')
  const [pairCode, setPairCode] = useState<{ code: string; expiresAt: number } | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [busy, setBusy] = useState(false)
  const [linkError, setLinkError] = useState('')
  const languageOptions: { value: PatientLanguage; label: string }[] = [
    { value: 'en', label: 'EN · English' },
    { value: 'ms', label: 'MS · Bahasa Melayu' },
    { value: 'zh', label: 'ZH · 中文' },
    { value: 'ta', label: 'TA · தமிழ்' },
  ]

  useEffect(() => {
    if (!pairCode) return
    const update = () => {
      const seconds = Math.max(0, Math.ceil((pairCode.expiresAt - Date.now()) / 1000))
      setSecondsLeft(seconds)
      if (seconds === 0) setPairCode(null)
    }
    update()
    const timer = window.setInterval(update, 250)
    return () => window.clearInterval(timer)
  }, [pairCode])

  const runLinkAction = async (action: () => Promise<void>) => {
    setBusy(true)
    setLinkError('')
    try {
      await action()
    } catch (error) {
      setLinkError(error instanceof Error ? error.message : 'Could not reach the ward hub.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="caregiver-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) props.onClose()
    }}>
      <section className="caregiver-panel" role="dialog" aria-modal="true" aria-labelledby="caregiver-title">
        <header className="caregiver-heading">
          <div>
            <p className="caregiver-kicker">CAREGIVER CONTROLS</p>
            <h2 id="caregiver-title">Patient settings</h2>
          </div>
          <button className="caregiver-close" type="button" onClick={props.onClose} aria-label="Close settings">×</button>
        </header>

        <label className="caregiver-field">
          <span>Message language</span>
          <select value={props.language} onChange={(event) => props.onLanguageChange(event.target.value as PatientLanguage)}>
            {languageOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>

        <label className="caregiver-field">
          <span>Bed label <small>(max 10 characters)</small></span>
          <input
            value={props.bed}
            maxLength={10}
            autoComplete="off"
            onChange={(event) => props.onBedChange(event.target.value.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 10))}
            aria-label="Bed label"
          />
        </label>

        <section className="caregiver-link" aria-labelledby="nurse-link-title">
          <div className="caregiver-link-heading">
            <div><p className="caregiver-camera-status">WARD WI-FI</p><h3 id="nurse-link-title">Nurse link</h3></div>
            <strong role="status">{props.messagingStatus.replaceAll('_', ' ')}</strong>
          </div>
          <label className="caregiver-field">
            <span>One-time tablet setup code</span>
            <input
              value={setupCode}
              maxLength={9}
              autoComplete="one-time-code"
              onChange={(event) => setSetupCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9))}
              placeholder="ABCD-EFGH"
            />
          </label>
          <button type="button" disabled={busy || setupCode.length < 8 || !props.bed.trim()} onClick={() => void runLinkAction(async () => {
            await setupTablet(setupCode, props.bed.trim())
            setSetupCode('')
          })}>Set up tablet</button>
          <button type="button" disabled={busy || props.messagingStatus === 'NOT_SET_UP'} onClick={() => void runLinkAction(async () => {
            const result = await requestPairCode()
            setPairCode(result)
          })}>Pair a nurse phone</button>
          {pairCode && <div className="caregiver-pair-code" aria-live="polite">
            <span>Enter this code on the nurse phone</span>
            <strong>{pairCode.code}</strong>
            <span>Expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</span>
          </div>}
          <button type="button" disabled={busy || props.messagingStatus === 'NOT_SET_UP'} onClick={() => void runLinkAction(async () => {
            await unpairAll()
            setPairCode(null)
          })}>Unpair all nurse phones</button>
          {linkError && <p className="caregiver-error" role="alert">{linkError}</p>}
        </section>

        <label className="caregiver-toggle">
          <input type="checkbox" checked={props.speechEnabled} onChange={(event) => props.onSpeechChange(event.target.checked)} />
          <span>Speak messages aloud</span>
        </label>

        <div className="caregiver-camera">
          <p>Camera and calibration</p>
          <div className="caregiver-actions">
            <button type="button" onClick={props.onStartCamera}>Start camera</button>
            <button type="button" onClick={props.onStopCamera}>Stop camera</button>
            <button type="button" onClick={props.onCalibrate} disabled={props.cameraStatus !== 'READY'}>Calibrate (5 s)</button>
          </div>
          <span className="caregiver-camera-status">Engine: {props.cameraStatus}</span>
          {props.calibrationProgress !== null && <progress max={100} value={props.calibrationProgress} aria-label="Calibration progress" />}
          {props.cameraError && <p className="caregiver-error" role="alert">{props.cameraError}</p>}
        </div>

        <div className="caregiver-section">
          <h3>AI personalisation</h3>
          <AiInsights ai={props.ai} />
        </div>

        <a className="caregiver-tuning-link" href="/engine-test">Tune eye gestures (engine test bench) &rarr;</a>

        <label className="caregiver-toggle">
          <input type="checkbox" checked={props.showCamera} onChange={(event) => props.onShowCameraChange(event.target.checked)} />
          <span>Show camera window (demo)</span>
        </label>

        <label className="caregiver-toggle caregiver-dev-toggle">
          <input type="checkbox" checked={props.devMode} onChange={(event) => props.onDevModeChange(event.target.checked)} />
          <span><strong>DEV MODE</strong><small>Keyboard arrows and Space simulate eye gestures.</small></span>
        </label>
        {props.devMode && <p className="caregiver-key-help">← Previous · → Next · ↑ Change page · Space Confirm</p>}
      </section>
    </div>
  )
}
