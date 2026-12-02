import { createInitialData } from '../data/demoCourse'
import type { AppData } from '../types/app'
import { isAppData } from '../utils/validation'
import { mediaService } from './mediaService'
import { storageService, STORAGE_KEY, type createStorageService } from './storageService'
import { migrateStorage } from './migrationService'
import { readRecoveryJournal, RECOVERY_KEY, RECOVERY_ROLLBACK_KEY, type RecoveryJournal, type RecoveryPhase } from './recoveryJournal'
export { RECOVERY_KEY, RECOVERY_ROLLBACK_KEY, type RecoveryJournal, type RecoveryPhase } from './recoveryJournal'

export interface BackupMedia { id: string; type: string; base64: string }
export interface BackupDocument { backupVersion: 1; exportedAt: string; appData: AppData; media: BackupMedia[] }

const asRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const mediaIds = (data: AppData) => [...new Set(data.words.flatMap(word => [word.imageMediaId, word.audioMediaId]).filter((id): id is string => !!id))]

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('媒体文件读取失败'))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(base64: string, type: string): Blob {
  if (!base64 || base64.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) throw new Error('媒体 Base64 无效或已截断')
  const binary = atob(base64)
  if (btoa(binary) !== base64) throw new Error('媒体 Base64 编码不规范')
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type })
}

export async function exportBackup(data: AppData): Promise<string> {
  if (!isAppData(data)) throw new Error('当前学习数据无法备份')
  const media: BackupMedia[] = []
  for (const id of mediaIds(data)) {
    const blob = await mediaService.get(id)
    if (!blob) throw new Error('有图片或音频文件缺失，暂时无法生成完整备份')
    media.push({ id, type: blob.type, base64: await blobToBase64(blob) })
  }
  const document: BackupDocument = { backupVersion: 1, exportedAt: new Date().toISOString(), appData: data, media }
  return JSON.stringify(document, null, 2)
}

export function parseBackup(raw: string): BackupDocument {
  let value: unknown
  try { value = JSON.parse(raw) as unknown } catch { throw new Error('备份 JSON 格式不正确') }
  if (asRecord(value)) value.appData = migrateStorage(value.appData)
  if (!asRecord(value) || value.backupVersion !== 1 || typeof value.exportedAt !== 'string'
    || !isAppData(value.appData) || !Array.isArray(value.media)
    || !value.media.every(item => asRecord(item) && typeof item.id === 'string' && typeof item.type === 'string' && typeof item.base64 === 'string')) throw new Error('备份文件结构不正确')
  const document = value as unknown as BackupDocument
  const included = new Set(document.media.map(item => item.id))
  if (included.size !== document.media.length || document.media.some(item => !item.id.trim())) throw new Error('备份媒体 ID 重复或为空')
  const allowed = /^(image\/(png|jpeg|webp|gif|bmp|avif|svg\+xml)|audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|webm))$/
  let total = 0
  for (const item of document.media) {
    if (!allowed.test(item.type)) throw new Error('备份媒体类型不支持')
    const limit = (item.type.startsWith('image/') ? 8 : 20) * 1024 * 1024
    if (item.base64.length > Math.ceil(limit / 3) * 4) throw new Error('备份媒体超过大小限制')
    const blob = base64ToBlob(item.base64, item.type)
    total += blob.size
    if (blob.size > limit || total > 100 * 1024 * 1024) throw new Error('备份媒体超过大小限制')
  }
  if (!mediaIds(document.appData).every(id => included.has(id))) throw new Error('备份中缺少教材图片或音频')
  for (const word of document.appData.words) {
    if (word.imageMediaId && !document.media.find(item => item.id === word.imageMediaId)?.type.startsWith('image/')
      || word.audioMediaId && !document.media.find(item => item.id === word.audioMediaId)?.type.startsWith('audio/')) throw new Error('媒体类型与教材引用不一致')
  }
  return document
}

