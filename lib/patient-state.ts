export type PatientPhase = 'BROWSING' | 'CONFIRMING' | 'SENT'
export type PatientGesture = 'LEFT' | 'RIGHT' | 'UP' | 'BLINK'

export type PatientState = {
  phase: PatientPhase
  page: 0 | 1
  selectedIndex: number
  sentAt: number | null
}

export type PatientAction =
  | { type: 'GESTURE'; gesture: PatientGesture; time?: number }
  | { type: 'CONFIRM_TIMEOUT' }
  | { type: 'SENT_FINISHED' }
  // Part 4: the AI moves where the highlight STARTS. Only allowed while browsing.
  | { type: 'SET_HIGHLIGHT'; page: 0 | 1; index: number }

export const initialPatientState: PatientState = {
  phase: 'BROWSING',
  page: 0,
  selectedIndex: 0,
  sentAt: null,
}

// This reducer has no browser or React dependencies, so its transitions are easy to test.
export function patientReducer(state: PatientState, action: PatientAction): PatientState {
  if (action.type === 'CONFIRM_TIMEOUT') {
    return state.phase === 'CONFIRMING' ? { ...state, phase: 'BROWSING' } : state
  }

  if (action.type === 'SENT_FINISHED') {
    return state.phase === 'SENT' ? { ...state, phase: 'BROWSING', sentAt: null } : state
  }

  if (action.type === 'SET_HIGHLIGHT') {
    if (state.phase !== 'BROWSING') return state
    const index = Math.min(3, Math.max(0, Math.round(action.index)))
    return { ...state, page: action.page === 1 ? 1 : 0, selectedIndex: index }
  }

  if (state.phase === 'SENT') return state

  if (state.phase === 'CONFIRMING') {
    if (action.gesture === 'BLINK') {
      return { ...state, phase: 'SENT', sentAt: action.time ?? Date.now() }
    }
    if (action.gesture === 'UP') return { ...state, phase: 'BROWSING' }
    return state
  }

  switch (action.gesture) {
    case 'RIGHT':
      return { ...state, selectedIndex: (state.selectedIndex + 1) % 4 }
    case 'LEFT':
      return { ...state, selectedIndex: (state.selectedIndex + 3) % 4 }
    case 'UP':
      return { ...state, page: state.page === 0 ? 1 : 0, selectedIndex: 0 }
    case 'BLINK':
      return { ...state, phase: 'CONFIRMING' }
  }
}
