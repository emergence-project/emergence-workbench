/**
 * 설정 제안 카드의 저장 (명세 139, AgentSettingCard.tsx): 사용자가 「승인」을 누른 뒤에만 부른다.
 * 저장하는 요청은 설정 화면과 같다(core setting-list.ts). 저장하기 바로 전에 지금 값을 다시 읽어, 카드에 보인 값과 다르면 쓰지 않는다
 */
import type { CardSetting, SettingChoice, SettingNow, SettingSave } from '@rw/core'
import type { SettingValue } from '@rw/core/contract/agentSettingCard'
import { PasswordError } from './api/http'

export interface SettingStore { read(): Promise<SettingNow>; save(s: SettingSave): Promise<void> }
/** done = 제안한 값이 되었다 · moved = 카드에 보인 값과 다르다(now) · gone = 고를 수 없는 값 · screen = 앱 비밀번호가 드는 값. done 밖에서는 아무것도 쓰지 않았다 */
export type SettingOutcome = { kind: 'done' } | { kind: 'moved'; now: SettingValue } | { kind: 'gone' } | { kind: 'screen' }

export const choiceOf = (now: SettingNow | undefined, value: string | undefined): SettingChoice | undefined => now?.choices.find((x) => x.value === value)

/** seen = 카드의 「변경 전」에 보인 값 */
export async function applySetting(setting: Pick<CardSetting, 'save'>, next: string, seen: string, store: SettingStore): Promise<SettingOutcome> {
  const now = await store.read()
  // 저장은 됐는데 답을 알리지 못해 다시 누른 것도 여기로 온다
  if (now.value === next) return { kind: 'done' }
  const choice = choiceOf(now, next)
  if (!choice) return { kind: 'gone' }
  if (choice.screen) return { kind: 'screen' }
  if (now.value !== seen) return { kind: 'moved', now: { value: now.value, label: choiceOf(now, now.value)?.label ?? { ko: now.value, en: now.value } } }
  try {
    await store.save(setting.save(next))
  } catch (e) {
    if (e instanceof PasswordError) return { kind: 'screen' }
    throw e
  }
  return { kind: 'done' }
}