type RestoreStorage = ReturnType<typeof createStorageService>

/** Decode without playing: a filename or MIME label alone is insufficient. */
export function validateMedia(blob: Blob): Promise<void> {
  if (blob.type.startsWith('audio/')) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('音频完整解码超时，请换用较小的 MP3 或 WAV')), 8000)
      void (async () => {
        if (typeof OfflineAudioContext !== 'function') throw new Error('此浏览器无法完整验证音频，请使用新版浏览器恢复')
        // Decode the entire file without starting audible playback; loadeddata only checks its first frame.
        const context = new OfflineAudioContext(1, 1, 44100)
        const decoded = await context.decodeAudioData(await blob.arrayBuffer())
        if (!decoded.length || !decoded.numberOfChannels || !Number.isFinite(decoded.duration)) throw new Error('音频没有有效内容')
      })().then(() => { clearTimeout(timer); resolve() }, cause => { clearTimeout(timer); reject(new Error(cause instanceof Error ? `音频验证失败：${cause.message}` : '音频无法完整解码')) })
    })
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const element = new Image()
    const finish = (error?: string) => {
      clearTimeout(timer); element.onload = null; element.onerror = null
      URL.revokeObjectURL(url); if (error) reject(new Error(error)); else resolve()
    }
    const timer = setTimeout(() => finish('媒体解码超时，请换用常见图片或音频格式'), 8000)
    element.onerror = () => finish('媒体损坏或浏览器无法解码')
    element.onload = () => finish(element.naturalWidth ? undefined : '图片没有有效尺寸')
    element.src = url
  })
}

export function createBackupRestorer(storage: RestoreStorage, media: Pick<typeof mediaService, 'restore'>, decode = validateMedia) {
  return async (input: BackupDocument, onPhase?: (phase: RecoveryPhase) => void): Promise<AppData> => {
    onPhase?.('validating')
    const document = parseBackup(JSON.stringify(input))
    const decoded = document.media.map(item => ({ ...item, blob: base64ToBlob(item.base64, item.type) }))
    for (const item of decoded) await decode(item.blob)
    storage.capture()
    // Pin a legacy single-journal checkpoint (or a commit interrupted during final bookkeeping)
    // before replacing the attempt journal. Abort on quota failure with its rollback still intact.
    const existing = recoveryStatus(storage)?.rollback
    const checkpoint = readRecoveryJournal(storage.port, RECOVERY_ROLLBACK_KEY)
    if (existing && (checkpoint?.generation !== existing.generation || checkpoint.phase === 'rolled-back' || checkpoint.previousRaw !== existing.previousRaw)) {
      storage.writeAux(RECOVERY_ROLLBACK_KEY, JSON.stringify({ ...existing, phase: 'complete' }))
    }
    const generation = crypto.randomUUID()
    const remap = new Map(document.media.map((item, index) => [item.id, `restore:${generation}:${index}`]))
    const journal: RecoveryJournal = { generation, phase: 'staging', previousRaw: storage.raw(), stagedIds: [...remap.values()] }
    const writeJournal = () => storage.writeAux(RECOVERY_KEY, JSON.stringify(journal))
    try {
      // Journal all planned IDs before the first blob; never write an original media ID.
      writeJournal(); onPhase?.('staging')
      for (const item of decoded) await media.restore(remap.get(item.id)!, item.blob)
      const candidate = structuredClone(document.appData)
      candidate.words.forEach(word => {
        if (word.imageMediaId) word.imageMediaId = remap.get(word.imageMediaId)
        if (word.audioMediaId) word.audioMediaId = remap.get(word.audioMediaId)
      })
      candidate.recoveryGeneration = generation
      journal.phase = 'committing'; writeJournal(); onPhase?.('committing')
      const saved = storage.replace(candidate)
      journal.phase = 'complete'
      try { storage.writeAux(RECOVERY_ROLLBACK_KEY, JSON.stringify(journal)) } catch { /* Committing journal + active generation remain a usable rollback point. */ }
      try { writeJournal() } catch { /* Active generation proves completion after restart. */ }
      onPhase?.('complete')
      return saved
    } catch (cause) {
      journal.phase = 'recoverable-failure'; journal.error = cause instanceof Error ? cause.message : '恢复中断'
      try { writeJournal() } catch { /* Original active data remains intact, including on quota failures. */ }
      onPhase?.('recoverable-failure'); throw cause
    }
  }
}

