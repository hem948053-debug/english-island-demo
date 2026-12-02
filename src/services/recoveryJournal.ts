import type { StoragePort } from './storageService'

export const RECOVERY_KEY = 'english-island-demo:recovery:v1'
export const RECOVERY_ROLLBACK_KEY = 'english-island-demo:recovery-rollback:v1'
export type RecoveryPhase = 'validating' | 'staging' | 'committing' | 'complete' | 'recoverable-failure' | 'rolled-back'
export interface RecoveryJournal { generation: string; phase: RecoveryPhase; previousRaw: string | null; stagedIds: string[]; error?: string }

export function readRecoveryJournal(port: Pick<StoragePort, 'getItem'>, key: string): RecoveryJournal | undefined {
  try {
    const value = JSON.parse(port.getItem(key) ?? 'null') as RecoveryJournal | null
    if (value && typeof value.generation === 'string' && !!value.generation
      && ['validating', 'staging', 'committing', 'complete', 'recoverable-failure', 'rolled-back'].includes(value.phase)
      && (value.previousRaw === null || typeof value.previousRaw === 'string')
      && Array.isArray(value.stagedIds) && value.stagedIds.every(id => typeof id === 'string')) return value
  } catch { /* One unreadable record must not hide the other independent recovery record. */ }
}
