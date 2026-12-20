// Generate alert tones locally; no audio files or network requests are used.
export async function playAlertSound(urgent: boolean): Promise<void> {
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) return

  try {
    const context = new AudioContextClass()
    await context.resume()
    const baseTime = context.currentTime + 0.03
    const repetitions = urgent ? 3 : 1
    const notes = urgent ? [660, 880, 1100] : [740, 740]
    const beepDuration = 0.13
    const gap = 0.11
    const repeatGap = 0.32

    for (let repeat = 0; repeat < repetitions; repeat += 1) {
      notes.forEach((frequency, index) => {
        const start = baseTime + repeat * (notes.length * (beepDuration + gap) + repeatGap) + index * (beepDuration + gap)
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.value = frequency
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + beepDuration)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.start(start)
        oscillator.stop(start + beepDuration + 0.01)
      })
    }

    window.setTimeout(() => void context.close().catch(() => undefined), urgent ? 2300 : 700)
  } catch {
    // Sound is an enhancement. A browser audio restriction must not stop requests.
  }
}
