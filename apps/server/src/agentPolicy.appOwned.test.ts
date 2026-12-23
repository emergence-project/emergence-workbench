// 앱 고치기 대화의 APP_OWNED(agentPolicy.ts)는 글자만 본다 (12/9): 셸이 펼치는 하위 명령 · xargs · 별칭으로 올리기가 카드 없이 지나가던 것.
// 이제 core 가 그런 git 을 폴더 밖으로 보아 카드로 묻는다. 펼치는 꼴은 사용자가 한 번 누르고, 강제 옵션이 보이면 문장을 친다. 판정 함수만 부른다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { heavyOf } from './critical.js'

const app = { planOk: false, readable: [], claimedBy: () => undefined, repo: '/tmp/w', rid: '_app', write: 'notes', scope: { kind: 'app' } } satisfies Partial<PolicyCtx>
const modes = ['ask', 'edit', 'auto'] as const

describe('앱 고치기 대화: 글로 읽지 못하는 git 올리기', () => {
  it('카드 없이 지나가지 않는다', () => {
    for (const mode of modes) for (const c of ['git "$(echo push)" --force', 'git $(echo push)', 'git `echo push`', 'echo push | xargs git', 'git p']) {
      expect(judge({ ...app, mode } as PolicyCtx, 'Bash', { command: c }).kind, `${mode} ${c}`).not.toBe('allow')
    }
  })
  it('셸이 펼치는 하위 명령은 「늘」 없이 묻는다. 강제 옵션이 적혀 있으면 문장을 쳐서 허락한다 (12/23)', () => {
    for (const mode of modes) for (const [c, typed] of [['git "$(echo push)" --force', true], ['git $(echo push)', false], ['git `echo push`', false]] as const) {
      const v = judge({ ...app, mode } as PolicyCtx, 'Bash', { command: c })
      expect(v, `${mode} ${c}`).toMatchObject({ kind: 'ask', once: true })
      if (v.kind === 'ask') expect(!!heavyOf({ tool: 'Bash', summary: v.summary, does: v.does, cmd: c, unread: v.key.startsWith('unread:') }), `${mode} ${c}`).toBe(typed)
    }
  })
  it('글자 그대로의 push 는 전처럼 막고, 아는 하위 명령은 전처럼 돈다', () => {
    for (const mode of ['edit', 'auto'] as const) {
      expect(judge({ ...app, mode } as PolicyCtx, 'Bash', { command: 'git push --force' }).kind).toBe('deny')
      for (const c of ['git status', 'git commit -m x', 'git rev-list HEAD']) expect(judge({ ...app, mode } as PolicyCtx, 'Bash', { command: c }).kind, `${mode} ${c}`).toBe('allow')
    }
  })
})
