import helloExample from '../../data/helloTextbook.json'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { AppData } from '../../types/app'
import type { Course, SentencePattern, Unit, UnitTheme, Word, WordType } from '../../types/content'
import { useGameStore } from '../../store/useGameStore'
import { mediaService } from '../../services/mediaService'
import { buildLessonOutlines } from '../../services/lessonService'
import { BackupPanel, DeveloperPanel } from './BackupPanel'
import { contentIssues, acknowledgeThemeWarnings } from '../../services/learningEngine/contentValidator'
import { Image as ImageIcon } from 'lucide-react'
import { TextbookMediaLibrary, TextbookTableImporter } from './TextbookTools'
import { FamilyTestPanel } from './FamilyTestPanel'
import { LearningPolicyPanel } from './LearningPolicyPanel'
import {
  activateCourse, addPattern, addWords, createCourse, createUnit, deleteCourse, deletePattern,
  deleteUnit, deleteWord, editCourse, editPattern, editUnit, editWord, importCourse, moveUnit,
  moveWord, parseBulkWords, parseCourseImport, type CourseImport,
} from '../../services/contentService'

const themes: Array<[UnitTheme, string]> = [
  ['animals', '动物'], ['school', '学校'], ['home', '家庭'], ['food', '食物'], ['colors', '颜色'],
  ['forest', '森林'], ['beach', '沙滩'], ['travel', '旅行'], ['custom', '自定义'],
]
const wordTypes: Array<[WordType, string]> = [['noun', '普通名词'], ['animal', '动物'], ['food', '食物'], ['person', '家庭成员'], ['school', '学习用品'], ['color', '颜色'], ['number', '数字'], ['verb', '动词'], ['adjective', '形容词'], ['other', '其他']]

type Run = (operation: (data: AppData) => AppData, success?: string) => boolean

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="admin-section"><h2>{title}</h2>{children}</section>
}

function CourseEditor({ course, run }: { course: Course; run: Run }) {
  const [title, setTitle] = useState(course.title)
  const [description, setDescription] = useState(course.description ?? '')
  useEffect(() => { setTitle(course.title); setDescription(course.description ?? '') }, [course.id, course.title, course.description])
  return <form className="compact-form" onSubmit={event => { event.preventDefault(); run(data => editCourse(data, course.id, title, description), '课程已保存') }}>
    <label>课程名称<input value={title} onChange={event => setTitle(event.target.value)} required /></label>
    <label>说明（可选）<input value={description} onChange={event => setDescription(event.target.value)} /></label>
    <button type="submit">保存课程信息</button>
  </form>
}

function UnitEditor({ unit, run }: { unit: Unit; run: Run }) {
  const [title, setTitle] = useState(unit.title)
  const [theme, setTheme] = useState(unit.theme)
  const [status, setStatus] = useState(unit.status)
  const [objectives, setObjectives] = useState(unit.learningObjectives.join('\n'))
  useEffect(() => { setTitle(unit.title); setTheme(unit.theme); setStatus(unit.status); setObjectives(unit.learningObjectives.join('\n')) }, [unit.id, unit.title, unit.theme, unit.status, unit.learningObjectives])
  return <form className="compact-form" onSubmit={event => { event.preventDefault(); run(data => editUnit(data, unit.id, title, theme, status, objectives.split(/\r?\n/)), '单元已保存') }}>
    <label>单元名称<input value={title} onChange={event => setTitle(event.target.value)} required /></label>
    <div className="form-row"><label>主题<select value={theme} onChange={event => setTheme(event.target.value as UnitTheme)}>{themes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>状态<select value={status} onChange={event => setStatus(event.target.value as Unit['status'])}><option value="draft">草稿</option><option value="ready">可学习</option></select></label></div>
    <label>学习目标（每行一条）<textarea value={objectives} onChange={event => setObjectives(event.target.value)} rows={3} /></label>
    <button type="submit">保存单元信息</button>
  </form>
}

function MediaThumb({ mediaId, alt }: { mediaId?: string; alt: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!mediaId) { setUrl(undefined); return }
    let active = true
    let current: string | undefined
    mediaService.get(mediaId).then(blob => { if (blob && active) { current = URL.createObjectURL(blob); setUrl(current) } }).catch(() => { if (active) setUrl(undefined) })
    return () => { active = false; if (current) URL.revokeObjectURL(current) }
  }, [mediaId])
  return url ? <img className="media-thumb" src={url} alt={alt} onError={() => setUrl(undefined)} /> : <span className="media-placeholder" aria-hidden="true"><ImageIcon size={24} /></span>
}

