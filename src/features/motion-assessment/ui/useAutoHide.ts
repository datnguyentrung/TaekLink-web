import { useEffect, useRef, useState } from 'react'

const HIDE_AFTER = 3000

/**
 * Buttons over a running picture, as in a film player: they leave after three seconds, and a tap brings them back or
 * sends them away. While `hold` is true they stay.
 */
export function useAutoHide(enabled: boolean, hold: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(true)
  /** Changes on every use of the buttons, which starts the three seconds again. */
  const [beat, setBeat] = useState(0)
  /** When a moving mouse last brought the buttons back. */
  const movedAt = useRef(0)
  const hiding = enabled && !hold
  const [wasHiding, setWasHiding] = useState(hiding)
  // Start from visible each time hiding becomes possible or stops.
  if (wasHiding !== hiding) {
    setWasHiding(hiding)
    setShown(true)
  }
  const visible = !hiding || shown

  useEffect(() => {
    if (!hiding || !shown) return
    const id = window.setTimeout(() => {
      // Someone is on a button with the keyboard.
      if (ref.current?.querySelector(':focus-visible')) setBeat((n) => n + 1)
      else setShown(false)
    }, HIDE_AFTER)
    return () => window.clearTimeout(id)
  }, [hiding, shown, beat])

  useEffect(() => {
    if (visible) return
    // Space must restart the round, not press a button nobody can see.
    const focused = document.activeElement
    if (focused instanceof HTMLElement && ref.current?.contains(focused)) focused.blur()

    const hiddenAt = performance.now()
    const onMove = (e: PointerEvent) => {
      // A finger taps; and the mouse that just sent the buttons away may still be moving.
      if (e.pointerType !== 'mouse' || performance.now() - hiddenAt <= 400) return
      movedAt.current = performance.now()
      setShown(true)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      e.preventDefault()
      setShown(true)
      requestAnimationFrame(() => ref.current?.querySelector('button')?.focus())
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('keydown', onKey)
    }
  }, [visible])

  return {
    ref,
    visible,
    toggle: () => {
      // A click that ends the very movement which showed them must not send them straight back.
      if (hiding && performance.now() - movedAt.current > 300) setShown((was) => !was)
    },
    touch: () => setBeat((n) => n + 1),
  }
}
