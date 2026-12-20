import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
} from '@mediapipe/tasks-vision'
import type {
  EngineEvents,
  EngineScores,
  EngineSettings,
  EngineStatus,
  GestureType,
} from './types'

// Patient-specific offsets are measured from the five-second neutral calibration.
const DEFAULT_SETTINGS: EngineSettings = {
  leftMargin: 0.35,
  rightMargin: 0.35,
  upMargin: 0.3,
  blinkMargin: 0.45,
  holdMs: 400,
  neutralMs: 300,
}

const LIMITS: Record<keyof EngineSettings, [number, number]> = {
  leftMargin: [0.05, 0.9],
  rightMargin: [0.05, 0.9],
  upMargin: [0.05, 0.9],
  blinkMargin: [0.05, 0.9],
  holdMs: [200, 1200],
  neutralMs: [200, 1000],
}

const EMA_ALPHA = 0.3
const BLINK_MIN_MS = 400
const BLINK_MAX_MS = 1500
const BLINK_REST_MS = 2000

const clamp = (value: number, [min, max]: [number, number]) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))

/**
 * FaceLandmarker runs entirely in this browser tab. This class only exposes
 * gesture, status, and numeric-score events; it has no network command API.
 */
export class EyeEngine {
  private landmarker: FaceLandmarker | null = null
  private video: HTMLVideoElement | null = null
  private frameId: number | null = null
  private active = false
  private status: EngineStatus = 'IDLE'
  private settings: EngineSettings = { ...DEFAULT_SETTINGS }
  private baseline = { left: 0, right: 0, up: 0, blink: 0 }
  private smoothed = { left: 0, right: 0, up: 0, blink: 0 }
  private events: { [K in keyof EngineEvents]: Set<(value: EngineEvents[K]) => void> } = {
    gesture: new Set(),
    status: new Set(),
    scores: new Set(),
  }
  private lastFrameAt = 0
  private fps = 0
  private gestureStartedAt: Partial<Record<GestureType, number>> = {}
  private blinkStartedAt: number | null = null
  private neutralStartedAt: number | null = null
  private waitingForNeutral = false
  private calibrationSamples: EngineScores[] | null = null
  private calibrationTimer: ReturnType<typeof setTimeout> | null = null
  private calibrationResolve: (() => void) | null = null
  private calibrationReject: ((error: Error) => void) | null = null
  private bothEyesClosed = false

  on<K extends keyof EngineEvents>(
    event: K,
    cb: (value: EngineEvents[K]) => void,
  ): () => void {
    const listeners = this.events[event] as Set<(value: EngineEvents[K]) => void>
    listeners.add(cb)
    return () => listeners.delete(cb)
  }

  private emit<K extends keyof EngineEvents>(event: K, value: EngineEvents[K]) {
    const listeners = this.events[event] as Set<(value: EngineEvents[K]) => void>
    listeners.forEach((listener) => listener(value))
  }

  private setStatus(status: EngineStatus) {
    if (this.status === status) return
    this.status = status
    this.emit('status', status)
  }

  // Clamp settings here as well as in the UI so every caller stays in safe ranges.
  setSettings(partial: Partial<EngineSettings>) {
    for (const key of Object.keys(LIMITS) as (keyof EngineSettings)[]) {
      const next = partial[key]
      if (typeof next === 'number') this.settings[key] = clamp(next, LIMITS[key])
    }
  }

  getSettings(): EngineSettings {
    return { ...this.settings }
  }

  getThresholds(): { left: number; right: number; up: number; blink: number } {
    return {
      left: Math.min(1, this.baseline.left + this.settings.leftMargin),
      right: Math.min(1, this.baseline.right + this.settings.rightMargin),
      up: Math.min(1, this.baseline.up + this.settings.upMargin),
      blink: Math.min(1, this.baseline.blink + this.settings.blinkMargin),
    }
  }

