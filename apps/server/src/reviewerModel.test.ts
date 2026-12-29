// 깊은 검토의 모델 (12/26): 만든 모델과 다른 모델이 본다. 없거나 한도면 다음 모델, 모두 없으면 같은 모델이 보고 그렇게 적는다
import { describe, expect, it } from 'vitest'
import type { OneShot } from './agentRun.js'
import { familyOf, makersOf, noteMaker, noteSub, passMakers, withReviewer, type MadeBy } from './reviewerModel.js'

const chat = (o: Partial<MadeBy & { agent: string; model: string; items: { kind: string }[] }> = {}) => ({ agent: 'claude-code', model: 'opus', items: [{ kind: 'user' }], ...o })
const LIMIT = 'You\'ve hit your weekly limit · resets 3pm'
/** down = 쓸 수 없는 모델과 그 오류, silent = 답한 모델을 알리지 않음, as = 다른 모델로 바꿔 답함 */
const asker = (o: { down?: Record<string, string>; silent?: boolean; as?: string } = {}) => {
  const calls: (string | undefined)[] = []
  const ask = async (x: OneShot) => {
    calls.push(x.model)
    const no = o.down?.[x.model ?? '']
    if (no) throw new Error(no)
    if (!o.silent) x.onModel?.({ model: o.as ?? `claude-${x.model}-5` })
    return '없음'
  }
  return { ask, calls }
}
const go = (a: ReturnType<typeof asker>, c: MadeBy & { agent: string; model: string }, models: string[] = []) =>
  withReviewer(a.ask, { cwd: '/', effort: 'high', made: makersOf(c), models: models.map((value) => ({ value, name: value, desc: '' })) }, async (one) => ({ text: await one('q') }))

