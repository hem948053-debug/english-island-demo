import { useState } from 'react'
import type { AppData } from '../../types/app'
import type { Word } from '../../types/content'
import type { Skill } from '../../types/progress'
import { SKILLS } from '../../services/learningEngine/skillEvidence'
import { resolveLearningPolicy, validLearningPolicy } from '../../services/learningEngine/learningPolicy'
import { learningStage } from '../../services/learningEngine/masteryEngine'
import { skillLabels } from '../../services/learningEngine/sessionSummary'
import { localDate } from '../../services/dateService'

export function LearningPolicyPanel({ data, word, save }: { data: AppData; word: Word; save: (transform: (data: AppData) => AppData) => boolean }) {
  const policy = resolveLearningPolicy(data, word)
  const [required, setRequired] = useState<Skill[]>(policy.required)
  const [reasons, setReasons] = useState<Partial<Record<Skill, string>>>(policy.exemptions)
  const [rationale, setRationale] = useState(word.learningPolicy?.rationale ?? '')
  const [error, setError] = useState('')
  const labels = { 'not-applicable': '不适用', 'content-gap': '教材待补充', tested: '已有受测证据', 'legacy-unknown': '旧记录待核实', untested: '必需 / 待测' }
  function apply() {
    const nextPolicy = { requiredSkills: required, exemptions: Object.fromEntries(SKILLS.filter(skill => !required.includes(skill)).map(skill => [skill, reasons[skill] ?? ''])), rationale, confirmedAt: new Date().toISOString() }
    if (!validLearningPolicy(nextPolicy)) { setError('至少保留一项必需能力，填写教学依据，并为每项不适用能力填写课程原因。'); return }
    save(current => {
      const next = structuredClone(current)
      const target = next.words.find(item => item.id === word.id)!
      target.learningPolicy = nextPolicy
      const progress = next.wordProgress[word.id]
      if (progress) { progress.stage = learningStage(progress, localDate(), target, resolveLearningPolicy(next, target).gaps); if (progress.stage !== 'mastered') progress.mastery = Math.min(progress.mastery, 4.99) }
      return next
    })
    setError('')
  }
  return <details className="editor-panel"><summary>{word.english} · 教学要求{policy.gaps.length > 0 ? '（有内容缺口）' : ''}</summary>
    <p>{policy.rationale}。调整要求不补能力分，不改教材原文、历史或复习阶梯。</p>
    {SKILLS.map(skill => <div key={skill}><p>{skillLabels[skill]}：{labels[policy.states[skill]]} · 可用题型：{policy.availableBySkill[skill].join(' / ') || '暂无'}</p>
      <label><input type="checkbox" checked={required.includes(skill)} onChange={event => setRequired(event.target.checked ? [...required, skill] : required.filter(item => item !== skill))} />课程要求此能力</label>
      {!required.includes(skill) && <label>不适用的课程原因<input value={reasons[skill] ?? ''} onChange={event => setReasons({ ...reasons, [skill]: event.target.value })} /></label>}
    </div>)}
    <label>教材教学目标依据<input value={rationale} onChange={event => setRationale(event.target.value)} placeholder="请根据实际课程目标填写" /></label>
    <button onClick={apply}>确认以上教学要求</button>{error && <p role="alert">{error}</p>}
  </details>
}
