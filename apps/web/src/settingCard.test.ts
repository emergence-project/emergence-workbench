// 설정 제안 카드의 저장 (명세 139): 설정 화면과 같은 요청 하나만 보내고, 값이 다른 곳에서 바뀌었거나 앱 비밀번호가 들면 쓰지 않는다
import { describe, expect, it, vi } from 'vitest'
import { settingOf, type CardSetting, type SettingNow } from '@rw/core'
import { PasswordError } from './api/http'
import { applySetting, type SettingStore } from './settingCard'

const word = (s: string) => ({ ko: s, en: s })
const base: SettingNow = { value: 'default', choices: [
  { value: 'default', label: word('이 컴퓨터'), warns: [] },
  { value: 'a1', label: word('둘째'), warns: [] },
  { value: 'a2', label: word('셋째'), warns: [] },
  { value: 'paid', label: word('콘솔'), warns: [word('돈')], screen: 'password' },
] }
const claude = settingOf('claude-default-account') as CardSetting
function setup(now: Partial<SettingNow> = {}) {
  const save = vi.fn<SettingStore['save']>().mockResolvedValue(undefined)
  return { save, store: { read: async () => ({ ...base, ...now }), save } satisfies SettingStore }
}

describe('설정 카드의 승인', () => {
  it('설정 화면과 같은 요청을 한 번 보낸다', async () => {
    const s = setup()
    expect(await applySetting(claude, 'a1', 'default', s.store)).toEqual({ kind: 'done' })
    expect(s.save).toHaveBeenCalledExactlyOnceWith({ method: 'POST', url: '/api/claude-accounts/roles', body: { role: 'base', id: 'a1' } })
  })

  it('제안한 뒤 다른 값으로 바뀌었으면 쓰지 않고 지금 값을 알린다. 그 값을 본 뒤 다시 누르면 쓴다', async () => {
    const s = setup({ value: 'a2' })
    expect(await applySetting(claude, 'a1', 'default', s.store)).toEqual({ kind: 'moved', now: { value: 'a2', label: word('셋째') } })
    expect(s.save).not.toHaveBeenCalled()
    expect(await applySetting(claude, 'a1', 'a2', s.store)).toEqual({ kind: 'done' })
    expect(s.save).toHaveBeenCalledOnce()
  })

  it('이미 제안한 값이면 다시 쓰지 않고, 없어진 값이면 쓰지 않는다', async () => {
    const s = setup({ value: 'a1' })
    expect(await applySetting(claude, 'a1', 'default', s.store)).toEqual({ kind: 'done' })
    expect(await applySetting(claude, 'gone', 'a1', s.store)).toEqual({ kind: 'gone' })
    expect(s.save).not.toHaveBeenCalled()
  })

  it('앱 비밀번호가 드는 값은 쓰지 않고 설정 화면으로 보낸다. 서버가 비밀번호를 물어도 같다', async () => {
    const s = setup()
    expect(await applySetting(claude, 'paid', 'default', s.store)).toEqual({ kind: 'screen' })
    expect(s.save).not.toHaveBeenCalled()
    s.save.mockRejectedValueOnce(new PasswordError('needed' as PasswordError['why'], undefined, ''))
    expect(await applySetting(claude, 'a1', 'default', s.store)).toEqual({ kind: 'screen' })
  })

  it('저장하지 못한 까닭은 그대로 던진다', async () => {
    const s = setup()
    s.save.mockRejectedValueOnce(new Error('끊김'))
    await expect(applySetting(claude, 'a1', 'default', s.store)).rejects.toThrow('끊김')
  })
})
