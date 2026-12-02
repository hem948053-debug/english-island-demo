import type { UserSettings } from '../types/settings'
import type { Word } from '../types/content'
import type { AudioEvidence } from '../types/learning'
import { mediaService } from './mediaService'
import { appPlatform, type PronunciationPurpose } from './appPlatform'

let playbackId = 0
let stopActive: (() => void) | undefined
export interface PlaybackOptions { purpose?: PronunciationPurpose; mode?: AudioEvidence['mode']; onState?: (evidence: AudioEvidence) => void }
export class AudioPlaybackError extends Error {
  constructor(public evidence: AudioEvidence) { super(evidence.reason ?? '暂时无法播放声音') }
}
export function cancelSpeech(): void {
  playbackId++
  stopActive?.(); stopActive = undefined
  appPlatform().audio?.stop()
  try { if (typeof window !== 'undefined') window.speechSynthesis?.cancel?.() } catch { /* Incomplete mobile APIs. */ }
}

function startPlayback(text: string, rate: number, options: PlaybackOptions) {
  cancelSpeech()
  const own = playbackId
  let event: AudioEvidence = { id: crypto.randomUUID(), text, rate, mode: options.mode ?? 'manual', status: 'attempted', attemptedAt: new Date().toISOString() }
  const emit = (patch: Partial<AudioEvidence>) => { event = { ...event, ...patch }; options.onState?.({ ...event }); return event }
  emit({})
  return {
    current: () => own === playbackId,
    started(source: AudioEvidence['source']) { if (own === playbackId) emit({ status: 'started', source, startedAt: new Date().toISOString() }) },
    finish(status: AudioEvidence['status'], reason?: string) { return emit({ status, reason, completedAt: status === 'completed' ? new Date().toISOString() : undefined }) },
    hasStarted: () => !!event.startedAt,
  }
}
type Playback = ReturnType<typeof startPlayback>

async function run(text: string, settings: UserSettings, rate: number, options: PlaybackOptions, recordingId?: string): Promise<AudioEvidence> {
  const playback = startPlayback(text, rate, options)
  if (!settings.soundEnabled) return playback.finish('muted', '声音已关闭；可打开声音后重播')
  try {
    const driver = appPlatform().audio
    if (driver) {
      const recording = recordingId ? await mediaService.get(recordingId) : undefined
      if (!playback.current()) return playback.finish('cancelled')
      if (recordingId && !recording) throw new Error('教材录音缺失，请重新添加录音或联系家长')
      const status = await driver.play({ text, rate, purpose: options.purpose, recording, started: () => playback.started('recording') })
      if (!playback.current()) return playback.finish('cancelled')
      if (status === 'completed' && !playback.hasStarted()) throw new Error('声音未实际开始，请重播')
      return playback.finish(status)
    }
    if (recordingId) {
      const blob = await mediaService.get(recordingId)
      if (!playback.current()) return playback.finish('cancelled')
      // A missing explicitly assigned recording is reported; never claim it was heard.
      if (!blob) throw new Error('教材录音缺失，请重新添加录音或联系家长')
      const url = URL.createObjectURL(blob)
      try { const status = await playRecording(url, rate / 0.85, playback); return playback.finish(status) }
      finally { URL.revokeObjectURL(url) }
    }
    if (!playback.current()) return playback.finish('cancelled')
    if (typeof window.speechSynthesis?.speak !== 'function' || typeof SpeechSynthesisUtterance !== 'function') throw new Error('当前浏览器无法朗读这个内容，请用 Chrome 或 Edge 打开。')
    let voices = window.speechSynthesis.getVoices?.() ?? []
    if (!voices.length && window.speechSynthesis.addEventListener) {
      await new Promise<void>(resolve => {
        const done = () => { clearTimeout(timer); window.speechSynthesis.removeEventListener('voiceschanged', done); resolve() }
        const timer = setTimeout(done, 1000)
        window.speechSynthesis.addEventListener('voiceschanged', done, { once: true })
      })
      voices = window.speechSynthesis.getVoices?.() ?? []
    }
    if (!playback.current()) return playback.finish('cancelled')
    const voice = voices.find(item => item.lang.toLowerCase().startsWith('en-us')) ?? voices.find(item => item.lang.toLowerCase().startsWith('en'))
    if (!voice) throw new Error('没有可用的英文声音，请稍后重播或安装英文语音')
    return playback.finish(await speakText(text, voice, rate, playback))
  } catch (cause) {
    if (!playback.current()) return playback.finish('cancelled')
    const evidence = playback.finish('failed', cause instanceof Error ? cause.message : '暂时无法播放声音')
    throw new AudioPlaybackError(evidence)
  }
}
export const playWord = (word: Word, settings: UserSettings, options: PlaybackOptions = {}): Promise<AudioEvidence> => run(word.english, settings, settings.ttsRate, { ...options, purpose: 'word' }, word.audioMediaId)
export const playText = (text: string, settings: UserSettings, rate = settings.ttsRate, options: PlaybackOptions = {}): Promise<AudioEvidence> => run(text, settings, rate, options)
export async function playWordThenSentence(word: Word, sentence: string, settings: UserSettings, shouldContinue: () => boolean): Promise<void> {
  const wordPlayback = playWord(word, settings, { mode: 'auto' })
  const own = playbackId
  const result = await wordPlayback
  if (result.status !== 'completed' || own !== playbackId || !shouldContinue()) return
  await new Promise<void>(resolve => window.setTimeout(resolve, 600))
  if (own === playbackId && shouldContinue()) await playText(sentence, settings, settings.ttsRate, { mode: 'auto' })
}