  async start(video: HTMLVideoElement): Promise<void> {
    if (this.active) return
    this.video = video
    this.active = true
    this.resetGestureState()
    this.setStatus('LOADING')

    try {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
      try {
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        })
      } catch {
        // Some tablets do not expose a compatible GPU; use the on-device CPU.
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        })
      }

      if (!this.active) {
        this.landmarker.close()
        this.landmarker = null
        return
      }
      this.processFrame()
    } catch (error) {
      this.active = false
      this.landmarker?.close()
      this.landmarker = null
      this.rejectCalibration(error instanceof Error ? error : new Error('Model failed to load'))
      this.setStatus('ERROR')
      throw error instanceof Error ? error : new Error('Unable to load the local face model')
    }
  }

  stop(): void {
    this.active = false
    if (this.frameId !== null) cancelAnimationFrame(this.frameId)
    this.frameId = null
    this.landmarker?.close()
    this.landmarker = null
    this.video = null
    this.cancelCalibration()
    this.resetGestureState()
    this.setStatus('IDLE')
  }

  async calibrate(durationMs = 5000): Promise<void> {
    if (!this.active || !this.landmarker) {
      throw new Error('Start the camera before calibrating.')
    }
    const duration = clamp(durationMs, [1000, 15000])
    // Only face-detected frames contribute; no camera image is retained.
    this.calibrationSamples = []
    this.setStatus('CALIBRATING')

    return new Promise<void>((resolve, reject) => {
      this.calibrationResolve = resolve
      this.calibrationReject = reject
      this.calibrationTimer = setTimeout(() => {
        const samples = this.calibrationSamples ?? []
        this.calibrationSamples = null
        this.calibrationTimer = null
        if (samples.length < 10) {
          this.setStatus('NO_FACE')
          this.rejectCalibration(new Error('Face not found. Centre your face and try again.'))
          return
        }
        this.baseline = {
          left: samples.reduce((sum, sample) => sum + sample.left, 0) / samples.length,
          right: samples.reduce((sum, sample) => sum + sample.right, 0) / samples.length,
          up: samples.reduce((sum, sample) => sum + sample.up, 0) / samples.length,
          blink: samples.reduce((sum, sample) => sum + sample.blink, 0) / samples.length,
        }
        this.setStatus('READY')
        this.calibrationResolve?.()
        this.calibrationResolve = null
        this.calibrationReject = null
      }, duration)
    })
  }

  // Process one live camera frame, then ask the browser for the next animation frame.
  private processFrame = () => {
    if (!this.active || !this.landmarker || !this.video) return

    const now = performance.now()
    const elapsed = this.lastFrameAt ? now - this.lastFrameAt : 0
    if (elapsed > 0) this.fps = this.fps ? this.fps * 0.85 + (1000 / elapsed) * 0.15 : 1000 / elapsed
    this.lastFrameAt = now

    try {
      const result = this.landmarker.detectForVideo(this.video, now)
      const face = result.faceBlendshapes?.[0]
      if (!face) {
        this.setStatus('NO_FACE')
        this.neutralStartedAt = null
        this.gestureStartedAt = {}
        this.blinkStartedAt = null
        this.emitScores()
      } else {
        const scores = this.readSignals(result)
        if (this.calibrationSamples) this.calibrationSamples.push(scores)
        this.emit('scores', { ...scores, fps: this.fps })
        if (this.calibrationSamples) {
          // Face came back during calibration: show CALIBRATING again, not NO_FACE.
          this.setStatus('CALIBRATING')
        } else {
          this.setStatus('READY')
          this.processGestures(scores, now)
        }
      }
    } catch {
      this.active = false
      this.landmarker?.close()
      this.landmarker = null
      this.setStatus('ERROR')
    }

    if (this.active) this.frameId = requestAnimationFrame(this.processFrame)
  }

  private readSignals(result: FaceLandmarkerResult): EngineScores {
    const categories = result.faceBlendshapes?.[0]?.categories ?? []
    const values = new Map(categories.map((item) => [item.categoryName, item.score]))
    const get = (name: string) => values.get(name) ?? 0
    // Blendshape names follow the patient's face; never mirror the model input.
    const raw = {
      left: (get('eyeLookOutLeft') + get('eyeLookInRight')) / 2,
      right: (get('eyeLookInLeft') + get('eyeLookOutRight')) / 2,
      up: (get('eyeLookUpLeft') + get('eyeLookUpRight')) / 2,
      blink: (get('eyeBlinkLeft') + get('eyeBlinkRight')) / 2,
    }
    const blinkThreshold = this.baseline.blink + this.settings.blinkMargin
    this.bothEyesClosed = get('eyeBlinkLeft') > blinkThreshold && get('eyeBlinkRight') > blinkThreshold

    for (const key of Object.keys(raw) as (keyof typeof raw)[]) {
      this.smoothed[key] += EMA_ALPHA * (raw[key] - this.smoothed[key])
    }
    return { ...this.smoothed, fps: this.fps }
  }

  // Compare each smoothed signal with its calibrated baseline plus the chosen margin.
  private processGestures(scores: EngineScores, now: number) {
    const thresholds = {
      LEFT: this.baseline.left + this.settings.leftMargin,
      RIGHT: this.baseline.right + this.settings.rightMargin,
      UP: this.baseline.up + this.settings.upMargin,
      BLINK: this.baseline.blink + this.settings.blinkMargin,
    }
    const active: Record<GestureType, boolean> = {
      LEFT: scores.left > thresholds.LEFT,
      RIGHT: scores.right > thresholds.RIGHT,
      UP: scores.up > thresholds.UP,
      BLINK: this.bothEyesClosed && scores.blink > thresholds.BLINK,
    }

    // After an event, wait for every signal to stay neutral before re-arming.
    if (this.waitingForNeutral) {
      const isNeutral = !Object.values(active).some(Boolean)
      if (!isNeutral) {
        this.neutralStartedAt = null
        return
      }
      if (this.neutralStartedAt === null) this.neutralStartedAt = now
      if (now - this.neutralStartedAt >= this.settings.neutralMs) {
        this.waitingForNeutral = false
        this.neutralStartedAt = null
      }
      return
    }

    // A deliberate blink requires both lids to remain closed; the blendshape
    // score is their mean, and a sustained mean threshold implies both closed.
    // BLINK fires only when the eyes OPEN again, so a patient who closes their
    // eyes to rest or sleep (longer than BLINK_MAX_MS) never triggers a selection.
    if (active.BLINK) {
      if (this.blinkStartedAt === null) this.blinkStartedAt = now
      if (now - this.blinkStartedAt > BLINK_REST_MS) {
        this.blinkStartedAt = null
        this.waitingForNeutral = true
        this.neutralStartedAt = null
      }
      return
    } else {
      if (this.blinkStartedAt !== null) {
        const blinkDuration = now - this.blinkStartedAt
        if (blinkDuration >= BLINK_MIN_MS && blinkDuration <= BLINK_MAX_MS) {
          this.fire('BLINK', scores.blink, now)
        }
      }
      this.blinkStartedAt = null
    }

    for (const type of ['LEFT', 'RIGHT', 'UP'] as const) {
      if (!active[type]) {
        delete this.gestureStartedAt[type]
        continue
      }
      if (this.gestureStartedAt[type] === undefined) this.gestureStartedAt[type] = now
      if (now - this.gestureStartedAt[type]! >= this.settings.holdMs) {
        this.fire(type, scores[type.toLowerCase() as 'left' | 'right' | 'up'], now)
        return
      }
    }
  }

  private fire(type: GestureType, strength: number, now: number) {
    this.emit('gesture', { type, time: Date.now(), strength })
    this.waitingForNeutral = true
    this.neutralStartedAt = null
    this.blinkStartedAt = null
    this.gestureStartedAt = {}
  }

  private emitScores() {
    this.emit('scores', { ...this.smoothed, fps: this.fps })
  }

  private resetGestureState() {
    this.smoothed = { left: 0, right: 0, up: 0, blink: 0 }
    this.bothEyesClosed = false
    this.gestureStartedAt = {}
    this.blinkStartedAt = null
    this.neutralStartedAt = null
    this.waitingForNeutral = false
    this.lastFrameAt = 0
    this.fps = 0
  }

  private cancelCalibration() {
    if (this.calibrationTimer) clearTimeout(this.calibrationTimer)
    this.calibrationTimer = null
    this.calibrationSamples = null
    this.rejectCalibration(new Error('Calibration stopped.'))
  }

  private rejectCalibration(error: Error) {
    this.calibrationReject?.(error)
    this.calibrationResolve = null
    this.calibrationReject = null
  }
}

export { DEFAULT_SETTINGS }
