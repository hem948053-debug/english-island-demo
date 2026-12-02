import type { AppData } from '../types/app'

export type FileSaveResult = 'saved' | 'cancelled' | 'requested'
// Playback context is transient: textbook/progress IDs and saved evidence stay unchanged.
export type PronunciationPurpose = 'word' | 'letter' | 'sentence'
export interface AudioDriver {
  stop(): void
  play(input: { text: string; rate: number; purpose?: PronunciationPurpose; recording?: Blob; started: () => void }): Promise<'completed' | 'cancelled' | 'muted'>
}
interface AppPlatform {
  initialData?: () => AppData
  saveFile?: (blob: Blob, name: string) => Promise<FileSaveResult>
  audio?: AudioDriver
}
// Installed once by a native entry point before React hydration. Browser behavior stays unchanged.
let platform: AppPlatform = {}
export function installAppPlatform(value: AppPlatform) { platform = value }
export function appPlatform(): Readonly<AppPlatform> { return platform }
