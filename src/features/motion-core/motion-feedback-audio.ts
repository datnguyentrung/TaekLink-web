export function playMotionSuccessTone(context: AudioContext, volume = 1): void {
  const level = volume * 0.07
  if (level <= 0 || context.state !== 'running') return

  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.frequency.value = 780
  const now = context.currentTime
  gain.gain.value = level
  gain.gain.exponentialRampToValueAtTime(Math.min(0.001, level), now + 0.14)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.15)
}
