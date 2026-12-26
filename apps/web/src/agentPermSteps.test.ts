// 설정 › 권한과 자동화 범위의 「늘 묻는 것」. 권한 단계 다섯의 표는 없앴다 (명세 138 PR 3). 판정이 쓰는 값이 판정과 같은지는 서버의 agentTrustSteps.test.ts
import { AGENT_ALWAYS_ASK } from '@rw/core'
import { describe, expect, it } from 'vitest'

describe('늘 묻는 것', () => {
  it('늘 묻는 것은 한 곳의 자료에서 (종류 칸: 묻기 · 허락해도 하지 않음)', () => {
    expect(AGENT_ALWAYS_ASK.filter((r) => r.kind === 'ask').map((r) => r.id)).toEqual(['delete', 'outside', 'merge', 'restart', 'money', 'secret', 'outside-folder', 'git', 'unread', 'local-network'])
    expect(AGENT_ALWAYS_ASK.filter((r) => r.kind === 'never' && r.where === 'central').map((r) => r.id)).toContain('force-push')
  })
})
