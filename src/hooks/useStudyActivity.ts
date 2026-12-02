import { useEffect, useRef } from 'react'
import { useGameStore } from '../store/useGameStore'
import { recordStudySeconds } from '../services/learningEngine/studyAnalytics'

export function useStudyActivity(sessionId?: string) {
  const flushRef = useRef<() => void>(() => {})
  useEffect(() => {
    if (!sessionId) { flushRef.current = () => {}; return }
    const initial = useGameStore.getState()
    if (initial.data?.activeSession?.id === sessionId && initial.data.activeSession.studySeconds === undefined) {
      try { initial.updateData(data => recordStudySeconds(data, 0)) } catch { /* Store retains pending candidate and displays persistent save status. */ }
    }
    let last = performance.now()
    let lastInteraction = last
    let visible = !document.hidden && document.hasFocus()
    const flush = () => {
      const now = performance.now()
      const elapsed = (now - last) / 1000
      const seconds = Math.min(elapsed, Math.max(0, (lastInteraction + 90000 - last) / 1000))
      last = now
      if (!visible || elapsed > 30 || seconds < 0.1) return
      const state = useGameStore.getState()
      if (state.data?.activeSession?.id !== sessionId) return
      if (state.pendingData) return
      try { state.updateData(data => recordStudySeconds(data, seconds)) } catch { /* Store retains pending candidate and displays persistent save status. */ }
    }
    flushRef.current = flush
    const interact = () => { flush(); lastInteraction = performance.now() }
    const visibility = (event: Event) => { flush(); visible = event.type !== 'blur' && !document.hidden && document.hasFocus(); last = performance.now(); if (visible) lastInteraction = last }
    const timer = window.setInterval(flush, 15000)
    window.addEventListener('pointerdown', interact)
    window.addEventListener('keydown', interact)
    window.addEventListener('focus', visibility)
    window.addEventListener('blur', visibility)
    document.addEventListener('visibilitychange', visibility)
    return () => { flush(); clearInterval(timer); flushRef.current = () => {}; window.removeEventListener('pointerdown', interact); window.removeEventListener('keydown', interact); window.removeEventListener('focus', visibility); window.removeEventListener('blur', visibility); document.removeEventListener('visibilitychange', visibility) }
  }, [sessionId])
  return () => flushRef.current()
}
