import type { PatientLanguage } from './tiles'

const speechLocales: Record<PatientLanguage, string> = {
  en: 'en-GB',
  ms: 'ms-MY',
  zh: 'zh-CN',
  ta: 'ta-IN',
}

export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

// Chrome loads voices in the background; calling this early (on page load)
// makes sure the right language voice is ready for the first message.
export function primeVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  window.speechSynthesis.getVoices()
  window.speechSynthesis.addEventListener?.('voiceschanged', () => window.speechSynthesis.getVoices(), { once: true })
}

// Local voices are preferred so the tablet can speak without an internet connection.
// If the tablet has no voice for the chosen language, we speak `fallbackText`
// (the English sentence) instead of reading Malay/Chinese/Tamil with an English voice.
export function speakMessage(
  text: string,
  language: PatientLanguage,
  repeat = false,
  onEnd?: () => void,
  fallbackText?: string,
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.()
    return
  }

  const synth = window.speechSynthesis
  synth.cancel()

  try {
    const voices = synth.getVoices()
    const locale = speechLocales[language].toLowerCase()
    const wantedLanguageVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith(locale.slice(0, 2)))
    const preferredVoice = wantedLanguageVoices.find((voice) => voice.localService)
      ?? wantedLanguageVoices[0]
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en') && voice.localService)
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en'))

    const hasLanguageVoice = wantedLanguageVoices.length > 0
    const spokenText = hasLanguageVoice || !fallbackText ? text : fallbackText

    const speakOnce = (remaining: number) => {
      const utterance = new SpeechSynthesisUtterance(spokenText)
      utterance.lang = preferredVoice?.lang ?? (hasLanguageVoice ? speechLocales[language] : 'en-GB')
      utterance.rate = 0.9
      if (preferredVoice) utterance.voice = preferredVoice
      utterance.onend = () => {
        if (remaining > 1) speakOnce(remaining - 1)
        else onEnd?.()
      }
      utterance.onerror = () => onEnd?.()
      synth.speak(utterance)
    }

    speakOnce(repeat ? 2 : 1)
  } catch {
    onEnd?.()
  }
}