export const restoreBackup = (document: BackupDocument, onPhase?: (phase: RecoveryPhase) => void): Promise<AppData> =>
  storageService.exclusive(storage => createBackupRestorer(storage, mediaService)(document, onPhase))

export function recoveryStatus(storage: Pick<RestoreStorage, 'raw' | 'port'>): { journal: RecoveryJournal; committed: boolean; rollback?: RecoveryJournal; canRollback: boolean } | undefined {
  try {
    const attempt = readRecoveryJournal(storage.port, RECOVERY_KEY)
    const checkpoint = readRecoveryJournal(storage.port, RECOVERY_ROLLBACK_KEY)
    const journal = attempt ?? checkpoint
    if (!journal) return undefined
    let active: AppData | null = null
    try { active = JSON.parse(storage.raw() ?? 'null') as AppData | null } catch { /* preserve unreadable active version */ }
    const matches = (item?: RecoveryJournal) => !!item && item.phase !== 'rolled-back' && active?.recoveryGeneration === item.generation
    // Prefer the newer committed attempt if its final checkpoint write failed or was interrupted.
    const rollback = matches(attempt) ? attempt : matches(checkpoint) ? checkpoint : undefined
    return { journal, committed: matches(journal), rollback, canRollback: !!rollback?.previousRaw }
  } catch { return undefined }
}

/** Shared by production's exclusive operation and injected-storage regression tests. */
export function rollbackStoredRecovery(storage: RestoreStorage): AppData {
  const status = recoveryStatus(storage)
  if (!status?.canRollback || !status.rollback?.previousRaw) throw new Error('没有可回退的恢复版本')
  let previous: unknown
  try { previous = migrateStorage(JSON.parse(status.rollback.previousRaw)) }
  catch { throw new Error('恢复前版本不可读取，请保留现有版本并选择其他备份') }
  if (!isAppData(previous)) throw new Error('恢复前版本不可读取，请保留现有版本并选择其他备份')
  storage.capture()
  const saved = storage.replace(previous)
  for (const [key, record] of [[RECOVERY_KEY, status.journal], [RECOVERY_ROLLBACK_KEY, status.rollback]] as const) {
    try { storage.writeAux(key, JSON.stringify({ ...record, phase: 'rolled-back' })) } catch { /* Active generation switched; mismatched old points cannot roll back again. */ }
  }
  return saved
}

export const rollbackRecovery = (): Promise<AppData> => storageService.exclusive(async storage => rollbackStoredRecovery(storage))

export function browserRecoveryStatus() {
  try { return recoveryStatus({ raw: () => localStorage.getItem(STORAGE_KEY), port: localStorage }) } catch { return undefined }
}

export function resetLearningProgress(data: AppData): AppData {
  const fresh = createInitialData()
  return {
    ...structuredClone(data), familyFeedback: [], wordProgress: {}, activeSession: undefined, sessionHistory: [], dailyStats: {}, rewardLedger: fresh.rewardLedger,
    userProgress: { ...fresh.userProgress, activeCourseId: data.userProgress.activeCourseId, activeUnitId: data.userProgress.activeUnitId },
    petState: fresh.petState,
  }
}

export function emptyAppData(): AppData {
  const fresh = createInitialData()
  return { ...fresh, courses: [], units: [], words: [], sentencePatterns: [], wordProgress: {},
    userProgress: { coins: 0, stars: 0, completedDays: [], completedLessonIds: [], completedUnitIds: [] } }
}
