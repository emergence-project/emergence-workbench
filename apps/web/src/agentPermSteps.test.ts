// 설정 › 권한과 자동화 범위의 권한 단계 표 글 (12/1): 판정이 쓰는 값(presetAuto)에서 그린다. 판정과 같은지는 서버의 agentTrustSteps.test.ts
import { AGENT_ALWAYS_ASK, presetAuto } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { stepTexts } from './AgentPermSteps'
import { autoCustomOf } from './AgentPrefs'

describe('권한 단계 표', () => {
  it('읽기 명령 칸은 presetAuto의 읽기를 따른다 (읽기 전용은 읽기 명령을 묻지 않는다)', () => {
    expect(presetAuto('read', 'edit').read).toBe(true)
    expect(stepTexts('read').auto).toContain('읽기 명령')
    expect(stepTexts('read').ask).toEqual(['그 밖의 명령', '웹', '고치기는 하지 않음'])
    expect(stepTexts('ask').ask).toEqual(['읽기 명령', '고치기', '명령', '웹'])
    expect(stepTexts('plan').ask[0]).toMatch(/^계획 승인/)
    expect(stepTexts('edit').auto).toEqual(['등록한 폴더 안 파일 읽기', '읽기 명령', '범위 안 노트 고치기'])
    expect(stepTexts('auto').ask).toEqual(['아래 「늘 묻는 것」만'])
  })
  it('늘 묻는 것은 한 곳의 자료에서 (종류 칸: 묻기 · 허락해도 하지 않음)', () => {
    expect(AGENT_ALWAYS_ASK.filter((r) => r.kind === 'ask').map((r) => r.id)).toEqual(['delete', 'outside', 'merge', 'restart', 'money', 'secret', 'outside-folder', 'git', 'unread', 'local-network'])
    expect(AGENT_ALWAYS_ASK.filter((r) => r.kind === 'never' && r.where === 'central').map((r) => r.id)).toContain('force-push')
  })
  it('자동 허용을 직접 정한 값만 「직접 정함」 (권한 이름의 기본값과 같으면 아님)', () => {
    expect(autoCustomOf({ trust: 'ask' })).toBe(false)
    expect(autoCustomOf({ trust: 'ask', auto: { read: false, run: false, web: false } })).toBe(false)
    expect(autoCustomOf({ trust: 'ask', auto: { read: true, run: false, web: false } })).toBe(true)
    expect(autoCustomOf({ trust: 'auto', auto: { read: true, run: true, web: false } })).toBe(true)
  })
})
