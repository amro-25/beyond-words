export type GestureType = 'LEFT' | 'RIGHT' | 'UP' | 'BLINK'

export type EngineStatus =
  | 'IDLE'
  | 'LOADING'
  | 'CALIBRATING'
  | 'READY'
  | 'NO_FACE'
  | 'ERROR'

export interface GestureEvent {
  type: GestureType
  time: number
  strength: number
}

export interface EngineScores {
  left: number
  right: number
  up: number
  blink: number
  fps: number
}

export interface EngineSettings {
  leftMargin: number
  rightMargin: number
  upMargin: number
  blinkMargin: number
  holdMs: number
  neutralMs: number
}

export interface EngineEvents {
  gesture: GestureEvent
  status: EngineStatus
  scores: EngineScores
}