function WordEditor({ unitId, word, run, done }: { unitId: string; word?: Word; run: Run; done: () => void }) {
  const [english, setEnglish] = useState(word?.english ?? '')
  const [chinese, setChinese] = useState(word?.chinese ?? '')
  const [phonetic, setPhonetic] = useState(word?.phonetic ?? '')
  const [example, setExample] = useState(word?.exampleSource === 'auto' ? '' : word?.example ?? '')
  const [exampleChinese, setExampleChinese] = useState(word?.exampleSource === 'auto' ? '' : word?.exampleChinese ?? '')
  const [wordType, setWordType] = useState<WordType | ''>(word?.wordType ?? '')
  const [file, setFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedMediaId, setSelectedMediaId] = useState(word?.imageMediaId)
  const [availableMedia, setAvailableMedia] = useState<string[]>([])
  const [removeImage, setRemoveImage] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { mediaService.list().then(setAvailableMedia).catch(() => setAvailableMedia([])) }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const imageMediaId = file ? await mediaService.save(file) : removeImage ? undefined : selectedMediaId
      const input = { english, chinese, phonetic, example, exampleChinese, imageMediaId, wordType: wordType || undefined }
      const saved = run(data => word ? editWord(data, word.id, input) : addWords(data, unitId, [input]), word ? '单词已更新' : '单词已添加')
      if (saved) done()
      if (!saved && file && imageMediaId && !useGameStore.getState().pendingData) await mediaService.remove(imageMediaId)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '图片保存失败') }
    finally { setBusy(false) }
  }

  return <form className="compact-form editor-panel" onSubmit={submit}>
    <h3>{word ? '编辑单词' : '添加单词'}</h3>
    <div className="form-row"><label>英文<input value={english} onChange={event => setEnglish(event.target.value)} required /></label><label>中文<input value={chinese} onChange={event => setChinese(event.target.value)} required /></label></div>
    <label>音标（可选）<input value={phonetic} onChange={event => setPhonetic(event.target.value)} /></label>
    <label>单词类型（可选，留空按单元主题判断）<select value={wordType} onChange={event => setWordType(event.target.value as WordType | '')}><option value="">自动判断</option>{wordTypes.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    <label>教材例句（可选，填写后优先使用）<input value={example} onChange={event => setExample(event.target.value)} /></label>
    <label>例句中文（可选）<input value={exampleChinese} onChange={event => setExampleChinese(event.target.value)} /></label>
    <label>配图（可选，8 MB 以内）<input ref={fileInputRef} type="file" accept="image/*" onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
    {availableMedia.length > 0 && <div><span className="media-library-label">选择已上传的图片</span><div className="media-library">{availableMedia.map(mediaId => <button type="button" key={mediaId} className={selectedMediaId === mediaId && !removeImage ? 'selected' : ''} aria-label={`选择图片 ${mediaId.slice(0, 8)}`} onClick={() => { setSelectedMediaId(mediaId); setRemoveImage(false); setFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}><MediaThumb mediaId={mediaId} alt="已上传的教材图片" /></button>)}</div></div>}
    {word?.imageMediaId && !file && <label className="inline-check"><input type="checkbox" checked={removeImage} onChange={event => setRemoveImage(event.target.checked)} />移除原配图</label>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><button type="button" className="secondary" onClick={done}>取消</button><button type="submit" disabled={busy}>{busy ? '保存中…' : '保存单词'}</button></div>
  </form>
}

function PatternEditor({ unitId, pattern, run, done }: { unitId: string; pattern?: SentencePattern; run: Run; done: () => void }) {
  const [template, setTemplate] = useState(pattern?.template ?? '')
  const [chinese, setChinese] = useState(pattern?.chinese ?? '')
  const [examples, setExamples] = useState(pattern?.examples.join('\n') ?? '')
  const [compatibleTypes, setCompatibleTypes] = useState<WordType[]>(pattern?.compatibleWordTypes ?? [])
  const [difficulty, setDifficulty] = useState(pattern?.difficulty ?? 1)
  return <form className="compact-form editor-panel" onSubmit={event => {
    event.preventDefault()
    const input = { template, chinese, examples: examples.split(/\r?\n/).map(item => item.trim()).filter(Boolean), compatibleWordTypes: compatibleTypes, difficulty }
    if (run(data => pattern ? editPattern(data, pattern.id, input) : addPattern(data, unitId, input), '句型已保存')) done()
  }}>
    <h3>{pattern ? '编辑句型' : '添加句型'}</h3>
    <label>句型模板<input value={template} onChange={event => setTemplate(event.target.value)} placeholder="I like ___." required /></label>
    <label>中文提示（可选）<input value={chinese} onChange={event => setChinese(event.target.value)} /></label>
    <label>例句（每行一句）<textarea value={examples} onChange={event => setExamples(event.target.value)} rows={3} /></label>
    <label>难度<select value={difficulty} onChange={event => setDifficulty(Number(event.target.value))}>{[1,2,3,4,5].map(level => <option key={level} value={level}>{level}</option>)}</select></label>
    <fieldset className="pattern-types"><legend>兼容单词类型（全不选表示不限制）</legend>{wordTypes.map(([type, label]) => <button type="button" key={type} aria-pressed={compatibleTypes.includes(type)} onClick={() => setCompatibleTypes(current => current.includes(type) ? current.filter(item => item !== type) : [...current, type])}>{label}</button>)}</fieldset>
    <div className="form-actions"><button type="button" className="secondary" onClick={done}>取消</button><button type="submit">保存句型</button></div>
  </form>
}

function BulkImporter({ unitId, run }: { unitId: string; run: Run }) {
  const [raw, setRaw] = useState('')
  const [preview, setPreview] = useState<ReturnType<typeof parseBulkWords> | null>(null)
  const [error, setError] = useState('')
  return <div className="editor-panel">
    <h3>批量粘贴单词</h3><p>每行一个单词，用 TAB 或 | 分隔：英文、中文、音标、例句。</p>
    <textarea value={raw} onChange={event => { setRaw(event.target.value); setPreview(null); setError('') }} rows={5} placeholder={'cat | 猫 | /kæt/ | This is a cat.\ndog | 狗 | /dɒɡ/ | This is a dog.'} />
    <button type="button" onClick={() => { try { setPreview(parseBulkWords(raw)); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : '解析失败') } }}>预览导入</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {preview && <div className="import-preview"><h4>导入预览 · {preview.length} 个单词</h4>
      {preview.map((word, index) => <div className="preview-row" key={index}><strong>{word.english}</strong><span>{word.chinese}</span><small>{word.phonetic} {word.example}</small></div>)}
      <button type="button" onClick={() => { if (run(data => addWords(data, unitId, preview), `已导入 ${preview.length} 个单词`)) { setRaw(''); setPreview(null) } }}>确认保存</button>
    </div>}
  </div>
}

function JsonImporter({ run, data }: { run: Run; data: AppData }) {
  const [raw, setRaw] = useState('')
  const [preview, setPreview] = useState<CourseImport | null>(null)
  const [error, setError] = useState('')
  const [sameTitle, setSameTitle] = useState(false)
  const titleExists = !!preview && data.courses.some(course => course.title.trim().toLowerCase() === preview.course.title.trim().toLowerCase())
  return <Section title="JSON 导入课程">
    <p>粘贴包含 course 和 units 的 JSON。先校验与预览，确认后创建新课程，不覆盖现有教材。</p>
    <button type="button" onClick={() => {
      setRaw(JSON.stringify(helloExample, null, 2)); setPreview(null); setError(''); setSameTitle(false)
    }}>载入原创 Hello 示例课程</button>
    <pre className="example-code">{'{\n  "course": { "title": "三年级英语上册" },\n  "units": [{\n    "title": "Unit 1 Animals",\n    "theme": "animals",\n    "words": [{ "english": "cat", "chinese": "猫" }],\n    "sentencePatterns": []\n  }]\n}'}</pre>
    <textarea value={raw} onChange={event => { setRaw(event.target.value); setPreview(null); setError(''); setSameTitle(false) }} rows={9} aria-label="课程 JSON" />
    <button onClick={() => { try { setPreview(parseCourseImport(raw)); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : 'JSON 校验失败') } }}>校验并预览</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {preview && <div className="import-preview"><h3>导入预览</h3><p>课程：{preview.course.title}</p><p>单元：{preview.units.length} 个 · 单词：{preview.units.reduce((sum, unit) => sum + unit.words.length, 0)} 个 · 句型：{preview.units.reduce((sum, unit) => sum + unit.sentencePatterns.length, 0)} 个</p>
      {preview.units.map((unit, index) => <div className="preview-row" key={index}><strong>{unit.title}</strong><span>{unit.words.map(word => word.english).join('、') || '无单词'}</span></div>)}
      {preview.units.map((unit, index) => unit.textbook && <p key={index}>{unit.textbook.dialogues.length} 组教材对话 · {unit.textbook.exercises.length} 道英语小岛自编练习 · 字母 {unit.textbook.letters.join('–')}；发音使用程序录音或设备朗读，非教材原版音频。</p>)}
      {titleExists && <label>发现同名课程<select aria-label="同名课程处理" value={sameTitle ? 'independent' : 'keep'} onChange={event => setSameTitle(event.target.value === 'independent')}><option value="keep">保留原教材，取消本次导入</option><option value="independent">作为独立课程导入，保留原记录</option></select></label>}
      <button disabled={titleExists && !sameTitle} onClick={() => { if (run(current => importCourse(current, preview, { allowSameTitle: sameTitle }), '课程已导入')) { setRaw(''); setPreview(null); setSameTitle(false) } }}>确认导入课程</button>
    </div>}
  </Section>
}

