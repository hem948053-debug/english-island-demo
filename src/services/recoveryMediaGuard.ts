import { readRecoveryJournal, RECOVERY_KEY, RECOVERY_ROLLBACK_KEY } from './recoveryJournal'

/** Both an in-flight attempt and the last successful rollback may own otherwise unused files. */
export function recoveryProtectedMediaIds(): Set<string> {
  const ids = new Set<string>()
  for (const key of [RECOVERY_KEY, RECOVERY_ROLLBACK_KEY]) {
    try {
      const journal = readRecoveryJournal(localStorage, key)
      if (!journal) continue
      journal.stagedIds.forEach(id => ids.add(id))
      const previous = JSON.parse(journal.previousRaw ?? 'null')
      for (const word of previous?.words ?? []) for (const id of [word.imageMediaId, word.audioMediaId]) {
        if (typeof id === 'string') ids.add(id)
      }
    } catch { /* Preserve IDs already collected from the other independent record. */ }
  }
  return ids
}
