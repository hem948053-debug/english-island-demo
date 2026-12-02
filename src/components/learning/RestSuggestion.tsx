import { useState } from 'react'

export function RestSuggestion({ onContinue, busy = false }: { onContinue: () => void; busy?: boolean }) {
  const [resting, setResting] = useState(false)
  return <section className="learning-rest" aria-label="休息提醒">
    <p>{resting ? '看看远处，放松一下眼睛，准备好了再回来～' : '今天已经学很久啦，休息一下眼睛吧～'}</p>
    {!resting && <button className="island-primary study-primary" onClick={() => setResting(true)}>休息一下</button>}
    <button className="session-secondary" disabled={busy} onClick={onContinue}>{busy ? '准备学习中…' : resting ? '我准备好啦，继续学习' : '我还想继续'}</button>
  </section>
}
