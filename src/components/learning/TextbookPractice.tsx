import { useEffect, useState } from 'react'
import type { Unit } from '../../types/content'
import type { UserSettings } from '../../types/settings'
import { cancelSpeech, playText } from '../../services/audioService'
import { AudioButton } from './AudioButton'
import { VoyageDialog } from './VoyageDialog'

export function TextbookPractice({ unit, settings, onClose, onPractice, busy, startError }: {
  unit: Unit; settings: UserSettings; onClose: () => void; onPractice?: () => void; busy: boolean; startError: string
}) {
  const [dialogueId, setDialogueId] = useState('')
  const [audioError, setAudioError] = useState('')
  const content = unit.textbook
  useEffect(() => () => cancelSpeech(), [dialogueId])
  if (!content) return null
  const dialogue = content.dialogues.find(item => item.id === dialogueId) ?? content.dialogues[0]
  if (!dialogue) return null

  async function play(text: string, slow = false) {
    setAudioError('')
    try {
      const result = await playText(text, settings, slow ? 0.68 : settings.ttsRate)
      if (result.status === 'muted') setAudioError('声音已关闭。可在「我的」中打开。')
    } catch (cause) {
      setAudioError(cause instanceof Error ? cause.message : '录音未播放完成，请重播。')
    }
  }

  return <VoyageDialog title="对话跟读" onClose={onClose}>
    <select className="voyage-select" aria-label="教材对话情境" value={dialogue.id}
      onChange={event => { setDialogueId(event.target.value); setAudioError('') }}>
      {content.dialogues.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select>
    <div className="voyage-dialogue-actions">
      <details>
        <summary>教材提示</summary>
        <p>第 {dialogue.page} 页 · {dialogue.source === 'textbook' ? '教材原文' : '英语小岛自编练习'}</p>
        <p>{dialogue.roleHint}</p>
        <p>英语小岛配音。可与家人轮流扮演角色。</p>
      </details>
      {onPractice && <button type="button" className="session-secondary" disabled={busy}
        onClick={() => { cancelSpeech(); onPractice() }}>情境练习</button>}
    </div>
    {audioError && <p role="status" className="lesson-audio-error">{audioError}</p>}
    {startError && <p role="alert" className="storage-warning">{startError}</p>}
    <ul className="voyage-dialogue-lines">
      {dialogue.lines.map((line, index) => <li key={index}>
        <div className="voyage-dialogue-copy"><small>{line.speaker}</small><p>{line.english}</p><small>{line.chinese}</small></div>
        <div className="voyage-dialogue-audio">
          <AudioButton label={`跟读第${index + 1}句`} compact onClick={() => void play(line.english)} />
          <AudioButton label={`第${index + 1}句慢速`} compact slow onClick={() => void play(line.english, true)} />
        </div>
      </li>)}
    </ul>
  </VoyageDialog>
}