function ContentChecks({ data, unit, run }: { data: AppData; unit: Unit; run: Run }) {
  const [availableMedia, setAvailableMedia] = useState<string[] | null>(null)
  useEffect(() => { let active = true; mediaService.list().then(ids => { if (active) setAvailableMedia(ids) }).catch(() => { if (active) setAvailableMedia(null) }); return () => { active = false } }, [data.words])
  const issues = contentIssues(data, unit.id)
  const missingMedia = availableMedia && data.words.filter(word => word.unitId === unit.id && word.imageMediaId && !availableMedia.includes(word.imageMediaId))
  return <Section title="学习内容检查"><p>主题归属需要确认；缺图使用文字题；教材例句保持原文。</p><ul className="content-checks">{issues.map(issue => <li key={issue.key} className={issue.severity}><strong>{issue.severity === 'error' ? '需要修正' : issue.acknowledged ? '已确认' : '提示'}</strong> {issue.message}</li>)}{missingMedia && missingMedia.map(word => <li key={word.id} className="warning">{word.english} 的图片文件已找不到，学习时会改用文字题，请重新上传。</li>)}</ul>{data.words.filter(word => word.unitId === unit.id).map(word => <LearningPolicyPanel key={word.id} data={data} word={word} save={transform => run(transform, '教学要求已保存，原分数与学习记录保留')} />)}{!issues.length && !missingMedia?.length && <p>当前单元内容检查通过。</p>}{issues.some(issue => issue.code === 'theme' && !issue.acknowledged) && <button onClick={() => run(current => acknowledgeThemeWarnings(current, unit.id), '已确认这些词属于当前教材单元')}>我已核对教材，确认这些词属于本单元</button>}</Section>
}