describe('검토 모델', () => {
  it('만든 모델과 다른 갈래를 고른다: Opus가 만들었으면 Fable, 그 밖은 Opus', async () => {
    for (const [made, want] of [['opus', 'fable'], ['claude-opus-5-6', 'fable'], ['fable', 'opus'], ['sonnet', 'opus']] as const) {
      const a = asker(), r = await go(a, chat({ madeBy: [made] }))
      expect(a.calls, made).toEqual([want])
      expect(r).toMatchObject({ by: 'other', used: `claude-${want}-5` })
    }
    // 도중에 모델을 바꾼 대화는 쓴 모델 모두와 다른 것
    const a = asker()
    expect((await go(a, chat({ madeBy: ['opus', 'fable'] }))).by).toBe('other')
    expect(a.calls).toEqual(['sonnet'])
    const g = asker()
    expect((await go(g, chat({ madeBy: ['codex:gpt-6'], agent: 'codex', model: 'gpt-6' }))).by).toBe('other')
    expect(g.calls).toEqual(['opus'])
  })

  it('이 컴퓨터에 없는 모델은 부르지 않고, 한도가 찼거나 없는 모델이면 다음 모델로 처음부터 다시 한다', async () => {
    const a = asker()
    await go(a, chat({ madeBy: ['opus'] }), ['opus', 'sonnet', 'haiku'])
    expect(a.calls).toEqual(['sonnet'])
    for (const why of [LIMIT, 'There\'s an issue with the selected model (fable). It may not exist or you may not have access to it.']) {
      const b = asker({ down: { fable: why } })
      expect((await go(b, chat({ madeBy: ['opus'] }))).by).toBe('other')
      expect(b.calls).toEqual(['fable', 'sonnet'])
    }
  })

  it('다른 모델을 하나도 쓸 수 없으면 같은 모델이 보고 그렇게 알린다. 모두 한도면 그 오류를 던진다', async () => {
    const a = asker({ down: { fable: LIMIT, sonnet: LIMIT } })
    expect(await go(a, chat({ madeBy: ['opus'] }))).toMatchObject({ by: 'same', used: 'claude-opus-5' })
    expect(a.calls).toEqual(['fable', 'sonnet', 'opus'])
    await expect(go(asker({ down: { opus: LIMIT, fable: LIMIT, sonnet: LIMIT } }), chat({ madeBy: ['opus'] }))).rejects.toThrow(/weekly limit/)
  })

  it('한도나 없는 모델이 아닌 오류(돈 때문에 멈춤 등)는 다른 모델로 넘기지 않는다', async () => {
    const a = asker({ down: { fable: '추가 사용량이 켜져 있음' } })
    await expect(go(a, chat({ madeBy: ['opus'] }))).rejects.toThrow('추가 사용량')
    expect(a.calls).toEqual(['fable'])
  })

  it('실제로 답한 모델로 가린다: 바꿔 답했으면 같은 모델, 알리지 않았으면 모름', async () => {
    expect((await go(asker({ as: 'claude-opus-5-6' }), chat({ madeBy: ['opus'] }))).by).toBe('same')
    expect((await go(asker({ silent: true }), chat({ madeBy: ['opus'] }))).by).toBe('unknown')
  })

  it('만든 모델을 적는다: 기록 전의 차례가 있거나 모르는 에이전트면 모름으로 남는다', async () => {
    const c: MadeBy & ReturnType<typeof chat> = chat()
    noteMaker(c); noteMaker(c); c.model = 'fable'; noteMaker(c)
    expect(c.madeBy).toEqual(['opus', 'fable'])
    const old: MadeBy & ReturnType<typeof chat> = chat({ items: [{ kind: 'user' }, { kind: 'result' }] })
    noteMaker(old)
    expect(makersOf(old).sure).toBe(false)
    expect((await go(asker(), old)).by).toBe('unknown')
    expect(makersOf(chat()).sure).toBe(false)
    expect(makersOf(chat({ agent: 'my-acp', madeBy: ['my-acp:default'] })).sure).toBe(false)
    expect(familyOf('octopus')).toBeUndefined()
  })

  it('하위 에이전트: 정한 모델이나 답한 모델을 적고, 둘 다 모르면 모름이다', () => {
    const c = chat({ madeBy: ['opus'] }), agent = (id: string, input = {}) => ({ type: 'tool' as const, tool: 'Agent', input, id })
    noteSub(c, agent('a', { model: 'sonnet' }))
    expect(makersOf(c)).toEqual({ families: new Set(['opus', 'sonnet']), sure: true })
    noteSub(c, agent('b')); noteSub(c, agent('opus-c'))
    expect(makersOf(c).sure).toBe(false)
    noteSub(c, { type: 'text', text: 'x', sub: true, by: { call: 'b', model: 'claude-fable-5-2' } })
    noteSub(c, { type: 'tool', tool: 'Read', input: {}, sub: true, by: { call: 'opus-c', model: 'claude-opus-5-6' } })
    expect(makersOf(c)).toEqual({ families: new Set(['opus', 'sonnet', 'fable']), sure: true })
    noteSub(c, { type: 'text', text: 'x', sub: true, by: { call: 'd' } })
    expect(c.madeBy).toHaveLength(4)
  })
  it('일을 이으면 앞 대화의 모델을 합치고, 앞 대화에 기록이 없으면 모름이다', () => {
    const to = chat({ madeBy: ['fable'] })
    passMakers({ madeBy: ['opus'] }, to)
    expect(to.madeBy).toEqual(['opus', 'fable'])
    const next = chat(); passMakers(to, next); noteMaker(next)
    expect(makersOf(next)).toEqual({ families: new Set(['opus', 'fable']), sure: true })
    const old = chat(); passMakers({}, old); noteMaker(old)
    expect(makersOf(old).sure).toBe(false)
    const back = chat({ items: [{ kind: 'text' }] }); passMakers({ madeBy: ['opus'] }, back)
    expect(makersOf(back).sure).toBe(false)
  })
})
