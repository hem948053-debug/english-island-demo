export interface PetState {
  egg: {
    progress: number
    target: number
    status: 'growing' | 'ready' | 'hatched'
  }
  unlockedPetIds: string[]
  activePetId?: string
}