export function ContentManagerPage() {
  const data = useGameStore(state => state.data)
  const updateData = useGameStore(state => state.updateData)
  const storageError = useGameStore(state => state.storageError)
  const [tab, setTab] = useState<'content' | 'json' | 'backup' | 'test'>('content')
  const [selectedCourseId, setSelectedCourseId] = useState<string>()
  const [selectedUnitId, setSelectedUnitId] = useState<string>()
  const [courseTitle, setCourseTitle] = useState('')
  const [courseDescription, setCourseDescription] = useState('')
  const [unitTitle, setUnitTitle] = useState('')
  const [unitTheme, setUnitTheme] = useState<UnitTheme>('animals')
  const [wordEditingId, setWordEditingId] = useState<string | null>(null)
  const [patternEditingId, setPatternEditingId] = useState<string | null>(null)
  const [showBulk, setShowBulk] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const run: Run = (operation, success = '已保存') => {
    try { updateData(operation); setMessage(success); setError(''); return true }
    catch (cause) { setError(cause instanceof Error ? cause.message : '保存失败'); setMessage(''); return false }
  }

  if (!data) return <main className="admin-shell"><Link to="/my">‹ 返回</Link><p>{storageError ? `学习数据出现问题：${storageError}` : '正在加载内容…'}</p></main>
  const course = data.courses.find(item => item.id === selectedCourseId) ?? data.courses.find(item => item.active) ?? data.courses[0]
  const unit = data.units.find(item => item.id === selectedUnitId && item.courseId === course?.id) ?? data.units.find(item => item.id === course?.unitIds[0])
  const words = unit?.wordIds.map(wordId => data.words.find(word => word.id === wordId)).filter((word): word is Word => !!word) ?? []
  const patterns = unit?.sentencePatternIds.map(patternId => data.sentencePatterns.find(pattern => pattern.id === patternId)).filter((pattern): pattern is SentencePattern => !!pattern) ?? []

  return <main className="admin-shell">
    <header className="admin-header"><Link to="/my" aria-label="退出内容管理">‹</Link><div><span>成人模式</span><h1>内容管理</h1></div></header>
    <div className="admin-banner">建议录入孩子正在学习的真实教材内容。示范课程可以停用或删除。</div>
    <div className="admin-tabs"><button className={tab === 'content' ? 'active' : ''} onClick={() => setTab('content')}>教材编辑</button><button className={tab === 'json' ? 'active' : ''} onClick={() => setTab('json')}>教材导入</button><button className={tab === 'test' ? 'active' : ''} onClick={() => setTab('test')}>家长测试</button><button className={tab === 'backup' ? 'active' : ''} onClick={() => setTab('backup')}>备份</button></div>
    {(message || error) && <p className={error ? 'admin-alert error' : 'admin-alert'} role="status">{error || message}</p>}

    {tab === 'backup' ? <><BackupPanel /><DeveloperPanel /></> : tab === 'test' ? <FamilyTestPanel data={data} run={run} /> : tab === 'json' ? <><TextbookTableImporter data={data} run={run} /><JsonImporter run={run} data={data} /></> : <>
      <Section title="课程">
        <div className="select-list">{data.courses.map(item => <button key={item.id} className={item.id === course?.id ? 'selected' : ''} onClick={() => { setSelectedCourseId(item.id); setSelectedUnitId(undefined); setWordEditingId(null); setPatternEditingId(null) }}><strong>{item.title}</strong><small>{item.active ? '正在使用' : '未启用'} · {item.unitIds.length} 单元</small></button>)}</div>
        <form className="compact-form" onSubmit={event => { event.preventDefault(); if (run(current => createCourse(current, courseTitle, courseDescription), '新课程已创建')) { setCourseTitle(''); setCourseDescription(''); setSelectedCourseId(undefined); setSelectedUnitId(undefined) } }}>
          <h3>新建课程</h3><label>课程名称<input value={courseTitle} onChange={event => setCourseTitle(event.target.value)} placeholder="三年级英语上册" required /></label>
          <label>说明（可选）<input value={courseDescription} onChange={event => setCourseDescription(event.target.value)} /></label><button type="submit">创建课程</button>
        </form>
        {course && <div className="editor-panel"><h3>当前课程</h3><CourseEditor course={course} run={run} />
          <div className="form-actions"><button className="secondary" onClick={() => run(current => activateCourse(current, course.id), '已设为当前课程')}>{course.active ? '当前使用中' : '设为当前课程'}</button>
            <button className="danger" onClick={() => { if (window.confirm(`删除「${course.title}」及其所有单元、单词和句型？`)) run(current => deleteCourse(current, course.id), '课程已删除') }}>删除课程</button></div>
        </div>}
      </Section>

      {course && <Section title="单元">
        <div className="select-list">{course.unitIds.map((unitId, index) => { const item = data.units.find(entry => entry.id === unitId)!; return <div className="select-row" key={unitId}><button className={item.id === unit?.id ? 'selected' : ''} onClick={() => { setSelectedUnitId(item.id); setWordEditingId(null); setPatternEditingId(null) }}><strong>{item.title}</strong><small>{item.status === 'ready' ? '可学习' : '草稿'} · {item.wordIds.length} 词</small></button><div className="order-buttons"><button aria-label={`上移 ${item.title}`} disabled={index === 0} onClick={() => run(current => moveUnit(current, item.id, index - 1))}>↑</button><button aria-label={`下移 ${item.title}`} disabled={index === course.unitIds.length - 1} onClick={() => run(current => moveUnit(current, item.id, index + 1))}>↓</button></div></div> })}</div>
        <form className="compact-form" onSubmit={event => { event.preventDefault(); if (run(current => createUnit(current, course.id, unitTitle, unitTheme), '新单元已创建')) { setUnitTitle(''); setSelectedUnitId(undefined) } }}>
          <h3>新建单元</h3><label>单元名称<input value={unitTitle} onChange={event => setUnitTitle(event.target.value)} placeholder="Unit 1 Animals" required /></label>
          <label>主题<select value={unitTheme} onChange={event => setUnitTheme(event.target.value as UnitTheme)}>{themes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="submit">创建单元</button>
        </form>
        {unit && <div className="editor-panel"><h3>当前单元</h3><UnitEditor unit={unit} run={run} />
          <button className="danger" onClick={() => { if (window.confirm(`删除「${unit.title}」及其所有单词和句型？`)) run(current => deleteUnit(current, unit.id), '单元已删除') }}>删除单元</button>
        </div>}
      </Section>}

      {unit && <><ContentChecks data={data} unit={unit} run={run} /><Section title={`单词 · ${unit.title}`}>
        <p>使用上下按钮调整学习顺序；每 5 个词会自动组成一课。</p>
        {buildLessonOutlines(unit).length > 0 && <div className="lesson-preview">{buildLessonOutlines(unit).map(lesson => <span key={lesson.id}>第 {lesson.order + 1} 课：{lesson.wordIds.length} 词</span>)}</div>}
        <div className="item-list">{words.map((word, index) => <div className="item-row" key={word.id}><MediaThumb mediaId={word.imageMediaId} alt={word.chinese} /><div className="item-main"><strong>{word.english}</strong><span>{word.chinese} {word.phonetic}</span></div><div className="item-actions"><button aria-label={`上移 ${word.english}`} disabled={index === 0} onClick={() => run(current => moveWord(current, word.id, index - 1))}>↑</button><button aria-label={`下移 ${word.english}`} disabled={index === words.length - 1} onClick={() => run(current => moveWord(current, word.id, index + 1))}>↓</button><button onClick={() => setWordEditingId(word.id)}>编辑</button><button className="danger-text" onClick={() => { if (window.confirm(`删除单词「${word.english}」？`)) run(current => deleteWord(current, word.id), '单词已删除') }}>删除</button></div></div>)}</div>
        {wordEditingId !== null && <WordEditor key={wordEditingId} unitId={unit.id} word={data.words.find(item => item.id === wordEditingId)} run={run} done={() => setWordEditingId(null)} />}
        <div className="form-actions"><button onClick={() => setWordEditingId('new')}>＋ 单个录入</button><button className="secondary" onClick={() => setShowBulk(!showBulk)}>批量粘贴</button></div>
        {showBulk && <BulkImporter key={unit.id} unitId={unit.id} run={run} />}
      </Section>
      <Section title="句型">
        <div className="item-list">{patterns.map(pattern => <div className="item-row" key={pattern.id}><div className="item-main"><strong>{pattern.template}</strong><span>{pattern.chinese} · {pattern.examples.length} 个例句</span></div><div className="item-actions"><button onClick={() => setPatternEditingId(pattern.id)}>编辑</button><button className="danger-text" onClick={() => { if (window.confirm(`删除句型「${pattern.template}」？`)) run(current => deletePattern(current, pattern.id), '句型已删除') }}>删除</button></div></div>)}</div>
        {patternEditingId !== null && <PatternEditor key={patternEditingId} unitId={unit.id} pattern={data.sentencePatterns.find(item => item.id === patternEditingId)} run={run} done={() => setPatternEditingId(null)} />}
        <button onClick={() => setPatternEditingId('new')}>＋ 添加句型</button>
      </Section></>}
      <TextbookMediaLibrary data={data} />
    </>}
  </main>
}
