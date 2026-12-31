import { it, expect } from 'vitest'
import { makePair, voiceCommand } from './voicePair'

const challenge = '1'.repeat(64)
it('이전 보조 앱만 일반 시작을 보내고 불완전한 요청은 거절한다', async () => {
  expect(await voiceCommand({})).toBe('start')
  await expect(voiceCommand({ paired: true })).rejects.toThrow()
  await expect(voiceCommand({ challenge: '', paired: false })).rejects.toThrow()
  await expect(voiceCommand({ challenge, paired: true }, async () => { throw Error() })).rejects.toThrow()
})
it('연결과 녹음의 서명을 구분하고 연결마다 새 값을 확인한다', async () => {
  const key = await makePair()
  expect(key.privateKey.extractable).toBe(false)
  for (const paired of [false, true]) {
    const cmd = JSON.parse(await voiceCommand({ paired, challenge }, async () => key))
    expect(cmd.action).toBe(paired ? 'start' : 'pair')
    expect(Object.keys(cmd).sort()).toEqual(['action', 'proof', 'publicKey'])
    const verify = (action: string, value: string) => crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, key.publicKey, Uint8Array.from(atob(cmd.proof), c => c.charCodeAt(0)),
      new TextEncoder().encode('workbench-dictation-v1/' + action + '/' + value))
    expect(await verify(cmd.action, challenge)).toBe(true)
    expect(await verify(cmd.action, '2'.repeat(64))).toBe(false)
    expect(await verify(paired ? 'pair' : 'start', challenge)).toBe(false)
  }
})