function speakText(text: string, voice: SpeechSynthesisVoice, rate: number, playback: Playback): Promise<'completed' | 'cancelled'> {
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = rate
    let started = false, settled = false
    const done = (status: 'completed' | 'cancelled', error?: string) => {
      if (settled) return
      settled = true; window.clearTimeout(timeout)
      utterance.onstart = null; utterance.onend = null; utterance.onerror = null
      if (stopActive === stop) stopActive = undefined
      if (error) { reject(new Error(error)); try { window.speechSynthesis.cancel() } catch { /* already failed */ } }
      else resolve(status)
    }
    const stop = () => done('cancelled')
    const timeout = window.setTimeout(() => done('cancelled', '声音未完成，请重播'), 15000)
    utterance.onstart = () => { started = true; playback.started('tts') }
    utterance.onend = () => done('completed', started ? undefined : '声音未实际开始，请重播')
    utterance.onerror = () => done('cancelled', '声音播放失败或权限被拒绝，请点击重播')
    stopActive = stop
    try { window.speechSynthesis.speak(utterance) } catch { done('cancelled', '暂时无法播放声音') }
  })
}
function playRecording(url: string, rate: number, playback: Playback): Promise<'completed' | 'cancelled'> {
  return new Promise((resolve, reject) => {
    const audio = new Audio(url)
    audio.playbackRate = Math.min(2, Math.max(0.5, rate))
    let started = false, settled = false
    const cleanup = () => {
      window.clearTimeout(timeout)
      audio.removeEventListener('playing', start); audio.removeEventListener('ended', finish); audio.removeEventListener('error', fail)
      if (stopActive === stop) stopActive = undefined
    }
    const done = (status: 'completed' | 'cancelled', error?: string) => {
      if (settled) return
      settled = true; cleanup(); audio.pause()
      if (error) reject(new Error(error)); else resolve(status)
    }
    const start = () => { started = true; playback.started('recording') }
    const finish = () => done('completed', started ? undefined : '录音未实际开始，请重播')
    const fail = () => done('cancelled', '录音无法播放，请重播')
    const stop = () => done('cancelled')
    const timeout = window.setTimeout(fail, 15000)
    stopActive = stop
    audio.addEventListener('playing', start); audio.addEventListener('ended', finish); audio.addEventListener('error', fail)
    try { audio.play().catch(fail) } catch { fail() }
  })
}
