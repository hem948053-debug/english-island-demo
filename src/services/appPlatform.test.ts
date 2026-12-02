import { afterEach, describe, expect, it, vi } from 'vitest'
import { installAppPlatform } from './appPlatform'
import { playText, playWord, cancelSpeech } from './audioService'
import { downloadText } from './downloadService'
import { createStorageService } from './storageService'
import { createInitialData } from '../data/demoCourse'
afterEach(() => { cancelSpeech(); installAppPlatform({}) })
describe('optional native platform integration preserves storage/audio evidence rules', () => {
  it('forwards pronunciation purpose without replacing pedagogical evidence text', async () => {
    const play = vi.fn(async (input: Parameters<NonNullable<ReturnType<typeof import('./appPlatform').appPlatform>['audio']>['play']>[0]) => { input.started(); return 'completed' as const })
    installAppPlatform({ audio: { stop: () => {}, play } })
    const settings = { showPhonetic:false, soundEnabled:true, ttsRate:0.85 }
    const result = await playText('A', settings, 0.68, { purpose:'letter' })
    expect(play.mock.calls[0][0]).toMatchObject({ text:'A', purpose:'letter', rate:0.68 })
    expect(result).toMatchObject({ text:'A', status:'completed', rate:0.68 })
    const word = { ...createInitialData().words[0], english:'a' }
    await playWord(word, settings)
    expect(play.mock.calls[1][0]).toMatchObject({ text:'a', purpose:'word' })
  })
  it('uses an installed initial factory only when there is no existing save', () => {
    const values = new Map<string,string>(), port = {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)},removeItem:(key:string)=>{values.delete(key)}}
    const initial = createInitialData(); initial.courses[0].title = 'Native fresh install'
    const factory = vi.fn(()=>structuredClone(initial)); installAppPlatform({initialData:factory})
    expect(createStorageService(port).load()).toMatchObject({status:'ready',data:{courses:[{title:'Native fresh install'}]}})
    expect(createStorageService(port).load().status).toBe('ready'); expect(factory).toHaveBeenCalledOnce()
  })
  it('native export cancellation is distinct from a saved file', async () => {
    const saveFile = vi.fn(async(_blob:Blob,_name:string)=> 'cancelled' as const); installAppPlatform({saveFile})
    expect(await downloadText('test','test.json')).toBe('cancelled')
    expect(await saveFile.mock.calls[0][0].text()).toBe('test')
  })
  it('propagates native write failure without claiming export success', async () => {
    installAppPlatform({saveFile:async()=>{throw Error('picker write failed')}})
    await expect(downloadText('test','test.json')).rejects.toThrow('picker write failed')
  })
  it('does not accept native completion without start', async () => {
    installAppPlatform({audio:{stop:()=>{},play:async()=> 'completed'}})
    await expect(playText('hello',{showPhonetic:false,soundEnabled:true,ttsRate:0.85})).rejects.toMatchObject({evidence:{status:'failed'}})
  })
  it('records real driver start and completion as recording evidence', async () => {
    installAppPlatform({audio:{stop:()=>{},play:async input=>{input.started();return 'completed'}}})
    expect(await playText('hello',{showPhonetic:false,soundEnabled:true,ttsRate:0.85})).toMatchObject({status:'completed',source:'recording',startedAt:expect.any(String)})
  })
  it('native cancellation and muted playback never become completed evidence', async () => {
    for(const status of ['cancelled','muted'] as const){installAppPlatform({audio:{stop:()=>{},play:async()=>status}});expect((await playText('hello',{showPhonetic:false,soundEnabled:true,ttsRate:0.85})).status).toBe(status)}
  })
})
