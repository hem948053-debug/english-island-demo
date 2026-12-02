import { afterEach, describe, expect, it, vi } from 'vitest'
import { playText, cancelSpeech } from './audioService'
import { createInitialData } from '../data/demoCourse'
import type { AudioEvidence } from '../types/learning'
afterEach(() => { cancelSpeech(); vi.unstubAllGlobals(); vi.useRealTimers() })
const settings = createInitialData().settings
function tts(start = true, end = true, voices = [{ lang: 'en-US' }]) {
  let current: { onstart?: () => void; onend?: () => void; onerror?: () => void } | undefined
  class Utterance { lang = ''; rate = 1; voice: unknown; onstart?: () => void; onend?: () => void; onerror?: () => void; constructor(public text: string) {} }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  vi.stubGlobal('window', { setTimeout, clearTimeout, speechSynthesis: { getVoices: () => voices, cancel: () => {}, speak: (value: Utterance) => {
    current = value; queueMicrotask(() => { if (start) value.onstart?.(); if (end) value.onend?.() })
  } } })
  return () => current
}
describe('real playback outcomes rather than Promise resolution', () => {
  it('emits attempted, actual start and completion', async () => {
    tts(); const states: AudioEvidence[] = []
    const result = await playText('Synthetic phrase.', settings, 0.68, { mode: 'slow', onState: state => states.push(state) })
    expect(states.map(state => state.status)).toEqual(['attempted', 'started', 'completed'])
    expect(result).toMatchObject({ status: 'completed', mode: 'slow', source: 'tts', rate: 0.68 })
    expect(result.startedAt).toBeDefined(); expect(result.completedAt).toBeDefined()
  })
  it('returns cancellation separately and ignores late end events', async () => {
    const current = tts(true, false); const states: string[] = []
    const pending = playText('Synthetic phrase.', settings, 0.85, { onState: event => states.push(event.status) })
    await Promise.resolve(); cancelSpeech()
    const result = await pending
    current()?.onend?.()
    expect(result.status).toBe('cancelled'); expect(result.completedAt).toBeUndefined()
    expect(states).toEqual(['attempted', 'started', 'cancelled'])
  })
  it('does not interpret end without actual start as a valid completion', async () => {
    tts(false, true)
    await expect(playText('Synthetic phrase.', settings)).rejects.toMatchObject({ evidence: { status: 'failed' } })
  })
  it('reports muted and no-English-voice as non evidence', async () => {
    tts(true, true, [])
    expect((await playText('Synthetic phrase.', { ...settings, soundEnabled: false })).status).toBe('muted')
    await expect(playText('Synthetic phrase.', settings)).rejects.toThrow('英文声音')
  })
  it('reports permission denial and does not complete', async () => {
    const current = tts(false, false)
    const pending = playText('Synthetic phrase.', settings)
    current()?.onerror?.()
    await expect(pending).rejects.toMatchObject({ evidence: { status: 'failed', completedAt: undefined } })
  })
  it('reports 404 recording plus unavailable TTS, rather than inventing audio evidence', async () => {
    class MissingAudio { playbackRate = 1; addEventListener() {}; removeEventListener() {}; pause() {}; play() { return Promise.reject(new Error('404')) } }
    vi.stubGlobal('Audio', MissingAudio); vi.stubGlobal('window', { setTimeout, clearTimeout })
    const states: string[] = []
    await expect(playText('cat', settings, 0.85, { onState: state => states.push(state.status) })).rejects.toMatchObject({ evidence: { status: 'failed' } })
    expect(states).toEqual(['attempted', 'failed'])
  })
})
