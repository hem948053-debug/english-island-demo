import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/demoCourse'
import { cancelSpeech, playText, playWord, playWordThenSentence } from './audioService'

afterEach(() => { cancelSpeech(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('audio fallback', () => {
  it('plays a new word, waits 600 ms, then plays its sentence once', async () => {
    vi.useFakeTimers()
    const heard: string[] = []
    class Utterance {
      lang = ''
      rate = 1
      voice: unknown
      onstart?: () => void
      onend?: () => void
      onerror?: () => void
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('window', {
      setTimeout, clearTimeout,
      SpeechSynthesisUtterance: Utterance,
      speechSynthesis: { cancel: vi.fn(), getVoices: () => [{ lang: 'en-US', name: 'Synthetic English' }], speak: (item: Utterance) => { heard.push(item.text); queueMicrotask(() => { item.onstart?.(); item.onend?.() }) } },
    })
    const data = createInitialData()
    const sequence = playWordThenSentence(data.words[0], 'This is a cat.', data.settings, () => true)
    await vi.waitFor(() => expect(heard).toEqual(['cat']))
    await vi.advanceTimersByTimeAsync(599)
    expect(heard).toEqual(['cat'])
    await vi.advanceTimersByTimeAsync(1)
    await sequence
    expect(heard).toEqual(['cat', 'This is a cat.'])
    vi.useRealTimers()
  })
  it('uses the requested slow rate for sentence playback', async () => {
    const rates: number[] = []
    class Utterance {
      lang = ''
      rate = 1
      voice: unknown
      onstart?: () => void
      onend?: () => void
      onerror?: () => void
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('window', {
      setTimeout, clearTimeout,
      SpeechSynthesisUtterance: Utterance,
      speechSynthesis: { cancel: vi.fn(), getVoices: () => [{ lang: 'en-US', name: 'Synthetic English' }], speak: (item: Utterance) => { rates.push(item.rate); queueMicrotask(() => { item.onstart?.(); item.onend?.() }) } },
    })
    const settings = createInitialData().settings
    await playText('This is a cat.', settings, 0.68)
    expect(rates).toEqual([0.68])
  })
  it.each(['manual', 'cancel'])('stops the pending automatic sentence after %s playback interruption', async interruption => {
    vi.useFakeTimers()
    const heard: string[] = []
    class Utterance {
      lang = ''; rate = 1; voice: unknown
      onstart?: () => void
      onend?: () => void; onerror?: () => void
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('window', {
      setTimeout, clearTimeout, SpeechSynthesisUtterance: Utterance,
      speechSynthesis: { cancel: vi.fn(), getVoices: () => [{ lang: 'en-US', name: 'Synthetic English' }], speak: (item: Utterance) => { heard.push(item.text); queueMicrotask(() => { item.onstart?.(); item.onend?.() }) } },
    })
    const data = createInitialData()
    const sequence = playWordThenSentence(data.words[0], 'This is a cat.', data.settings, () => true)
    await vi.advanceTimersByTimeAsync(200)
    expect(heard).toEqual(['cat'])
    if (interruption === 'manual') await playText('My chosen sentence.', data.settings)
    else cancelSpeech()
    await vi.advanceTimersByTimeAsync(1000)
    await sequence
    expect(heard).toEqual(interruption === 'manual' ? ['cat', 'My chosen sentence.'] : ['cat'])
  })
  it('does not resume the automatic sentence when the word itself was cancelled', async () => {
    vi.useFakeTimers()
    const heard: string[] = []
    class Utterance { lang = ''; rate = 1; constructor(public text: string) {} }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('window', {
      setTimeout, clearTimeout, SpeechSynthesisUtterance: Utterance,
      speechSynthesis: { cancel: vi.fn(), getVoices: () => [{ lang: 'en-US', name: 'Synthetic English' }], speak: (item: Utterance) => heard.push(item.text) },
    })
    const data = createInitialData()
    const sequence = playWordThenSentence(data.words[0], 'This is a cat.', data.settings, () => true)
    cancelSpeech()
    await vi.advanceTimersByTimeAsync(1000)
    await sequence
    expect(heard).toEqual(['cat'])
  })
  it('reports unavailable speech without breaking learning data', async () => {
    vi.stubGlobal('window', {})
    const data = createInitialData()
    await expect(playWord(data.words[0], data.settings)).rejects.toThrow('当前浏览器无法朗读')
    expect(data.words[0].english).toBe('cat')
  })
})
